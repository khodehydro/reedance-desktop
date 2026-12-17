import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { decryptPack, parsePackHeader, sha256Hex } from "../src/main/crypto/pack";
import { readZipStrict } from "../src/main/crypto/zip";
import { fromBase64Url } from "../src/main/crypto/pack";
import { newAjv, validateDraftStructure, validateLessonStructure, validateLessonSemantics } from "../src/main/validation";
import { catalogForPack } from "../src/main/packCatalog";
import { embeddedPackKey } from "../src/main/crypto/appkey";
import { catalogBytes } from "../src/shared/catalog";
import type { Lesson } from "../src/shared/types";

const fixtures = path.join(__dirname, "..", "contracts", "fixtures");
const readJson = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(fixtures, name), "utf8"));
const readBytes = (name: string): Buffer => fs.readFileSync(path.join(fixtures, name));

const keys = readJson("keys.test.json") as {
  encryptionKeyId: string;
  aes256KeyBase64url: string;
};

test("the content-only fixture draft passes the draft schema", () => {
  const issues = validateDraftStructure(readJson("quiet-step.rddraft.json"));
  assert.deepEqual(issues, []);
});

test("a draft that smuggles timings or media is rejected by the schema", () => {
  const draft = readJson("quiet-step.rddraft.json") as {
    lyrics: { startMs?: number; media?: unknown }[];
  };
  draft.lyrics[0].startMs = 1000;
  const issues = validateDraftStructure(draft);
  assert.ok(
    issues.some((issue) => issue.path === "$/lyrics/0" && /additional properties/.test(issue.message)),
    "startMs must be rejected as an unknown property",
  );
});

test("the published fixture lesson passes the lesson schema and semantics", () => {
  const lesson = readJson("lesson.json") as Lesson;
  assert.deepEqual(validateLessonStructure(lesson), []);
  const semantic = validateLessonSemantics(lesson, lesson.media.audio.durationMs, lesson.media.audio.sha256);
  assert.deepEqual(semantic.filter((issue) => issue.severity === "error"), []);
});

test("the fixture pack decrypts with the test AES key and contains exactly the lesson and audio", () => {
  const packName = fs
    .readdirSync(fixtures)
    .find((file) => file.endsWith(".rdpack"));
  assert.ok(packName, "fixture pack is present");
  const pack = readBytes(packName as string);
  const header = parsePackHeader(pack);
  assert.equal(header.keyId, keys.encryptionKeyId);
  assert.match(header.keyId, /^enc-[a-z0-9-]+$/);

  const key = fromBase64Url(keys.aes256KeyBase64url);
  const { plaintext } = decryptPack(pack, key);
  const zip = readZipStrict(plaintext);
  const names = zip.entries.map((entry) => entry.name).sort();
  assert.deepEqual(names, ["audio.wav", "lesson.json"]);

  const lesson = JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson;
  assert.deepEqual(lesson, readJson("lesson.json"));
  assert.equal(sha256Hex(zip.files["audio.wav"]), lesson.media.audio.sha256);
  assert.equal(sha256Hex(readBytes("audio.wav")), lesson.media.audio.sha256);
});

test("a tampered pack byte is rejected by the GCM tag", () => {
  const packName = fs.readdirSync(fixtures).find((file) => file.endsWith(".rdpack")) as string;
  const pack = Buffer.from(readBytes(packName));
  const header = parsePackHeader(pack);
  pack[header.headerLength + 5] = pack[header.headerLength + 5] ^ 0xff;
  const key = fromBase64Url(keys.aes256KeyBase64url);
  assert.throws(() => decryptPack(pack, key));
});

test("the manifest era is gone: no envelope, payload or bootstrap contract and no signing material in the fixtures", () => {
  const contracts = path.join(__dirname, "..", "contracts");
  for (const name of ["manifest-envelope.schema.json", "manifest-payload.schema.json", "bootstrap-catalog.schema.json"]) {
    assert.ok(!fs.existsSync(path.join(contracts, name)), `${name} must not exist`);
  }
  for (const name of ["latest.json", "manifest-payload.json", "bootstrap-catalog.test.json"]) assert.ok(!fs.existsSync(path.join(fixtures, name)), `${name} must not exist`);
  assert.deepEqual(Object.keys(keys).sort(), ["aes256KeyBase64url", "encryptionKeyId", "nonceBase64url", "testOnly"]);
});

test("catalog.json (1.0.73): the three samples follow contracts/catalog.schema.json and the ReeView one is read from its pinned pack", () => {
  const validate = newAjv().compile(JSON.parse(fs.readFileSync(path.join(fixtures, "..", "catalog.schema.json"), "utf8")));
  for (const kind of ["song", "reetalk", "reeview"] as const) {
    const sample = readJson(path.join("catalog", `${kind}.catalog.json`)) as { kind: string; id: string; package: { sha256: string } };
    assert.ok(validate(structuredClone(sample)), `${kind}: ${JSON.stringify(validate.errors)}`);
    assert.equal(sample.kind, kind);
    const broken = { ...structuredClone(sample), packageUrl: "https://dl.reedance.ir/x.rdpack" };
    assert.equal(validate(broken), false, "no download link in catalog.json: the panel adds it");
  }
  const packFile = path.join(fixtures, "android-packs", "reeview", "v000002.rdpack");
  const rebuilt = catalogBytes(catalogForPack("reeview", fs.readFileSync(packFile), "v000002.rdpack", embeddedPackKey()));
  assert.equal(rebuilt, readBytes(path.join("catalog", "reeview.catalog.json")).toString("utf8"));
});
