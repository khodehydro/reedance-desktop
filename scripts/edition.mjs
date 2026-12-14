import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Build editions (1.0.55): one repository, two Windows apps.
 *
 *   REEDANCE_EDITION=studio    (default) Reedance Studio, the owner's app.
 *   REEDANCE_EDITION=operator  Reedance Operator, the song operator's app.
 *
 * For the operator build every module below is replaced by its stub at
 * bundle time, so ReeView, ReeTalk, the reels, the class, approval / export
 * and the .rdpack keys are not in the operator installer at all (not merely
 * hidden). `scripts/check-edition.mjs` scans the built bundles and fails the
 * build if any of them slipped through. Each stub exports the same names
 * with the same types (tests/edition.test.ts compares them).
 */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Real module (repo-relative, no extension) → its operator stub (repo-relative, with extension). */
export const OPERATOR_STUBS = {
  // main process
  "src/main/reeview": "src/main/operator/reeview.stub.ts",
  "src/main/reels": "src/main/operator/reels.stub.ts",
  "src/main/exporter": "src/main/operator/exporter.stub.ts",
  "src/main/keys": "src/main/operator/keys.stub.ts",
  "src/main/crypto/appkey": "src/main/operator/appkey.stub.ts",
  "src/main/publication": "src/main/operator/publication.stub.ts",
  "src/main/archive": "src/main/operator/archive.stub.ts",
  "src/main/packCheck": "src/main/operator/packCheck.stub.ts",
  "src/main/stats": "src/main/operator/stats.stub.ts",
  "src/main/songPacks": "src/main/operator/songPacks.stub.ts",
  "src/main/ffmpeg": "src/main/operator/ffmpeg.stub.ts",
  "src/main/reetalk": "src/main/operator/reetalk.stub.ts",
  // 1.0.57: the studio's work-package secret and the old shared work key
  "src/main/workStudioKey": "src/main/operator/workStudioKey.stub.ts",
  "src/main/workKey": "src/main/operator/workKey.stub.ts",
  // renderer
  "src/renderer/reeview/ReeviewHome": "src/renderer/operator/ReeviewHome.stub.tsx",
  "src/renderer/components/ReelsTab": "src/renderer/operator/ReelsTab.stub.tsx",
  "src/renderer/components/ReeTalkEditors": "src/renderer/operator/ReeTalkEditors.stub.tsx",
  "src/renderer/components/ReeTalkOverviewTab": "src/renderer/operator/ReeTalkOverviewTab.stub.tsx",
  "src/renderer/components/class/ClassTab": "src/renderer/operator/ClassTab.stub.tsx",
  "src/renderer/components/ReviewExportTab": "src/renderer/operator/ReviewExportTab.stub.tsx",
  "src/renderer/components/StatsPage": "src/renderer/operator/StatsPage.stub.tsx",
};

/**
 * Swapped only in the operator's Vite build: the browser-preview mock (demo
 * ReeView film, ReeTalk dialogue, class) is never needed inside Electron. The
 * renderer smoke tests keep the real mock (they run in jsdom without a bridge).
 */
export const OPERATOR_VITE_STUBS = {
  "src/renderer/dev/mock": "src/renderer/operator/mock.stub.ts",
};

/**
 * What must never be in an operator bundle (scripts/check-edition.mjs):
 * every stubbed module, plus whole folders and files only the studio uses.
 */
export const OPERATOR_FORBIDDEN_INPUTS = [
  ...Object.keys(OPERATOR_STUBS).map((real) => new RegExp(`^${real.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\.(ts|tsx)$`)),
  /^src\/main\/crypto\/(pack|sign|zip|appkey)\.ts$/,
  /^src\/main\/reeview[A-Za-z]*\.ts$/,
  /^src\/renderer\/reeview\//,
  /^src\/renderer\/reels\//,
  /^src\/renderer\/dev\//,
  /^src\/shared\/reeviewReels\.ts$/,
  /^contracts\/fixtures\//,
  /^tests\//,
];

export function edition() {
  const value = (process.env.REEDANCE_EDITION ?? "studio").trim().toLowerCase();
  if (value !== "studio" && value !== "operator") throw new Error(`REEDANCE_EDITION must be studio or operator, not "${value}"`);
  return value;
}

/** `define` entries for esbuild and Vite. */
export function editionDefine(value = edition()) {
  return { __REEDANCE_EDITION__: JSON.stringify(value) };
}

const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs"];

function stubFor(absolute, table) {
  const relative = path.relative(root, absolute).split(path.sep).join("/");
  const bare = relative.replace(/\.(ts|tsx|js|mjs)$/, "").replace(/\/index$/, "");
  const stub = table[bare];
  return stub ? path.join(root, stub) : null;
}

/** Resolve a relative import to the stub, when it points at a studio-only module. */
export function resolveOperatorStub(source, importer, table = OPERATOR_STUBS) {
  if (!importer || !(source.startsWith("./") || source.startsWith("../"))) return null;
  const base = path.resolve(path.dirname(importer), source);
  const candidates = /\.(ts|tsx|js|mjs)$/.test(base) ? [base] : [base, ...EXTENSIONS.map((extension) => base + extension)];
  for (const candidate of candidates) {
    const stub = stubFor(candidate, table);
    if (stub) return stub;
  }
  return null;
}

/** esbuild plugin (main, preload and the renderer smoke tests). */
export function operatorStubsEsbuild() {
  return {
    name: "reedance-operator-stubs",
    setup(build) {
      build.onResolve({ filter: /^\.\.?\// }, (args) => {
        const stub = resolveOperatorStub(args.path, args.importer);
        return stub ? { path: stub } : undefined;
      });
    },
  };
}

/** Vite / Rolldown plugin (renderer). */
export function operatorStubsVite() {
  // The dev server (browser preview of the operator UI) keeps the mock.
  let table = OPERATOR_STUBS;
  return {
    name: "reedance-operator-stubs",
    enforce: "pre",
    configResolved(config) {
      table = config.command === "build" ? { ...OPERATOR_STUBS, ...OPERATOR_VITE_STUBS } : OPERATOR_STUBS;
    },
    resolveId(source, importer) {
      return resolveOperatorStub(source, importer, table) ?? null;
    },
  };
}

/** Every stub file exists (a typo in the table must fail loudly, not silently ship the real module). */
export function assertStubsExist() {
  for (const [real, stub] of Object.entries({ ...OPERATOR_STUBS, ...OPERATOR_VITE_STUBS })) {
    if (!fs.existsSync(path.join(root, stub))) throw new Error(`operator stub missing: ${stub} (for ${real})`);
    if (!EXTENSIONS.some((extension) => fs.existsSync(path.join(root, real + extension)))) throw new Error(`stubbed module not found: ${real}`);
  }
}
