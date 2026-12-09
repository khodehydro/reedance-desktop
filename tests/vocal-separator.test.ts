/**
 * Neural vocal separator (1.0.37): the stems-split command line and progress
 * parsing, the run through a stand-in binary (relative ASCII paths, progress,
 * cache per song + quality, failure and cancel), the main-process entry for a
 * song project, and the recognition cache kept apart per vocal source.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import {
  SEPARATOR_MODEL,
  looksLikeWav,
  parseStemsProgress,
  remainingSeconds,
  separatorOverlap,
  separatorVocalTag,
  stemsSplitArgs,
  wavInterleaved,
} from "../src/shared/vocalSeparator";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { saveMedia } from "../src/main/projects";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-separator-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_WHISPER_HOME = path.join(workspace, "whisper");
process.env.REEDANCE_SEPARATOR_HOME = path.join(workspace, "separator");
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

/**
 * Stand-in for stems-split: checks the arguments the studio passes, reports
 * progress the way the real tool does ("\r[stems] segment i/n"), and writes
 * the input back as <out>/vocals.wav. FAKE_STEMS_MODE=fail|slow changes it.
 */
const fakeBinary = path.join(workspace, "fake-stems-split");
const fakeLog = path.join(workspace, "fake-stems-calls.log");
fs.writeFileSync(
  fakeBinary,
  `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
const get = (flag) => args[args.indexOf(flag) + 1];
fs.appendFileSync(${JSON.stringify(fakeLog)}, JSON.stringify({ cwd: process.cwd(), args }) + "\\n");
const mode = process.env.FAKE_STEMS_MODE || "ok";
for (const flag of ["-m", "-i", "-o"]) {
  const value = get(flag);
  if (flag !== "-m" && (path.isAbsolute(value) || /[^\\x20-\\x7e]/.test(value))) { console.error("error: path must be relative ASCII: " + value); process.exit(3); }
}
if (get("--stems") !== "vocals") { console.error("error: only the vocal stem is expected"); process.exit(2); }
const input = fs.readFileSync(get("-i"));
process.stderr.write("[stems] mel_band_roformer_kim (1 stems, 1 model) on CPU: 2.0 s of audio\\n");
if (mode === "fail") { console.error("error: failed to load model"); process.exit(1); }
const total = 4;
let done = 0;
const tick = () => {
  done += 1;
  process.stderr.write("\\r[stems] segment " + done + "/" + total + (done === total ? "\\n" : ""));
  if (done < total) setTimeout(tick, mode === "slow" ? 2000 : 5);
  else {
    fs.mkdirSync(get("-o"), { recursive: true });
    fs.writeFileSync(path.join(get("-o"), "vocals.wav"), input);
    process.stdout.write(get("-o") + "/vocals.wav\\n");
  }
};
tick();
`,
);
fs.chmodSync(fakeBinary, 0o755);

function calls(): { cwd: string; args: string[] }[] {
  try {
    return fs
      .readFileSync(fakeLog, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { cwd: string; args: string[] });
  } catch {
    return [];
  }
}

function songWav(seconds = 2): Uint8Array {
  const rate = 44100;
  const pcm = new Int16Array(rate * seconds * 2);
  for (let frame = 0; frame < rate * seconds; frame += 1) {
    const value = Math.round(6000 * Math.sin((2 * Math.PI * 220 * frame) / rate));
    pcm[frame * 2] = value;
    pcm[frame * 2 + 1] = value;
  }
  return wavInterleaved(pcm, rate, 2);
}

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

// The fake engine is a Node script with a shebang, which Windows cannot spawn directly
// (same as the whisper tests); the real stems-split is exercised on Windows by the
// `separator` job of autosync-e2e.
const skipFake = process.platform === "win32";

test("stems-split command line, progress parsing and the WAV helpers", () => {
  const fast = stemsSplitArgs({ model: "models/m.gguf", wav: "work/a.wav", out: "work/a", quality: "fast", threads: 6 });
  assert.deepEqual(fast, ["-m", "models/m.gguf", "-i", "work/a.wav", "-o", "work/a", "--stems", "vocals", "--overlap", "0.2", "--threads", "6"]);
  assert.equal(separatorOverlap("full"), 0.5);
  assert.ok(stemsSplitArgs({ model: "m", wav: "w", out: "o", quality: "full", threads: 2 }).join(" ").includes("--overlap 0.5"));
  assert.ok(!stemsSplitArgs({ model: "m", wav: "w", out: "o", quality: "fast" }).includes("--threads"), "default: stems.cpp picks the physical cores");
  assert.equal(separatorVocalTag("fast"), "roformer-kim-fast");

  assert.equal(parseStemsProgress("\r[stems] segment 3/40"), 7);
  assert.equal(parseStemsProgress("[stems] segment 40/40"), 100);
  assert.equal(parseStemsProgress("[stems] separated in 12.00 s (1.2x realtime)"), null);
  assert.equal(parseStemsProgress("[stems] segment 1/0"), null);

  assert.equal(remainingSeconds(2000, 50), null, "too early for an estimate");
  assert.equal(remainingSeconds(60_000, 25), 180);
  assert.equal(remainingSeconds(60_000, 100), null);

  const wav = wavInterleaved(new Int16Array([1, -1, 2, -2]), 44100, 2);
  const view = new DataView(wav.buffer);
  assert.ok(looksLikeWav(wav));
  assert.equal(view.getUint16(22, true), 2, "channels");
  assert.equal(view.getUint32(24, true), 44100, "rate");
  assert.equal(view.getUint32(28, true), 44100 * 4, "byte rate");
  assert.equal(view.getUint32(40, true), 8, "data bytes");
  assert.equal(wav.length, 52);
  assert.ok(!looksLikeWav(new Uint8Array(10)));

  // The pinned model is the published F16 file.
  assert.equal(SEPARATOR_MODEL.bytes, 456_987_072);
  assert.match(SEPARATOR_MODEL.sha256, /^[a-f0-9]{64}$/);
  assert.match(SEPARATOR_MODEL.url, /\/resolve\/[0-9a-f]{40}\/mel_band_roformer_kim-0\.2B-v1\.0-F16\.gguf$/);
});

test("separateVocals: relative paths, progress, cache per song and quality, fresh re-run", { skip: skipFake }, async () => {
  const { separateVocals, vocalCachePath } = await import("../src/main/separator");
  const sha = "a".repeat(64);
  const input = songWav();
  const percents: number[] = [];
  const first = await separateVocals({ audioSha: sha, wav: input, quality: "fast", binary: fakeBinary, modelFile: path.join(workspace, "model.gguf"), threads: 3, onProgress: (p) => percents.push(p) });
  assert.equal(first.cached, false);
  assert.deepEqual(Buffer.from(first.wav), Buffer.from(input), "the stem written by the tool comes back");
  assert.deepEqual(percents, [25, 50, 75, 100]);
  const call = calls().at(-1)!;
  assert.equal(path.resolve(call.cwd), path.resolve(workspace, "separator"), "runs inside the separator home");
  assert.ok(call.args.includes("--threads") && call.args[call.args.indexOf("--threads") + 1] === "3");
  assert.ok(fs.existsSync(vocalCachePath(sha, "fast")), "the vocal is cached");
  const work = path.join(workspace, "separator", "work");
  assert.deepEqual(fs.readdirSync(work), [], "the work folder is cleaned up");

  // Cached: no tool needed at all.
  const again = await separateVocals({ audioSha: sha, wav: input, quality: "fast", binary: path.join(workspace, "missing") });
  assert.equal(again.cached, true);
  // Another quality is another vocal.
  const before = calls().length;
  const full = await separateVocals({ audioSha: sha, wav: input, quality: "full", binary: fakeBinary, modelFile: "x.gguf" });
  assert.equal(full.cached, false);
  assert.equal(calls().length, before + 1);
  assert.ok(calls().at(-1)!.args.join(" ").includes("--overlap 0.5"));
  // fresh ignores the cache.
  const fresh = await separateVocals({ audioSha: sha, wav: input, quality: "fast", fresh: true, binary: fakeBinary, modelFile: "x.gguf" });
  assert.equal(fresh.cached, false);
});

test("separateVocals: missing model, tool failure and cancel", { skip: skipFake }, async () => {
  const { separateVocals, separationRunning } = await import("../src/main/separator");
  const sha = "b".repeat(64);
  await assert.rejects(separateVocals({ audioSha: sha, wav: songWav(), quality: "fast", binary: fakeBinary }), /download the separator model first/);

  process.env.FAKE_STEMS_MODE = "fail";
  try {
    await assert.rejects(separateVocals({ audioSha: sha, wav: songWav(), quality: "fast", binary: fakeBinary, modelFile: "x.gguf" }), /exited with code 1: .*failed to load model/);
  } finally {
    delete process.env.FAKE_STEMS_MODE;
  }

  process.env.FAKE_STEMS_MODE = "slow";
  try {
    const controller = new AbortController();
    const job = separateVocals({ audioSha: sha, wav: songWav(), quality: "fast", binary: fakeBinary, modelFile: "x.gguf", signal: controller.signal, onProgress: () => controller.abort() });
    await assert.rejects(job, /cancelled/);
    assert.equal(separationRunning(), false);
  } finally {
    delete process.env.FAKE_STEMS_MODE;
  }
  await assert.rejects(separateVocals({ audioSha: "not-a-sha", wav: songWav(), quality: "fast", binary: fakeBinary, modelFile: "x.gguf" }), /invalid audio hash/);
});

test("autoSyncSeparate: song projects only, needs the downloaded model, status reports the separator", { skip: skipFake }, async () => {
  const { autoSyncSeparate, autoSyncStatus, recognitionCacheFile } = await import("../src/main/autoSync");
  const { separatorModelsDir } = await import("../src/main/separator");
  const { projectId } = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  saveMedia(projectId, importAudio(projectId, path.join(fixtures, "audio.wav"), null).media, true);
  const pcm = new Int16Array(44100 * 2 * 2);

  process.env.REEDANCE_STEMS_CLI = path.join(workspace, "no-such-stems-split");
  let status = autoSyncStatus();
  assert.equal(status.separator.engineAvailable, false);
  assert.equal(status.separator.model.downloaded, false);
  assert.equal(status.separator.model.bytes, SEPARATOR_MODEL.bytes);
  await assert.rejects(autoSyncSeparate(projectId, { pcm, sampleRate: 44100, channels: 2, quality: "fast", fresh: false }, () => undefined), /stems-split|separator/);

  process.env.REEDANCE_STEMS_CLI = fakeBinary;
  await assert.rejects(autoSyncSeparate(projectId, { pcm, sampleRate: 44100, channels: 2, quality: "fast", fresh: false }, () => undefined), /download the separator model first/);

  // A "downloaded" model: exact size (sparse) + the verified stamp, as the downloader leaves it.
  fs.mkdirSync(separatorModelsDir(), { recursive: true });
  const modelFile = path.join(separatorModelsDir(), SEPARATOR_MODEL.fileName);
  fs.closeSync(fs.openSync(modelFile, "w"));
  fs.truncateSync(modelFile, SEPARATOR_MODEL.bytes);
  fs.writeFileSync(`${modelFile}.verified`, SEPARATOR_MODEL.sha256);
  status = autoSyncStatus();
  assert.equal(status.separator.engineAvailable, true);
  assert.equal(status.separator.model.downloaded, true);

  const phases: string[] = [];
  const result = await autoSyncSeparate(projectId, { pcm, sampleRate: 44100, channels: 2, quality: "fast", fresh: false }, (event) => phases.push(`${event.phase}:${event.percent}`));
  assert.equal(result.cached, false);
  assert.ok(looksLikeWav(result.wav));
  assert.equal(new DataView(result.wav.buffer, result.wav.byteOffset).getUint16(22, true), 2, "stereo stem");
  assert.deepEqual(phases.filter((phase) => phase.startsWith("separate")).at(-1), "separate:100");
  const relModel = calls().at(-1)!.args[1];
  assert.equal(relModel, `models/${SEPARATOR_MODEL.fileName}`, "the model is passed relative to the separator home");
  assert.ok(!calls().at(-1)!.args.includes("--threads"), "the app lets stems.cpp choose the thread count");
  const cached = await autoSyncSeparate(projectId, { pcm, sampleRate: 44100, channels: 2, quality: "fast", fresh: false }, () => undefined);
  assert.equal(cached.cached, true);
  delete process.env.REEDANCE_STEMS_CLI;

  // Recognition cache names: the separated vocal never reuses the full-mix or DSP-vocal recognition.
  const name = (file: string): string => path.basename(file);
  assert.equal(name(recognitionCacheFile("f".repeat(64), "large-v3", "en")), `${"f".repeat(64)}.large-v3.en.words.json`);
  assert.equal(name(recognitionCacheFile("f".repeat(64), "large-v3", "en", true)), `${"f".repeat(64)}.large-v3.en.vocals.words.json`, "1.0.36 DSP vocal keeps its cache name");
  assert.equal(name(recognitionCacheFile("f".repeat(64), "large-v3", "en", true, "roformer-kim-fast")), `${"f".repeat(64)}.large-v3.en.vocals-roformer-kim-fast.words.json`);
  assert.equal(name(recognitionCacheFile("f".repeat(64), "large-v3", "en", false, "roformer-kim-fast")), `${"f".repeat(64)}.large-v3.en.words.json`, "no vocal, no tag");
});
