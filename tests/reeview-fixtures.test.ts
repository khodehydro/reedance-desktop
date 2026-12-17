/**
 * The committed ReeView packs for Android (contracts/fixtures/android-packs/reeview/,
 * made by scripts/make-reeview-fixtures.ts) still agree with their index.json:
 * same bytes, same verdict, and the expected outcome of every case.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(
  path.join(os.tmpdir(), "reedance-reeview-fixtures-test-"),
);
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");
after(() => fs.rmSync(workspace, { recursive: true, force: true }));

import {
  checkAgainstCatalog,
  decideUpdate,
  inspectPack,
  type CatalogEntry,
} from "../src/main/packCheck";
import {
  androidSchemaProblems,
  buildAndroidReeviewSchema,
} from "../src/main/reeviewAndroidSchema";
import { getAesKey, PACK_KEY_ID } from "../src/main/keys";
import { decryptPack } from "../src/main/crypto/pack";
import { readZipStrict, ZIP_MAX_TOTAL } from "../src/main/crypto/zip";
import { validatePublishedReeview } from "../src/main/reeviewValidation";
import type { PublishedReeview } from "../src/shared/reeview";

const dir = path.join(
  repo,
  "contracts",
  "fixtures",
  "android-packs",
  "reeview",
);
interface PackMeta {
  file: string;
  movieId: string;
  language: string;
  version: number | null;
  sha256: string;
  sizeBytes: number;
  entries: string[];
  installable: boolean;
}
interface Case {
  id: string;
  installed: { version: number; sha256: string } | null;
  catalog: CatalogEntry;
  file: string | null;
  expect: "install" | "reject" | "refuse" | "no-action";
  button: "download" | "update" | "none";
}
const index = JSON.parse(
  fs.readFileSync(path.join(dir, "index.json"), "utf8"),
) as { packs: PackMeta[]; cases: Case[]; lineTonesHz: number[] };

test("every ReeView fixture pack matches its index entry", () => {
  const key = getAesKey(PACK_KEY_ID);
  assert.equal(index.packs.length, 8);
  for (const pack of index.packs) {
    const bytes = fs.readFileSync(path.join(dir, pack.file));
    const inspection = inspectPack(bytes, key, {
      fileName: path.posix.basename(pack.file),
    });
    assert.equal(inspection.sha256, pack.sha256, pack.file);
    assert.equal(inspection.sizeBytes, pack.sizeBytes, pack.file);
    assert.equal(
      inspection.ok,
      pack.installable,
      `${pack.file}: ${inspection.problems.join("; ")}`,
    );
    assert.deepEqual(inspection.entries, pack.entries, pack.file);
  }
});

test("the valid packs hold real MP4 clips and the published reeview.json of the lighthouse fixture", () => {
  const key = getAesKey(PACK_KEY_ID);
  const valid = index.packs.filter((pack) => pack.installable);
  assert.deepEqual(
    valid.map((pack) => pack.version),
    [1, 2],
  );
  const zip = readZipStrict(
    decryptPack(fs.readFileSync(path.join(dir, valid[0].file)), key).plaintext,
    ZIP_MAX_TOTAL,
    "reeview",
  );
  // Parsed, not bytes: a Windows checkout (core.autocrlf) turns the committed copy's LF into CRLF.
  assert.deepEqual(
    JSON.parse(zip.files["reeview.json"].toString("utf8")),
    JSON.parse(fs.readFileSync(path.join(dir, "reeview.v1.json"), "utf8")),
  );
  const film = JSON.parse(
    zip.files["reeview.json"].toString("utf8"),
  ) as PublishedReeview;
  assert.deepEqual(validatePublishedReeview(film), []);
  assert.equal(film.movieId, "en-the-lighthouse-keeper");
  assert.equal(film.cards.length, 5);
  for (const card of film.cards) {
    const clip = zip.files[card.clip.path];
    assert.equal(clip.subarray(4, 8).toString("ascii"), "ftyp", card.id);
    assert.equal(card.clip.sourceStartMs, card.startMs, card.id);
    assert.ok(
      Math.abs(card.clip.durationMs - (card.endMs - card.startMs)) <= 100,
      card.id,
    );
    // Line times are relative to the clip (0 = first frame).
    for (const line of card.lines)
      assert.ok(
        line.startMs >= 0 && line.endMs <= card.clip.durationMs,
        line.id,
      );
    assert.ok(card.lines.length <= index.lineTonesHz.length, card.id);
  }
});

test("every acceptance case gives the stated button and outcome (packCheck = the Android rules)", () => {
  const key = getAesKey(PACK_KEY_ID);
  assert.equal(index.cases.length, 13); // 1.0.72: no hash cases
  for (const item of index.cases) {
    const decision = decideUpdate(item.catalog, item.installed);
    const button =
      decision.action === "download"
        ? "download"
        : decision.action === "update"
          ? "update"
          : "none";
    assert.equal(button, item.button, `${item.id}: button`);
    if (item.expect === "refuse" || item.expect === "no-action") {
      assert.equal(
        decision.action,
        item.expect === "refuse" ? "refuse" : "up-to-date",
        item.id,
      );
      assert.equal(item.file, null, item.id);
      continue;
    }
    assert.ok(item.file, item.id);
    const inspection = inspectPack(
      fs.readFileSync(path.join(dir, item.file)),
      key,
      { fileName: path.posix.basename(item.file) },
    );
    const problems = checkAgainstCatalog(inspection, item.catalog);
    if (item.expect === "install") assert.deepEqual(problems, [], item.id);
    else assert.ok(problems.length > 0, `${item.id} must be rejected`);
  }
});

/* ------------------------------------------------------------------------ */
/* contracts/reeview.android.schema.json under the Android evaluator         */
/* ------------------------------------------------------------------------ */

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Schema = Record<string, Json>;

/** Line-by-line port of android `install/LessonValidation.check` (throws on the first mismatch). */
function androidCheck(root: Schema, value: Json): void {
  const fail = (): never => {
    throw new Error("schema mismatch");
  };
  const req = (ok: boolean): void => {
    if (!ok) fail();
  };
  const check = (v: Json, s: Schema, depth: number): Set<string> => {
    req(depth < 80);
    const evaluated = new Set<string>();
    if (typeof s.$ref === "string") {
      req(s.$ref.startsWith("#/$defs/"));
      for (const key of check(
        v,
        (root.$defs as Record<string, Schema>)[s.$ref.slice(8)],
        depth + 1,
      ))
        evaluated.add(key);
    }
    for (const part of (s.allOf as Schema[] | undefined) ?? [])
      for (const key of check(v, part, depth + 1)) evaluated.add(key);
    if (Array.isArray(s.oneOf)) {
      const matches: Set<string>[] = [];
      for (const candidate of s.oneOf as Schema[]) {
        try {
          matches.push(check(v, candidate, depth + 1));
        } catch {
          /* not this branch */
        }
      }
      req(matches.length === 1);
      for (const key of matches[0]) evaluated.add(key);
    }
    if ("const" in s) req(JSON.stringify(v) === JSON.stringify(s.const));
    if (Array.isArray(s.enum))
      req(s.enum.some((item) => JSON.stringify(item) === JSON.stringify(v)));
    const isObject = !!v && typeof v === "object" && !Array.isArray(v);
    switch (s.type ?? "") {
      case "object":
        req(isObject);
        break;
      case "array":
        req(Array.isArray(v));
        break;
      case "string":
        req(typeof v === "string");
        break;
      case "boolean":
        req(typeof v === "boolean");
        break;
      case "integer":
        req(typeof v === "number" && Number.isInteger(v));
        break;
      case "":
        break;
      default:
        throw new Error("Unsupported schema type");
    }
    if (isObject) {
      const obj = v as Record<string, Json>;
      for (const name of (s.required as string[] | undefined) ?? [])
        req(name in obj);
      const props = (s.properties as Record<string, Schema> | undefined) ?? {};
      for (const [name, schema] of Object.entries(props))
        if (name in obj) {
          check(obj[name], schema, depth + 1);
          evaluated.add(name);
        }
      if (s.additionalProperties === false)
        req(Object.keys(obj).every((name) => name in props));
      if (s.unevaluatedProperties === false)
        req(Object.keys(obj).every((name) => evaluated.has(name)));
    }
    if (Array.isArray(v)) {
      req(
        v.length >= ((s.minItems as number) ?? 0) &&
          v.length <= ((s.maxItems as number) ?? Infinity),
      );
      if (s.uniqueItems === true)
        req(new Set(v.map((item) => JSON.stringify(item))).size === v.length);
      if (s.items && typeof s.items === "object")
        for (const item of v) check(item, s.items as Schema, depth + 1);
    }
    if (typeof v === "string") {
      const length = [...v].length;
      req(
        length >= ((s.minLength as number) ?? 0) &&
          length <= ((s.maxLength as number) ?? Infinity),
      );
      if (typeof s.pattern === "string") req(new RegExp(s.pattern).test(v));
    }
    if (typeof v === "number") {
      if (typeof s.minimum === "number") req(v >= s.minimum);
      if (typeof s.maximum === "number") req(v <= s.maximum);
    }
    return evaluated;
  };
  check(value, root, 0);
}

const androidAccepts = (schema: Schema, value: unknown): boolean => {
  try {
    androidCheck(schema, value as Json);
    return true;
  } catch (error) {
    if ((error as Error).message === "Unsupported schema type") throw error;
    return false;
  }
};

test("contracts/reeview.android.schema.json is generated, self-contained and uses only Android keywords", () => {
  const committed = JSON.parse(
    fs.readFileSync(
      path.join(repo, "contracts", "reeview.android.schema.json"),
      "utf8",
    ),
  ) as Schema;
  assert.deepEqual(
    committed,
    buildAndroidReeviewSchema(),
    "run npm run schema:reeview-android",
  );
  assert.deepEqual(androidSchemaProblems(committed), []);
});

test("the Android evaluator with the bundled schema agrees with the studio on the fixture and on broken copies", () => {
  const schema = JSON.parse(
    fs.readFileSync(
      path.join(repo, "contracts", "reeview.android.schema.json"),
      "utf8",
    ),
  ) as Schema;
  const film = JSON.parse(
    fs.readFileSync(path.join(dir, "reeview.v1.json"), "utf8"),
  ) as PublishedReeview;
  assert.ok(
    androidAccepts(schema, film),
    "the published fixture is valid on Android",
  );
  const broken: Array<[string, (copy: any) => void]> = [
    ["unknown top-level key", (copy) => (copy.extra = 1)],
    ["unknown card key", (copy) => (copy.cards[0].extra = 1)],
    ["contentType", (copy) => (copy.contentType = "lesson")],
    ["schemaVersion 2", (copy) => (copy.schemaVersion = 2)],
    ["contentVersionCode 0", (copy) => (copy.contentVersionCode = 0)],
    ["contentVersionCode 1.5", (copy) => (copy.contentVersionCode = 1.5)],
    ["movieId pattern", (copy) => (copy.movieId = "xx-film")],
    ["level", (copy) => (copy.level = "D1")],
    ["no cards", (copy) => (copy.cards = [])],
    [
      "36 cards",
      (copy) => (copy.cards = Array.from({ length: 36 }, () => copy.cards[0])),
    ],
    ["clip path", (copy) => (copy.cards[0].clip.path = "clip-1.mp4")],
    ["clip mime", (copy) => (copy.cards[0].clip.mimeType = "video/webm")],
    ["clip sha256", (copy) => (copy.cards[0].clip.sha256 = "ABC")],
    ["clip duration", (copy) => (copy.cards[0].clip.durationMs = 500)],
    ["clip without width", (copy) => delete copy.cards[0].clip.width],
    ["line without tokens", (copy) => (copy.cards[0].lines[0].tokens = [])],
    ["line id", (copy) => (copy.cards[0].lines[0].id = "l-1")],
    [
      "note kind",
      (copy) =>
        copy.cards[0].notes?.length && (copy.cards[0].notes[0].kind = "joke"),
    ],
    ["question type", (copy) => (copy.cards[0].questions[0].type = "quiz")],
    ["question extra key", (copy) => (copy.cards[0].questions[0].extra = 1)],
  ];
  for (const [name, mutate] of broken) {
    const copy = structuredClone(film) as any;
    mutate(copy);
    if (JSON.stringify(copy) === JSON.stringify(film)) continue;
    assert.equal(
      androidAccepts(schema, copy),
      false,
      `Android must refuse: ${name}`,
    );
    assert.ok(
      validatePublishedReeview(copy as PublishedReeview).length > 0,
      `the studio must refuse: ${name}`,
    );
  }
});
