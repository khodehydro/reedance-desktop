import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { closeDatabase, openDatabase } from "../src/main/db";
import { addLanguageFile, importDraftFile, removeProjectLanguage } from "../src/main/import";
import { deleteLanguage, languageProblems, upsertLanguage } from "../src/main/languages";
import { runQuickExport, verifyExport } from "../src/main/exporter";
import { importAudio, withMeasuredDuration } from "../src/main/media";
import { distributeMarks, getProjectDetail, saveContent, saveMedia } from "../src/main/projects";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";
import { decryptPack } from "../src/main/crypto/pack";
import { buildZip, MAX_LANG_ENTRIES, readZipStrict, ZIP_MAX_ENTRIES, type ZipEntryInput } from "../src/main/crypto/zip";
import { buildSyncFile, webBundleDir, writeWebBundle } from "../src/main/webBundle";
import { assembleLesson } from "../src/main/lesson";
import { validateLessonStructure } from "../src/main/validation";
import { sha256Hex } from "../src/main/util";
import type { DraftContent, Lesson, LyricMark, MediaInfo, RightsChecklist } from "../src/shared/types";

/**
 * Teaching languages (1.0.75) and the web sidecar (1.0.75):
 * a translated content file stored beside the project rides into the pack as
 * `lang-XX.json`, and every song export writes `vXXXXXX.web/` with the
 * plaintext lesson, the playhead file and the audio.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const draft = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8")) as DraftContent;

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-lang-test-"));
const archiveRoot = path.join(workspace, "archive");
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

let projectId = "";
const langFile = (mutate: (copy: DraftContent) => void, name: string): string => {
  const copy = JSON.parse(JSON.stringify(draft)) as DraftContent;
  mutate(copy);
  const file = path.join(workspace, name);
  fs.writeFileSync(file, JSON.stringify(copy, null, 2));
  return file;
};

const unpack = (packPath: string): { lesson: Lesson; files: Record<string, Buffer>; entries: string[] } => {
  const { encryptionKeyId } = ensureStudioKeys();
  const { plaintext } = decryptPack(fs.readFileSync(packPath), getAesKey(encryptionKeyId));
  const zip = readZipStrict(plaintext);
  return {
    lesson: JSON.parse(zip.files["lesson.json"].toString("utf8")) as Lesson,
    files: zip.files,
    entries: zip.entries.map((entry) => entry.name).sort(),
  };
};

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("the project imports with audio and even marks, ready to export", () => {
  projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null);
  const media = imported.media.durationMs > 0 ? imported.media : withMeasuredDuration(imported.media, 4000);
  saveMedia(projectId, media, true);
  distributeMarks(projectId);
  const detail = getProjectDetail(projectId);
  assert.deepEqual(detail.languages, [], "no languages at the start");
  assert.equal((detail.content as DraftContent).contentLanguage, undefined, "the base content never carries contentLanguage");
});

test("a translated content file is stored beside the project without touching the base", () => {
  const before = getProjectDetail(projectId).content as DraftContent;
  const file = langFile((copy) => {
    copy.contentLanguage = "tr";
    copy.notes[0].bodyFa = "Türkçe not metni";
  }, "quiet-step.tr.json");
  const detail = addLanguageFile(projectId, file);
  assert.deepEqual(
    detail.languages.map((item) => item.language),
    ["tr"],
  );
  assert.equal(detail.languages[0].sourceName, "quiet-step.tr.json");
  assert.equal(detail.languages[0].baseContentChanged, false);
  const base = detail.content as DraftContent;
  assert.equal(base.contentLanguage, undefined, "the base content is untouched");
  assert.equal(base.notes[0].bodyFa, before.notes[0].bodyFa, "the Persian note did not change");
});

test("addLanguageFile refuses files that are not a translation of this song", () => {
  // No contentLanguage at all.
  assert.throws(() => addLanguageFile(projectId, langFile(() => {}, "no-code.json")), /contentLanguage is missing/);
  // fa and en already travel in the base file.
  assert.throws(() => addLanguageFile(projectId, langFile((copy) => (copy.contentLanguage = "fa"), "fa.json")), /\*Fa slots/);
  assert.throws(() => addLanguageFile(projectId, langFile((copy) => (copy.contentLanguage = "en"), "en.json")), /\*En slots/);
  // Another song is another project.
  assert.throws(
    () => addLanguageFile(projectId, langFile((copy) => { copy.contentLanguage = "de"; copy.songId = "other-song"; }, "other.json")),
    /for song "other-song"/,
  );
  // Line ids are the binding contract: an extra line is refused at the door.
  assert.throws(
    () =>
      addLanguageFile(
        projectId,
        langFile((copy) => {
          copy.contentLanguage = "de";
          copy.lyrics.push({ ...copy.lyrics[1], id: "line-3" });
        }, "extra-line.json"),
      ),
    /lyric lines differ/,
  );
  assert.deepEqual(
    getProjectDetail(projectId).languages.map((item) => item.language),
    ["tr"],
    "a refused file is not stored",
  );
});

test("languageProblems reports a translation that is behind as warnings, not errors", () => {
  const tr = JSON.parse(JSON.stringify(draft)) as DraftContent;
  tr.contentLanguage = "tr";
  tr.notes = tr.notes.slice(1); // one note of the base is missing in the translation
  const check = languageProblems(draft, tr);
  assert.deepEqual(check.errors, []);
  assert.equal(check.missing, 1);
  assert.ok(check.warnings.some((line) => line.includes("note missing")), check.warnings.join("; "));
  const bad = JSON.parse(JSON.stringify(draft)) as DraftContent;
  bad.contentLanguage = "tr";
  bad.lyrics.pop(); // a missing line can never be packed
  const lineCheck = languageProblems(draft, bad);
  assert.ok(lineCheck.errors.some((line) => line.includes("lyric lines differ")), lineCheck.errors.join("; "));
});

test("the pack carries every stored language as lang-XX.json, and the web folder mirrors it", () => {
  addLanguageFile(projectId, langFile((copy) => { copy.contentLanguage = "ja"; copy.notes[0].bodyFa = "日本語のメモ"; }, "quiet-step.ja.json"));
  const before = getProjectDetail(projectId).exports[0]?.versionCode ?? 0;
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.deepEqual(outcome.languagesPublished, ["ja", "tr"]);
  assert.equal(outcome.languagesSkipped, undefined);
  assert.ok(outcome.versionCode > before, "adding languages changes the pack bytes, so a new version is built");
  const { lesson, files, entries } = unpack(outcome.packPath);
  assert.deepEqual(entries, ["audio.wav", "lang-ja.json", "lang-tr.json", "lesson.json"]);
  for (const name of ["lang-ja.json", "lang-tr.json"]) {
    const lang = JSON.parse(files[name].toString("utf8")) as Lesson;
    assert.deepEqual(validateLessonStructure(lang), [], `${name} validates as a lesson`);
    assert.equal(lang.songId, lesson.songId, `${name} is this song`);
    assert.equal(lang.release?.contentVersionCode, lesson.release?.contentVersionCode, `${name} carries the pack version`);
    assert.equal(lang.access.tier, lesson.access.tier, `${name} carries the access tier`);
  }
  const ja = JSON.parse(files["lang-ja.json"].toString("utf8")) as Lesson;
  assert.equal(ja.notes[0].bodyFa, "日本語のメモ", "the translated text lands in the pack");
  const tr = JSON.parse(files["lang-tr.json"].toString("utf8")) as Lesson;
  assert.equal(tr.notes[0].bodyFa, "Türkçe not metni");
  assert.equal(verifyExport(outcome.exportId).verified, true);
  // The web folder: the same lesson bytes, the same language bytes, the playhead file, the audio.
  const webDir = outcome.webBundlePath as string;
  assert.equal(webDir, webBundleDir(outcome.packPath));
  assert.deepEqual(fs.readdirSync(webDir).sort(), ["audio.wav", "lang-ja.json", "lang-tr.json", "lesson.json", "sync.json"]);
  assert.equal(sha256Hex(fs.readFileSync(path.join(webDir, "lesson.json"))), sha256Hex(files["lesson.json"]), "web lesson.json = pack lesson.json");
  assert.equal(sha256Hex(fs.readFileSync(path.join(webDir, "lang-tr.json"))), sha256Hex(files["lang-tr.json"]), "web language file = pack language file");
  const sync = JSON.parse(fs.readFileSync(path.join(webDir, "sync.json"), "utf8")) as {
    schemaVersion: number;
    lines: { id: string; startMs: number; endMs: number; text: string }[];
    sentences: { id: string; lineId: string; startMs: number; endMs: number }[];
    audio: { file: string; sha256: string };
    durationMs: number;
  };
  assert.equal(sync.schemaVersion, 1);
  assert.deepEqual(sync.lines.map((line) => [line.id, line.startMs, line.endMs]), [
    ["line-1", 0, 2000],
    ["line-2", 2000, 4000],
  ]);
  for (const sentence of sync.sentences) {
    const line = sync.lines.find((item) => item.id === sentence.lineId);
    assert.ok(line, `sentence ${sentence.id} resolves to a line`);
    assert.equal(sentence.startMs, line.startMs);
    assert.equal(sentence.endMs, line.endMs);
  }
  assert.equal(sync.audio.file, "audio.wav");
  assert.equal(sync.durationMs, 4000);
});

test("a language file that no longer matches the base is skipped; the song still exports", () => {
  // Store a mismatched file directly: even a damaged row must not break the pack.
  const broken = JSON.parse(JSON.stringify(draft)) as DraftContent;
  broken.contentLanguage = "de";
  broken.lyrics.pop();
  upsertLanguage(projectId, "de", broken, "broken.json");
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.deepEqual(outcome.languagesPublished, ["ja", "tr"]);
  assert.equal(outcome.languagesSkipped?.length, 1);
  assert.equal(outcome.languagesSkipped?.[0].language, "de");
  assert.match(outcome.languagesSkipped?.[0].reason ?? "", /lyric lines differ/);
  const { entries } = unpack(outcome.packPath);
  assert.ok(!entries.includes("lang-de.json"), "the broken file is not in the pack");
  assert.ok(!fs.readdirSync(outcome.webBundlePath as string).includes("lang-de.json"), "nor in the web folder");
  deleteLanguage(projectId, "de");
});

test("a translation behind the base still ships, reported as stale", () => {
  const original = JSON.parse(JSON.stringify(getProjectDetail(projectId).content)) as DraftContent;
  const withExtraNote: DraftContent = {
    ...original,
    notes: [...original.notes, { ...original.notes[0], id: "note-extra" }],
  };
  saveContent(projectId, withExtraNote);
  const detail = getProjectDetail(projectId);
  assert.equal(detail.languages.every((item) => item.baseContentChanged), true, "the flag follows the base hash");
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.deepEqual(outcome.languagesPublished, ["ja", "tr"], "stale languages still ship");
  assert.deepEqual(
    outcome.languagesStale?.map((item) => [item.language, item.missing]),
    [["ja", 1], ["tr", 1]],
  );
  // Back to the original base: the flag clears.
  saveContent(projectId, original);
  assert.equal(getProjectDetail(projectId).languages.every((item) => !item.baseContentChanged), true);
});

test("removing a language drops it from the pack and prunes it from the web folder", () => {
  let detail = removeProjectLanguage(projectId, "ja");
  assert.deepEqual(detail.languages.map((item) => item.language), ["tr"]);
  assert.throws(() => removeProjectLanguage(projectId, "ja"), /no teaching language/);
  const outcome = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.deepEqual(outcome.languagesPublished, ["tr"]);
  const { entries } = unpack(outcome.packPath);
  assert.deepEqual(entries, ["audio.wav", "lang-tr.json", "lesson.json"]);
  const webFiles = fs.readdirSync(outcome.webBundlePath as string).sort();
  assert.deepEqual(webFiles, ["audio.wav", "lang-tr.json", "lesson.json", "sync.json"], "lang-ja.json was pruned");
  detail = removeProjectLanguage(projectId, "tr");
  assert.deepEqual(detail.languages, []);
  const bare = runQuickExport(projectId, { access: "free" }, { archiveRoot });
  assert.equal(bare.languagesPublished, undefined);
  assert.deepEqual(unpack(bare.packPath).entries, ["audio.wav", "lesson.json"]);
  assert.deepEqual(fs.readdirSync(bare.webBundlePath as string).sort(), ["audio.wav", "lesson.json", "sync.json"]);
});

test("ReeTalk projects have no teaching languages", () => {
  const talk = importDraftFile(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json")).projectId;
  assert.throws(() => addLanguageFile(talk, langFile((copy) => (copy.contentLanguage = "tr"), "talk.json")), /ReeTalk/);
});

/* ----------------------- pure units ----------------------- */

const rights: RightsChecklist = {
  audioRights: true,
  lyricsRights: true,
  coverRights: false,
  offlineDownloadAllowed: true,
  demoAudioDisclosure: true,
  evidenceRef: "test",
  notes: "",
  audioCredit: "Silent test audio",
  coverCredit: "",
};

function fixtureLesson(): Lesson {
  const audio = fs.readFileSync(path.join(fixtures, "audio.wav"));
  const media: MediaInfo = {
    audioPath: path.join(fixtures, "audio.wav"),
    audioFileName: "audio.wav",
    audioSha256: sha256Hex(audio),
    mimeType: "audio/wav",
    extension: "wav",
    durationMs: 4000,
    bytes: audio.length,
    importedAt: new Date().toISOString(),
    sourceName: "audio.wav",
  };
  const marks: LyricMark[] = [
    { lineId: "line-1", startMs: 0, endMs: null, reviewed: false, reviewedAudioSha: null },
    { lineId: "line-2", startMs: 2000, endMs: null, reviewed: false, reviewedAudioSha: null },
  ];
  return assembleLesson({
    access: "free",
    content: draft,
    marks,
    media,
    rights,
    release: { contentVersionCode: 3, displayVersion: "1.0.0" },
  });
}

test("sync.json is a deterministic projection of the published lesson", () => {
  const lesson = fixtureLesson();
  const first = buildSyncFile(lesson);
  const second = buildSyncFile(fixtureLesson());
  assert.deepEqual(first, second, "same lesson, same bytes");
  const parsed = JSON.parse(first.toString("utf8")) as { contentVersionCode: number; displayVersion: string };
  assert.equal(parsed.contentVersionCode, 3);
  assert.equal(parsed.displayVersion, "1.0.0");
  assert.throws(() => buildSyncFile({ ...lesson, release: undefined }), /no release block/);
});

test("writeWebBundle writes once, refreshes changed bytes and prunes stale outputs", () => {
  const packPath = path.join(workspace, "v000007.rdpack");
  fs.writeFileSync(packPath, "pack");
  const dir = writeWebBundle(packPath, [
    { name: "lesson.json", data: Buffer.from("a") },
    { name: "sync.json", data: Buffer.from("b") },
    { name: "audio.wav", data: Buffer.from("c") },
    { name: "lang-tr.json", data: Buffer.from("d") },
    { name: "notes.txt", data: Buffer.from("operator's own file, never touched") },
  ]);
  assert.equal(dir, path.join(workspace, "v000007.web"));
  assert.deepEqual(fs.readdirSync(dir).sort(), ["audio.wav", "lang-tr.json", "lesson.json", "notes.txt", "sync.json"]);
  // Same bytes: nothing is rewritten (mtimes would churn otherwise).
  const mtime = fs.statSync(path.join(dir, "lesson.json")).mtimeMs;
  writeWebBundle(packPath, [
    { name: "lesson.json", data: Buffer.from("a") },
    { name: "sync.json", data: Buffer.from("b2") },
    { name: "audio.wav", data: Buffer.from("c") },
  ]);
  assert.equal(fs.statSync(path.join(dir, "lesson.json")).mtimeMs, mtime, "identical bytes are left alone");
  assert.equal(fs.readFileSync(path.join(dir, "sync.json"), "utf8"), "b2", "changed bytes are refreshed");
  assert.ok(!fs.existsSync(path.join(dir, "lang-tr.json")), "a language this export no longer ships is pruned");
  assert.ok(fs.existsSync(path.join(dir, "notes.txt")), "files Studio did not write stay");
  assert.throws(() => writeWebBundle(packPath, [{ name: "../escape.json", data: Buffer.from("x") }]), /unsafe web bundle file name/);
});

test("the ZIP contract holds up to ten language files and no more", () => {
  const entry = (name: string): ZipEntryInput => ({ name: name as ZipEntryInput["name"], data: Buffer.from("{}"), compress: false });
  const codes = ["tr", "ja", "de", "fr", "es", "ru", "ko", "ar", "pt", "it"];
  const base = [entry("lesson.json"), entry("audio.wav")];
  const ten = [...base, ...codes.map((code) => entry(`lang-${code}.json`))];
  // Ten languages fit next to lesson + audio (the 20-entry ceiling leaves room for cover, story and six voices).
  const bytes = buildZip(ten);
  assert.ok(readZipStrict(bytes).entries.length <= ZIP_MAX_ENTRIES);
  assert.throws(() => buildZip([...ten, entry("lang-nl.json")]), /at most 10/);
  assert.throws(() => buildZip([...base, entry("lang-tr.JSON")]), /unknown language entry/);
  assert.throws(() => buildZip([...base, entry("language-tr.json")]), /unknown language entry/);
});
