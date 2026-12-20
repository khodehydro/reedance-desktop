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
import { catalogBytes, songCatalog, type PackFacts } from "../src/shared/catalog";
import type { SongVoices } from "../src/shared/songVoices";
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

test("presence contract (1.0.78): catalog has.voices follows the voice audio, never just the boxes", () => {
  // docs/interop/ANDROID_VOICES_FA.md: Android hides the whole voices UI off
  // this flag, so "boxes without a take" must not read as "has voices".
  const base = readJson("lesson.json") as Lesson;
  base.release = { contentVersionCode: 1, displayVersion: "1.0.0" };
  const facts: PackFacts = {
    fileName: "v000001.rdpack",
    sizeBytes: 1024,
    sha256: "0".repeat(64),
    encryptionKeyId: "enc-test-v1",
    entries: [],
    storage: { keptBytes: 1024, removableBytes: 0 },
    cover: null,
  };
  const voiceBox = {
    id: "v-1",
    titleFa: "یک نکته",
    focus: "meaning",
    noteFa: "توضیح نکته",
    scriptFa: "متن معلم",
    checks: [{ id: "c-1", kind: "choice", promptFa: "سؤال", translationFa: "معنی", options: [], correctId: "o-1" }],
  };
  const withoutVoices = songCatalog(structuredClone(base), facts);
  assert.equal(withoutVoices.has.voices, false, "a lesson without the voices block has no voices");
  assert.equal(withoutVoices.voices, null);

  const published = structuredClone(base);
  published.voices = {
    version: 1,
    teacher: { nameFa: "مدرس", gender: "woman" },
    audio: { path: "voice.mp3", mimeType: "audio/mpeg", durationMs: 9000, sha256: "0".repeat(64) },
    boxes: [voiceBox],
  } as unknown as SongVoices;
  const full = songCatalog(published, facts);
  assert.equal(full.has.voices, true, "boxes + audio → has.voices");
  assert.equal(full.voices?.totalDurationMs, 9000);

  const noAudio = structuredClone(published);
  delete (noAudio.voices as SongVoices).audio;
  const broken = songCatalog(noAudio, facts);
  assert.equal(broken.has.voices, false, "boxes without audio are not a voice the app could play");
  assert.equal(broken.voices, null);
});
