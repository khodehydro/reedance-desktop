import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ReetalkDraft } from "../src/shared/types";
import {
  MP3_ENCODER_DELAY,
  TTS_GAPS,
  TTS_VOICES,
  autoVoices,
  chunkLines,
  layoutClips,
  narratorVoice,
  ttsRequestCount,
  ttsText,
  voiceGender,
  voicesOf,
} from "../src/shared/tts";
import {
  KeyRing,
  TtsError,
  keyFingerprint,
  keyStatus,
  memoryKeyStateStore,
  nextPacificMidnight,
  audioFromResponse,
  convertProjectWavToMp3,
  encodeMp3,
  errorFromResponse,
  generateForProject,
  generateWithRetry,
  multiSpeakerRequest,
  parseGeminiAudio,
  parseWav,
  planForProject,
  singleSpeakerRequest,
  testConnection,
  trimSilence,
  type FetchLike,
  type TtsTransport,
} from "../src/main/tts";
import { mp3DurationMs, parseMp3Frame, importAudio } from "../src/main/media";
import { importDraftFile } from "../src/main/import";
import { getProjectDetail, readMarks, readMedia, readStoryMarks, saveMarks, saveMedia } from "../src/main/projects";
import { closeDatabase, openDatabase } from "../src/main/db";
import { storyTimingLines } from "../src/shared/storyTiming";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-tts-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/* ---------------- helpers ---------------- */

function tone(ms: number, rate = 24_000, amplitude = 8000, silenceMs = 0): Int16Array {
  const silence = Math.round((silenceMs * rate) / 1000);
  const count = Math.round((ms * rate) / 1000);
  const out = new Int16Array(count + silence * 2);
  for (let index = 0; index < count; index += 1) out[silence + index] = Math.round(amplitude * Math.sin((2 * Math.PI * 440 * index) / rate));
  return out;
}

function wavBytes(samples: Int16Array, rate = 24_000, channels = 1): Buffer {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

function geminiResponse(samples: Int16Array, wav = false): string {
  const raw = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const bytes = wav ? wavBytes(samples) : raw;
  return JSON.stringify({
    candidates: [
      {
        content: { parts: [{ inlineData: { mimeType: wav ? "audio/wav" : "audio/L16;codec=pcm;rate=24000", data: bytes.toString("base64") } }] },
        finishReason: "STOP",
      },
    ],
  });
}

interface Call {
  url: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
}

function fakeTransport(respond: (call: Call, index: number) => { status: number; body: string }): { transport: TtsTransport; calls: Call[]; sleeps: number[] } {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, headers: init.headers, body: init.body ? (JSON.parse(init.body) as Record<string, unknown>) : null };
    calls.push(call);
    const answer = respond(call, calls.length - 1);
    return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, text: async () => answer.body };
  };
  return { transport: { fetch, sleep: async (ms) => void sleeps.push(ms) }, calls, sleeps };
}

/** One clip per request whose length depends on the text, so per-line timings are checkable. */
function speechFor(call: Call): Int16Array {
  const contents = (call.body?.contents as { parts: { text: string }[] }[])[0];
  const text = contents.parts.map((part) => part.text).join(" ");
  return tone(200 + text.length * 10, 24_000, 9000, 120);
}

/* ---------------- voices ---------------- */

test("six studio voices: three male and three female", () => {
  assert.equal(TTS_VOICES.length, 6);
  assert.equal(voicesOf("man").length, 3);
  assert.equal(voicesOf("woman").length, 3);
  for (const voice of TTS_VOICES) assert.equal(voiceGender(voice.name), voice.gender);
});

test("automatic casting follows gender, is stable and never repeats a voice", () => {
  for (let index = 0; index < 50; index += 1) {
    const seed = `en-t${index}-s01`;
    const mixed = autoVoices(seed, ["man", "woman"]);
    assert.equal(voiceGender(mixed[0]), "man");
    assert.equal(voiceGender(mixed[1]), "woman");
    const men = autoVoices(seed, ["man", "man"]);
    assert.notEqual(men[0], men[1]);
    assert.ok(men.every((voice) => voiceGender(voice) === "man"));
    const women = autoVoices(seed, ["woman", "woman"]);
    assert.notEqual(women[0], women[1]);
    assert.deepEqual(autoVoices(seed, ["man", "woman"]), mixed, "same project → same voices");
  }
  const variety = new Set(Array.from({ length: 30 }, (_, index) => autoVoices(`d${index}`, ["man", "woman"]).join("+")));
  assert.ok(variety.size >= 4, "different projects get different voices");
  assert.ok(TTS_VOICES.some((voice) => voice.name === narratorVoice("song-1")));
});

/* ---------------- text, chunks, layout ---------------- */

test("tag characters are removed from the transcript; chunks never split a line", () => {
  assert.equal(ttsText("  Hi <b>there</b> | you  "), "Hi b there /b you");
  const lines = Array.from({ length: 30 }, (_, index) => ({ id: `l${index}`, text: "x".repeat(200) }));
  const groups = chunkLines(lines, 1000);
  assert.equal(groups.flat().length, 30);
  assert.ok(groups.every((group) => group.reduce((sum, line) => sum + line.text.length + 1, 0) <= 1000));
  assert.equal(ttsRequestCount(lines, "per-line"), 30);
  assert.equal(ttsRequestCount([{ text: "a" }, { text: "b" }], "together"), 1);
});

test("per-line layout gives exact intervals including the MP3 encoder delay", () => {
  const rate = 24_000;
  const layout = layoutClips(
    [
      { id: "a", samples: rate, page: 0 },
      { id: "b", samples: rate / 2, page: 0 },
      { id: "c", samples: rate, page: 1 },
    ],
    "story",
    rate,
  );
  const delayMs = (MP3_ENCODER_DELAY * 1000) / rate;
  assert.equal(layout.marks[0].startMs, Math.round(TTS_GAPS.leadIn + delayMs));
  assert.equal(layout.marks[0].endMs, Math.round(TTS_GAPS.leadIn + 1000 + delayMs));
  assert.equal(layout.marks[1].startMs, Math.round(TTS_GAPS.leadIn + 1000 + TTS_GAPS.line + delayMs));
  assert.equal(layout.marks[2].startMs, Math.round(TTS_GAPS.leadIn + 1000 + TTS_GAPS.line + 500 + TTS_GAPS.page + delayMs), "a page change gets the longer pause");
  assert.equal(layout.totalSamples, ((TTS_GAPS.leadIn + 1000 + TTS_GAPS.line + 500 + TTS_GAPS.page + 1000 + TTS_GAPS.tail) * rate) / 1000);
});

/* ---------------- audio ---------------- */

test("WAV and raw L16 from Gemini parse to the same samples", () => {
  const samples = tone(300);
  const fromWav = parseGeminiAudio(wavBytes(samples));
  const fromRaw = parseGeminiAudio(Buffer.from(samples.buffer), "audio/L16;codec=pcm;rate=24000");
  assert.equal(fromWav.sampleRate, 24_000);
  assert.equal(fromRaw.sampleRate, 24_000);
  assert.deepEqual(Array.from(fromWav.samples), Array.from(samples));
  assert.deepEqual(Array.from(fromRaw.samples), Array.from(samples));
  const stereo = parseWav(wavBytes(new Int16Array([1, 2, 3, 4]), 44_100, 2));
  assert.equal(stereo.channels, 2);
  assert.equal(stereo.sampleRate, 44_100);
});

test("silence trimming keeps the voice and a short margin", () => {
  const clip = tone(500, 24_000, 9000, 400);
  const trimmed = trimSilence(clip, 24_000);
  assert.ok(trimmed.length < clip.length - 24_000 * 0.6);
  assert.ok(trimmed.length >= 24_000 * 0.5);
});

test("MP3 output is 128 kbps CBR and readable by the studio's MP3 parser", () => {
  const samples = tone(3000);
  const mp3 = encodeMp3({ samples, sampleRate: 24_000, channels: 1 });
  let offset = 0;
  while (offset < mp3.length && !(mp3[offset] === 0xff && (mp3[offset + 1] & 0xe0) === 0xe0)) offset += 1;
  const frame = parseMp3Frame(mp3, offset);
  assert.ok(frame, "first frame parses");
  assert.equal(frame!.sampleRate, 24_000);
  assert.equal(frame!.mono, true);
  assert.equal(frame!.samples, 576, "MPEG-2 Layer III at 24 kHz");
  assert.equal(Math.floor((frame!.length * frame!.sampleRate) / 72_000), 128, "frame size of a 128 kbps frame");
  const duration = mp3DurationMs(mp3)!;
  assert.ok(Math.abs(duration - 3000) < 120, `duration ${duration}`);
  const kbps = (mp3.length * 8) / (duration / 1000) / 1000;
  assert.ok(kbps > 120 && kbps < 136, `bitrate ${kbps}`);
  assert.ok(mp3.length < wavBytes(samples).length / 2.5, "much smaller than the WAV");
});

/* ---------------- requests ---------------- */

test("request bodies follow the Gemini 3.8 TTS REST schema", () => {
  const multi = multiSpeakerRequest(
    [
      { speaker: "Sara", text: "Hi!" },
      { speaker: "Amir", text: "Hello." },
    ],
    [
      { speaker: "Sara", voice: "Kore" },
      { speaker: "Amir", voice: "Puck" },
    ],
    "",
  ) as Record<string, any>;
  assert.deepEqual(multi.contents[0].parts, [
    { text: "Hi!", speech_metadata: { speaker: "Sara" } },
    { text: "Hello.", speech_metadata: { speaker: "Amir" } },
  ]);
  assert.deepEqual(multi.generationConfig.responseModalities, ["AUDIO"]);
  assert.deepEqual(multi.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs[1], {
    speaker: "Amir",
    voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } },
  });
  assert.deepEqual(multi.generationConfig.responseFormat, { audio: { mimeType: "AUDIO_L16", sampleRate: 24_000 } });
  const single = singleSpeakerRequest("Once upon a time.", "Aoede", "speaking slowly") as Record<string, any>;
  assert.deepEqual(single.contents[0].parts[0], { text: "Once upon a time.", speech_metadata: { style: "speaking slowly" } });
  assert.deepEqual(single.generationConfig.speechConfig, { voiceConfig: { voice: "Aoede" } });
});

test("API errors map to clear messages; daily quota is not retried", () => {
  const invalid = errorFromResponse(400, { error: { message: "API key not valid. Please pass a valid API key.", details: [{ reason: "API_KEY_INVALID" }] } });
  assert.equal(invalid.status, 401);
  assert.match(invalid.message, /کلید API معتبر نیست/);
  const minute = errorFromResponse(429, { error: { message: "Quota exceeded", details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "17s" }] } });
  assert.equal(minute.retryable, true);
  assert.equal(minute.retryAfterSeconds, 17);
  const daily = errorFromResponse(429, {
    error: { message: "Quota exceeded", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] },
  });
  assert.equal(daily.retryable, false);
  assert.equal(daily.daily, true);
  assert.match(daily.message, /سهمیه روزانه/);
});

test("rate limits wait for retryDelay; an unknown responseFormat falls back to WAV", async () => {
  const samples = tone(400);
  const { transport, calls, sleeps } = fakeTransport((_call, index) =>
    index === 0
      ? { status: 429, body: JSON.stringify({ error: { message: "slow down", details: [{ retryDelay: "3s" }] } }) }
      : index === 1
        ? { status: 400, body: JSON.stringify({ error: { message: 'Invalid JSON payload received. Unknown name "responseFormat" at \'generation_config\'' } }) }
        : { status: 200, body: geminiResponse(samples, true) },
  );
  const waits: number[] = [];
  const state = { options: { rawPcm: true, singleVoiceForm: "voice" as const, turnForm: "parts" as const } };
  const audio = await generateWithRetry(transport, "k".repeat(39), "gemini-3.8-flash-tts", (options) => singleSpeakerRequest("Hi", "Kore", "", options), state, (seconds) => waits.push(seconds));
  assert.deepEqual(waits, [3]);
  assert.deepEqual(sleeps, [3000]);
  assert.equal(calls.length, 3);
  assert.ok(!("responseFormat" in (calls[2].body!.generationConfig as object)), "retried without responseFormat");
  assert.equal(state.options.rawPcm, false);
  assert.equal(audio.samples.length, samples.length);
  assert.equal(calls[0].headers["x-goog-api-key"], "k".repeat(39));
  assert.match(calls[0].url, /\/v1beta\/models\/gemini-3\.8-flash-tts:generateContent$/);
});

test("a response without audio is a clear error", () => {
  assert.throws(() => audioFromResponse({ candidates: [{ content: { parts: [] }, finishReason: "OTHER" }] }), (error: unknown) => error instanceof TtsError && /no audio/.test(error.message));
});

test("connection test lists models without generating speech", async () => {
  const { transport, calls } = fakeTransport(() => ({
    status: 200,
    body: JSON.stringify({ models: [{ name: "models/gemini-3.8-flash-tts" }, { name: "models/gemini-3.8-flash-lite-tts" }, { name: "models/gemini-3-pro" }] }),
  }));
  const ok = await testConnection(transport, "key", "gemini-3.8-flash-tts");
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.models, ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"]);
  assert.equal(calls[0].body, null, "GET, no body");
  assert.match(calls[0].url, /\/v1beta\/models\?pageSize=1000$/);
  const bad = fakeTransport(() => ({ status: 400, body: JSON.stringify({ error: { message: "API key not valid." } }) }));
  const failed = await testConnection(bad.transport, "key", "gemini-3.8-flash-tts");
  assert.equal(failed.ok, false);
  assert.match(failed.message, /not valid/);
});

/* ---------------- end to end on a project ---------------- */

let reetalkProject = "";

test("ReeTalk per-line: one MP3 on the project and every turn timed exactly", async () => {
  const source = path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json");
  const target = path.join(workspace, "dialogue.json");
  fs.copyFileSync(source, target);
  reetalkProject = importDraftFile(target).projectId;
  const draft = JSON.parse(fs.readFileSync(source, "utf8")) as ReetalkDraft;

  const plan = planForProject(reetalkProject, "dialogue");
  assert.equal(plan.lines, draft.turns.length);
  assert.equal(plan.requests["per-line"], draft.turns.length);
  assert.equal(plan.replaces, false);

  const { transport, calls } = fakeTransport((call) => ({ status: 200, body: geminiResponse(speechFor(call)) }));
  const events: string[] = [];
  const result = await generateForProject(reetalkProject, { target: "dialogue", mode: "per-line", pace: "natural", voices: plan.voices }, "test-key", transport, (event) => events.push(event.phase), undefined, "gemini-3.8-flash-tts");
  assert.equal(calls.length, draft.turns.length);
  assert.equal(result.timed, true);
  assert.equal(result.cached, 0);
  assert.ok(events.includes("encode") && events.includes("save"));

  // Each turn is spoken by its speaker's voice.
  draft.turns.forEach((turn, index) => {
    const voice = (calls[index].body!.generationConfig as any).speechConfig.voiceConfig.voice;
    assert.equal(voice, plan.voices[turn.speakerId]);
  });

  const media = readMedia(reetalkProject)!.media;
  assert.equal(media.extension, "mp3");
  assert.equal(media.mimeType, "audio/mpeg");
  assert.ok(media.durationMs > 0);
  const marks = readMarks(reetalkProject).sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
  assert.equal(marks.length, draft.turns.length);
  assert.deepEqual(marks.map((mark) => mark.lineId), draft.turns.map((turn) => turn.id));
  for (const mark of marks) {
    assert.ok(mark.startMs !== null && mark.endMs !== null && mark.endMs > mark.startMs);
    assert.ok(mark.endMs! <= media.durationMs);
  }

  // Running again uses the cache: no requests.
  const again = fakeTransport(() => ({ status: 500, body: "{}" }));
  const second = await generateForProject(reetalkProject, { target: "dialogue", mode: "per-line", pace: "natural", voices: plan.voices }, "test-key", again.transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  assert.equal(again.calls.length, 0);
  assert.equal(second.cached, draft.turns.length);
});

test("ReeTalk together: one multi-speaker request, timings cleared for auto-sync", async () => {
  const draft = JSON.parse(fs.readFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), "utf8")) as ReetalkDraft;
  const plan = planForProject(reetalkProject, "dialogue");
  assert.equal(plan.replaces, true);
  assert.equal(plan.existingMarks, draft.turns.length);
  const { transport, calls } = fakeTransport((call) => ({ status: 200, body: geminiResponse(speechFor(call), true) }));
  const result = await generateForProject(reetalkProject, { target: "dialogue", mode: "together", pace: "slow", voices: plan.voices }, "test-key", transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  assert.equal(calls.length, 1);
  assert.equal(result.timed, false);
  const body = calls[0].body as any;
  assert.equal(body.contents[0].parts.length, draft.turns.length);
  assert.ok(body.contents[0].parts.every((part: any) => part.speech_metadata.style.includes("slowly")));
  const configs = body.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs;
  assert.equal(configs.length, 2);
  assert.notEqual(configs[0].voiceConfig.prebuiltVoiceConfig.voiceName, configs[1].voiceConfig.prebuiltVoiceConfig.voiceName);
  const speakers = new Set(body.contents[0].parts.map((part: any) => part.speech_metadata.speaker));
  assert.deepEqual([...speakers].sort(), configs.map((entry: any) => entry.speaker).sort());
  assert.equal(readMarks(reetalkProject).filter((mark) => mark.startMs !== null).length, 0, "new audio → old timings gone");
});

test("the two speakers may not share a voice", async () => {
  const plan = planForProject(reetalkProject, "dialogue");
  const ids = Object.keys(plan.voices);
  const { transport } = fakeTransport(() => ({ status: 200, body: geminiResponse(tone(100)) }));
  await assert.rejects(
    generateForProject(reetalkProject, { target: "dialogue", mode: "together", pace: "natural", voices: { [ids[0]]: "Kore", [ids[1]]: "Kore" } }, "k", transport, () => undefined, undefined, "gemini-3.8-flash-tts"),
    /different voices/,
  );
});

test("song story per-line: story audio becomes MP3 and every story line is timed", async () => {
  const fixtures = path.join(repo, "contracts", "fixtures");
  const projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
  const { transport: early } = fakeTransport(() => ({ status: 200, body: geminiResponse(tone(100)) }));
  await assert.rejects(
    generateForProject(projectId, { target: "story", mode: "per-line", pace: "natural", voices: {} }, "k", early, () => undefined, undefined, "gemini-3.8-flash-tts"),
    /song audio/,
  );
  const imported = importAudio(projectId, path.join(fixtures, "audio.wav"), null).media;
  saveMedia(projectId, imported.durationMs > 0 ? imported : { ...imported, durationMs: 4000 }, true);

  const { transport, calls } = fakeTransport((call) => ({ status: 200, body: geminiResponse(speechFor(call)) }));
  const result = await generateForProject(projectId, { target: "story", mode: "per-line", pace: "natural", voices: {} }, "k", transport, () => undefined, undefined, "gemini-3.8-flash-tts");
  const detail = getProjectDetail(projectId);
  const lines = storyTimingLines(detail.content as never);
  assert.equal(calls.length, lines.length);
  assert.equal(result.timed, true);
  const media = readMedia(projectId)!.media;
  assert.equal(media.storyAudioExtension, "mp3");
  assert.equal(media.extension, "wav", "the song audio is untouched");
  const marks = readStoryMarks(projectId);
  assert.equal(marks.length, lines.length);
  assert.ok(marks.every((mark) => mark.audioSha === media.storyAudioSha256 && mark.startMs !== null));
  const narrator = (calls[0].body!.generationConfig as any).speechConfig.voiceConfig.voice;
  assert.equal(result.voices.narrator, narrator);
});

test("an existing WAV converts to MP3 128 kbps and keeps its timings", () => {
  const fixtures = path.join(repo, "contracts", "fixtures");
  const draftFile = path.join(workspace, "wav-song.rddraft.json");
  const songDraft = JSON.parse(fs.readFileSync(path.join(fixtures, "quiet-step.rddraft.json"), "utf8"));
  songDraft.songId = "quiet-step-wav";
  fs.writeFileSync(draftFile, JSON.stringify(songDraft));
  const projectId = importDraftFile(draftFile).projectId;
  const wavFile = path.join(workspace, "song.wav");
  fs.writeFileSync(wavFile, wavBytes(tone(6000, 44_100), 44_100));
  const imported = importAudio(projectId, wavFile, null).media;
  saveMedia(projectId, imported, true);
  const content = getProjectDetail(projectId).content as never as { lyrics: { id: string }[] };
  saveMarks(projectId, [{ lineId: content.lyrics[0].id, startMs: 1000, endMs: 2000 }], imported, content as never);
  const result = convertProjectWavToMp3(projectId, "audio");
  assert.ok(result.afterBytes < result.beforeBytes / 4);
  assert.equal(result.keptMarks, 1);
  const media = readMedia(projectId)!.media;
  assert.equal(media.extension, "mp3");
  const shift = Math.round((MP3_ENCODER_DELAY * 1000) / 44_100);
  const mark = readMarks(projectId).find((entry) => entry.lineId === content.lyrics[0].id)!;
  assert.equal(mark.startMs, 1000 + shift);
  assert.equal(mark.endMs, 2000 + shift);
  assert.throws(() => convertProjectWavToMp3(projectId, "audio"), /only a WAV/);
});

/* ---------------- ten keys with automatic switching (1.0.21) ---------------- */

const ringKey = (slot: number, key: string) => ({ slot, key, fp: keyFingerprint(key) });
const dailyBody = JSON.stringify({
  error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "Quota exceeded", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }, { retryDelay: "40s" }] },
});

test("the free-tier day ends at midnight Pacific time", () => {
  for (const now of [Date.UTC(2026, 10, 25, 12, 0, 0), Date.UTC(2026, 6, 1, 6, 59, 0), Date.UTC(2026, 2, 8, 9, 30, 0)]) {
    const reset = nextPacificMidnight(now);
    assert.ok(reset > now && reset - now <= 25 * 3600_000, `${new Date(now).toISOString()} → ${new Date(reset).toISOString()}`);
    const la = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date(reset));
    assert.ok(la === "00:00" || la === "01:00" || la === "23:00", `LA time ${la}`);
  }
});

test("when a key's daily quota runs out the next key takes over, and it is remembered", async () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(repo, "tests", "fixtures", "reetalk-en-t01-s01.json"), "utf8")) as ReetalkDraft;
  const store = memoryKeyStateStore();
  const keys = [ringKey(0, "key-A-aaaaaaaaaaaaaaaaaaaa"), ringKey(3, "key-B-bbbbbbbbbbbbbbbbbbbb"), ringKey(7, "key-C-cccccccccccccccccccc")];
  let bCount = 0;
  const { transport, calls, sleeps } = fakeTransport((call) => {
    const key = call.headers["x-goog-api-key"];
    if (key === keys[0].key) return { status: 429, body: dailyBody };
    if (key === keys[1].key) {
      bCount += 1;
      return bCount <= 3 ? { status: 200, body: geminiResponse(speechFor(call)) } : { status: 429, body: dailyBody };
    }
    return { status: 200, body: geminiResponse(speechFor(call)) };
  });
  const events: { phase: string; fromSlot?: number; keySlot?: number; reason?: string }[] = [];
  const ring = new KeyRing(keys, store);
  // Different text from the earlier tests, so nothing comes from the cache.
  const script = {
    target: "dialogue" as const,
    seed: "rotation",
    speakers: fixture.speakers.map((speaker) => ({ id: speaker.id, label: speaker.name, gender: speaker.gender })),
    lines: fixture.turns.map((turn) => ({ id: turn.id, text: `${turn.text} (rotation)`, speaker: turn.speakerId })),
  };
  const { synthesize } = await import("../src/main/tts");
  const voices = Object.fromEntries(script.speakers.map((speaker, index) => [speaker.id, index === 0 ? "Kore" : "Puck"])) as Record<string, "Kore" | "Puck">;
  const result = await synthesize(script, { target: "dialogue", mode: "per-line", pace: "natural", voices }, ring, "gemini-3.8-flash-tts", transport, (event) => events.push(event));
  assert.deepEqual(result.keySlots, [3, 7], "key A never produced audio; B then C did");
  assert.equal(result.keySwitches, 2);
  assert.deepEqual(sleeps, [], "switching keys needs no waiting");
  const switches = events.filter((event) => event.phase === "switch");
  assert.deepEqual(switches.map((event) => [event.fromSlot, event.keySlot, event.reason]), [
    [0, 3, "daily"],
    [3, 7, "daily"],
  ]);
  assert.equal(calls.filter((call) => call.headers["x-goog-api-key"] === keys[0].key).length, 1, "a used-up key is asked only once");

  // Next run: A and B stay aside until the reset, C (the last that worked) is first.
  const status = keyStatus(keys.map((key) => ({ slot: key.slot, last4: key.key.slice(-4), encrypted: true, fp: key.fp })), "gemini-3.8-flash-tts", store);
  assert.equal(status.activeSlot, 7);
  const bySlot = (slot: number) => status.keys.find((entry) => entry.slot === slot)!;
  assert.ok(bySlot(0).exhaustedUntil && bySlot(3).exhaustedUntil);
  assert.equal(bySlot(7).exhaustedUntil, null);
  assert.equal(status.keys.length, 3, "1.0.22: only stored keys are listed, no fixed slots");
  assert.deepEqual(status.keys.map((entry) => entry.slot), [0, 3, 7]);
  assert.equal(status.kind, "tts");
  const next = new KeyRing(keys, store);
  const pick = next.pick();
  assert.ok("key" in pick && pick.key.slot === 7);

  // After the Pacific midnight every key is usable again.
  const tomorrow = new KeyRing(keys, store, () => nextPacificMidnight() + 60_000);
  assert.equal(tomorrow.blocked(keys[0]), null);
});

test("a rate limit moves to the next key at once instead of waiting", async () => {
  const keys = [ringKey(0, "rate-A-aaaaaaaaaaaaaaaaaaaa"), ringKey(1, "rate-B-bbbbbbbbbbbbbbbbbbbb")];
  const { transport, sleeps } = fakeTransport((call) =>
    call.headers["x-goog-api-key"] === keys[0].key
      ? { status: 429, body: JSON.stringify({ error: { message: "per minute", details: [{ retryDelay: "30s" }] } }) }
      : { status: 200, body: geminiResponse(tone(200)) },
  );
  const ring = new KeyRing(keys);
  const switches: unknown[] = [];
  await generateWithRetry(transport, ring, "gemini-3.8-flash-tts", (options) => singleSpeakerRequest("rate", "Kore", "", options), { options: { rawPcm: true, singleVoiceForm: "voice", turnForm: "parts" } }, { onSwitch: (...args) => switches.push(args) });
  assert.deepEqual(sleeps, []);
  assert.deepEqual(switches, [[0, 1, "rate"]]);
  assert.deepEqual([...ring.used], [1]);
});

test("rejected keys are skipped for good; with every key used up the error says when it resets", async () => {
  const store = memoryKeyStateStore();
  const keys = [ringKey(0, "bad-A-aaaaaaaaaaaaaaaaaaaaa"), ringKey(1, "out-B-bbbbbbbbbbbbbbbbbbbbb")];
  const { transport, calls } = fakeTransport((call) =>
    call.headers["x-goog-api-key"] === keys[0].key
      ? { status: 400, body: JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key.", details: [{ reason: "API_KEY_INVALID" }] } }) }
      : { status: 429, body: dailyBody },
  );
  const build = (options: Parameters<typeof singleSpeakerRequest>[3]) => singleSpeakerRequest("x", "Kore", "", options);
  await assert.rejects(
    generateWithRetry(transport, new KeyRing(keys, store), "gemini-3.8-flash-tts", build, { options: { rawPcm: true, singleVoiceForm: "voice", turnForm: "parts" } }),
    (error: unknown) => error instanceof TtsError && /هیچ کلید قابل‌استفاده/.test(error.message),
  );
  assert.equal(calls.length, 2);
  const status = keyStatus(keys.map((key) => ({ slot: key.slot, last4: "xxxx", encrypted: true, fp: key.fp })), "gemini-3.8-flash-tts", store);
  assert.ok(status.keys[0].invalid);
  assert.ok(status.keys[1].exhaustedUntil);

  // Replace the rejected key's state: only the used-up one is left → "all used up" message.
  KeyRing.reset(store, keys[0].fp);
  const onlyOut = fakeTransport(() => ({ status: 429, body: dailyBody }));
  await assert.rejects(
    generateWithRetry(onlyOut.transport, new KeyRing([keys[1]], store), "gemini-3.8-flash-tts", build, { options: { rawPcm: true, singleVoiceForm: "voice", turnForm: "parts" } }),
    (error: unknown) => error instanceof TtsError && error.daily && /سهمیهٔ روزانهٔ همهٔ 1 کلید/.test(error.message),
  );
  assert.equal(onlyOut.calls.length, 0, "a key known to be used up is not even tried");
});
