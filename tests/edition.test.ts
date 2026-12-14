import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import ts from "typescript";
import {
  OPERATOR_FORBIDDEN_INPUTS,
  OPERATOR_STUBS,
  OPERATOR_VITE_STUBS,
  assertStubsExist,
  editionDefine,
  operatorStubsEsbuild,
  resolveOperatorStub,
} from "../scripts/edition.mjs";
import { STUDIO_ONLY_CHANNELS, CH } from "../src/shared/ipc";
import { EDITION, IS_OPERATOR, APP_NAME } from "../src/shared/edition";
import { readWorkPackage } from "../src/main/workPack";

/**
 * Editions (1.0.55): the operator build swaps studio-only modules for stubs.
 * A stub must export exactly the names of its real module (or a real import
 * would silently be undefined in the operator app), and the operator main
 * process must run a whole song through to a work package that the studio opens.
 */
const repo = path.join(__dirname, "..");

test("tests and the studio build default to the studio edition", () => {
  assert.equal(EDITION, "studio");
  assert.equal(IS_OPERATOR, false);
  assert.equal(APP_NAME, "Reedance Studio");
  assert.deepEqual(editionDefine("operator"), { __REEDANCE_EDITION__: '"operator"' });
  assert.doesNotThrow(() => assertStubsExist());
});

test("every stub exports exactly the values of its real module", () => {
  const table: Record<string, string> = { ...OPERATOR_STUBS, ...OPERATOR_VITE_STUBS };
  const realFile = (real: string) => [".ts", ".tsx"].map((extension) => path.join(repo, real + extension)).find((file) => fs.existsSync(file))!;
  const files = Object.entries(table).flatMap(([real, stub]) => [realFile(real), path.join(repo, stub)]);
  const program = ts.createProgram(files, {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    resolveJsonModule: true,
    allowImportingTsExtensions: true,
    noEmit: true,
    skipLibCheck: true,
    paths: { "@shared/*": [path.join(repo, "src/shared/*")] },
  });
  const checker = program.getTypeChecker();
  const exportsOf = (file: string): string[] => {
    const source = program.getSourceFile(file);
    assert.ok(source, file);
    const symbol = checker.getSymbolAtLocation(source);
    // Values only: type exports are erased (type-checking always sees the real module).
    const isValue = (item: ts.Symbol): boolean => {
      const target = item.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(item) : item;
      return (target.flags & ts.SymbolFlags.Value) !== 0;
    };
    return symbol ? checker.getExportsOfModule(symbol).filter(isValue).map((item) => item.getName()).sort() : [];
  };
  for (const [real, stub] of Object.entries(table)) {
    assert.deepEqual(exportsOf(path.join(repo, stub)), exportsOf(realFile(real)), `${stub} must export the same names as ${real}`);
  }
});

test("the stub resolver only swaps the listed modules", () => {
  const importer = path.join(repo, "src/main/ipc.ts");
  assert.equal(resolveOperatorStub("./reeview", importer), path.join(repo, "src/main/operator/reeview.stub.ts"));
  assert.equal(resolveOperatorStub("./keys", importer), path.join(repo, "src/main/operator/keys.stub.ts"));
  assert.equal(resolveOperatorStub("./reeviewPack", importer), null);
  assert.equal(resolveOperatorStub("./workPack", importer), null);
  assert.equal(resolveOperatorStub("electron", importer), null);
  assert.equal(resolveOperatorStub("./dev/mock", path.join(repo, "src/renderer/api.ts")), null, "the mock is swapped by the Vite build only");
  assert.equal(
    resolveOperatorStub("./dev/mock", path.join(repo, "src/renderer/api.ts"), { ...OPERATOR_STUBS, ...OPERATOR_VITE_STUBS }),
    path.join(repo, "src/renderer/operator/mock.stub.ts"),
  );
});

test("the operator main process refuses every studio-only channel and keeps the song ones", () => {
  for (const channel of [CH.exportRun, CH.exportQuick, CH.exportPublish, CH.reviewApprove, CH.statsGet, CH.reelsSave, CH.classState, CH.reeviewImport, CH.reeviewCutFfmpeg]) {
    assert.ok(STUDIO_ONLY_CHANNELS.has(channel), channel);
  }
  for (const channel of [CH.projectImport, CH.mediaSelectAudio, CH.marksSave, CH.autoSyncRun, CH.ttsGenerate, CH.voicesRecord, CH.imageGenerate, CH.workExport, CH.workPreview, CH.workImport]) {
    assert.ok(!STUDIO_ONLY_CHANNELS.has(channel), channel);
  }
});

test("the operator main process runs a song to a work package that the studio opens; ReeTalk is refused", async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-operator-main-"));
  try {
    const harness = path.join(work, "harness.cjs");
    const result = await build({
      stdin: {
        contents: `
          import fs from "node:fs";
          import path from "node:path";
          import { openDatabase, closeDatabase } from "./src/main/db";
          import { importDraftFile } from "./src/main/import";
          import { importAudio } from "./src/main/media";
          import { getProjectDetail, saveMarks, saveMedia } from "./src/main/projects";
          import { writeWorkPackage } from "./src/main/workPack";
          import { IS_OPERATOR } from "./src/shared/edition";
          import { STUDIO_ONLY_CHANNELS } from "./src/shared/ipc";
          import { runExport } from "./src/main/exporter";
          import { ensureStudioKeys } from "./src/main/keys";
          export async function run(fixtures, out) {
            const report = { operator: IS_OPERATOR, studioOnly: STUDIO_ONLY_CHANNELS.size };
            await openDatabase();
            try {
              const draft = importDraftFile(path.join(fixtures, "voices-quiet-step.rddraft.json"));
              const audio = importAudio(draft.projectId, path.join(fixtures, "audio.wav"), null).media;
              const media = audio.durationMs > 0 ? audio : { ...audio, durationMs: 4000 };
              saveMedia(draft.projectId, media, true);
              saveMarks(draft.projectId, [{ lineId: "line-1", startMs: 0, endMs: 1500 }, { lineId: "line-2", startMs: 1800, endMs: null }], media, getProjectDetail(draft.projectId).content);
              const exported = writeWorkPackage(draft.projectId, out, { operatorName: "Sara", note: "done", appVersion: "1.0.55" });
              report.work = { edition: exported.manifest.app.edition, timed: exported.manifest.summary.timed };
              try { importDraftFile(path.join(fixtures, "..", "..", "tests", "fixtures", "reetalk-en-t01-s01.json")); report.reetalk = "imported"; } catch (error) { report.reetalk = String(error.message); }
              try { await runExport(draft.projectId, {}); report.rdpack = "built"; } catch (error) { report.rdpack = String(error.message); }
              try { ensureStudioKeys(); report.keys = "provisioned"; } catch (error) { report.keys = String(error.message); }
            } finally {
              closeDatabase();
            }
            return report;
          }
        `,
        resolveDir: repo,
        sourcefile: "operator-main-harness.ts",
        loader: "ts",
      },
      absWorkingDir: repo,
      bundle: true,
      write: false,
      metafile: true,
      platform: "node",
      format: "cjs",
      target: "node22",
      packages: "external",
      external: ["electron"],
      define: editionDefine("operator"),
      plugins: [operatorStubsEsbuild()],
      logLevel: "silent",
    });
    const leaked = Object.keys(result.metafile.inputs).filter((input) => OPERATOR_FORBIDDEN_INPUTS.some((pattern) => pattern.test(input)));
    assert.deepEqual(leaked, [], "no studio-only module in the operator main graph");
    fs.writeFileSync(harness, result.outputFiles[0].text);
    const out = path.join(work, "song.rdwork");
    const child = spawnSync(
      process.execPath,
      ["-e", `require(${JSON.stringify(harness)}).run(${JSON.stringify(path.join(repo, "contracts", "fixtures"))}, ${JSON.stringify(out)}).then((r) => console.log("REPORT" + JSON.stringify(r)), (e) => { console.error(e); process.exit(1); })`],
      {
        cwd: repo,
        encoding: "utf8",
        env: {
          ...process.env,
          NODE_PATH: path.join(repo, "node_modules"),
          REEDANCE_STUDIO_ROOT: path.join(work, "studio"),
          REEDANCE_SQL_WASM_DIR: path.join(repo, "node_modules", "sql.js", "dist"),
          REEDANCE_CONTRACTS_DIR: path.join(repo, "contracts"),
        },
      },
    );
    assert.equal(child.status, 0, child.stderr);
    const report = JSON.parse(child.stdout.split("REPORT")[1]);
    assert.equal(report.operator, true);
    assert.ok(report.studioOnly > 20);
    assert.deepEqual(report.work, { edition: "operator", timed: 2 });
    assert.match(report.reetalk, /songs only|فقط برای آهنگ/);
    assert.match(report.rdpack, /only in Reedance Studio/);
    assert.match(report.keys, /only in Reedance Studio/);
    // The studio (this process) opens what the operator made.
    const opened = readWorkPackage(fs.readFileSync(out));
    assert.equal(opened.manifest.operator.name, "Sara");
    assert.equal(opened.manifest.app.edition, "operator");
    assert.ok(opened.entries.has("media/audio.wav"));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
