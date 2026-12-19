/**
 * Song lyrics auto-sync through the main process (1.0.36): `target: "lyrics"`
 * syncs the lyric lines against the song audio, and the recognition of the
 * isolated vocal is cached apart from a run on the full mix.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { DraftContent } from "../src/shared/types";
import { closeDatabase, openDatabase } from "../src/main/db";
import { importDraftFile } from "../src/main/import";
import { importAudio } from "../src/main/media";
import { readProjectContent, loadProject, saveMedia } from "../src/main/projects";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-lyrics-sync-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_WHISPER_HOME = path.join(workspace, "whisper");
process.env.REEDANCE_WHISPER_CLI = path.join(workspace, "no-such-whisper-cli");
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("target lyrics: the lyric lines are synced on the song audio; the vocal recognition has its own cache", async () => {
  const { autoSyncRun } = await import("../src/main/autoSync");
  const { projectId } = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json"));
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null).media;
  const media = { ...imported, durationMs: 20_000 };
  saveMedia(projectId, media, true);
  const content = readProjectContent(loadProject(projectId)) as DraftContent;
  const lyrics = content.lyrics.filter((line) => line.text.trim());
  assert.ok(lyrics.length >= 2, "the fixture has lyric lines");

  // Recognition of the isolated vocal, as whisper would have cached it.
  const words: { text: string; startMs: number; endMs: number; p: number }[] = [];
  const step = Math.floor(18_000 / lyrics.length);
  lyrics.forEach((line, index) => {
    const parts = line.text.split(/\s+/).filter(Boolean);
    parts.forEach((part, position) => {
      const startMs = 1000 + index * step + Math.floor((position * step * 0.8) / parts.length);
      words.push({ text: part, startMs, endMs: startMs + Math.floor((step * 0.7) / parts.length), p: 0.9 });
    });
  });
  const cacheDir = path.join(workspace, "whisper", "cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const language = content.targetLanguage;
  fs.writeFileSync(path.join(cacheDir, `${media.audioSha256}.large-v3.${language}.vocals.words.json`), JSON.stringify({ words }));

  // The isolated vocal: a voiced burst under every recognised word, a quiet floor elsewhere.
  const pcm = new Int16Array(16000 * 20);
  for (let index = 0; index < pcm.length; index += 1) pcm[index] = ((index * 7919) % 61) - 30;
  for (const word of words) {
    for (let index = Math.floor(word.startMs * 16); index < Math.floor(word.endMs * 16); index += 1) pcm[index] = Math.round(8000 * Math.sin((2 * Math.PI * 180 * index) / 16000));
  }
  const events: string[] = [];
  const result = await autoSyncRun(projectId, { pcm, sampleRate: 16000, modelId: "large-v3", fresh: false, target: "lyrics", vocals: true }, (event) => events.push(event.phase));
  assert.equal(result.mode, "lyrics");
  assert.equal(result.cached, true);
  assert.deepEqual(result.lines.map((line) => line.lineId), lyrics.map((line) => line.id), "every lyric line, in order");
  assert.ok(result.matchedRatio > 0.9);
  result.lines.forEach((line, index) => {
    assert.ok(Math.abs(line.startMs - (1000 + index * step)) < 200, `line ${index + 1} near its words (${line.startMs})`);
    assert.ok(!line.reasons.includes("no-pause"));
  });
  assert.ok(events.includes("align"));

  // The full-mix run does not reuse the vocal cache: it needs whisper (missing here).
  await assert.rejects(
    autoSyncRun(projectId, { pcm, sampleRate: 16000, modelId: "large-v3", fresh: false, target: "lyrics", vocals: false }, () => undefined),
    /model|engine|whisper/i,
  );
  // Without a target a song project refuses: the story path is gone (Studio 1.0.76).
  await assert.rejects(autoSyncRun(projectId, { pcm, sampleRate: 16000, modelId: "large-v3", fresh: false }, () => undefined), /target must be lyrics/);
});
