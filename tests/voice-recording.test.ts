/**
 * Recording a teacher voice in the Studio (1.0.49): the pure parts of the
 * recorder (silence trim, level checks, warnings, the WAV preview, the
 * teleprompter text) and the window's permission policy (microphone only,
 * Studio page only).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  floatToInt16,
  frameLevelsDb,
  int16Wav,
  meterFraction,
  RECORD_SAMPLE_RATE,
  recordingStats,
  recordingWarnings,
  silenceTrim,
  teleprompterText,
} from "../src/shared/voiceRecording";
import { allowPermissionCheck, allowPermissionRequest, isStudioPage } from "../src/main/permissions";

const RATE = RECORD_SAMPLE_RATE;

function tone(ms: number, amplitude = 8000, rate = RATE): Int16Array {
  const out = new Int16Array(Math.round((ms / 1000) * rate));
  for (let index = 0; index < out.length; index += 1) out[index] = Math.round(amplitude * Math.sin((2 * Math.PI * 220 * index) / rate));
  return out;
}

function noise(ms: number, amplitude: number, rate = RATE): Int16Array {
  const out = new Int16Array(Math.round((ms / 1000) * rate));
  let seed = 7;
  for (let index = 0; index < out.length; index += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    out[index] = Math.round(((seed / 0x7fffffff) * 2 - 1) * amplitude);
  }
  return out;
}

function join(...parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

test("frame levels: a −12 dBFS sine reads about −15 dB RMS; digital silence is −120", () => {
  const levels = frameLevelsDb(join(new Int16Array(RATE / 10), tone(200, 8192)), RATE);
  assert.equal(levels[0], -120);
  assert.ok(Math.abs(levels[levels.length - 1] - -15) < 0.6, String(levels[levels.length - 1]));
});

test("silence trim keeps the speech with 300 ms of room and ignores room noise", () => {
  const take = join(noise(2000, 30), tone(3000), noise(1500, 30));
  const { start, end } = silenceTrim(take, RATE);
  const startMs = (start / RATE) * 1000;
  const endMs = (end / RATE) * 1000;
  assert.ok(Math.abs(startMs - 1700) <= 25, `start ${startMs}`);
  assert.ok(Math.abs(endMs - 5300) <= 25, `end ${endMs}`);
  // Nothing to trim at the edges of the take.
  const tight = tone(1000);
  assert.deepEqual(silenceTrim(tight, RATE), { start: 0, end: tight.length });
  // A take with no speech at all is kept whole (the warnings say why it is bad).
  const quiet = noise(1000, 20);
  assert.deepEqual(silenceTrim(quiet, RATE), { start: 0, end: quiet.length });
});

test("stats and warnings: good take, quiet take, clipping, nothing recorded, too short, box length, all-boxes length", () => {
  const good = recordingStats(tone(120_000, 8000), RATE);
  assert.equal(good.durationMs, 120_000);
  assert.deepEqual(recordingWarnings(good, { kind: "box", boxId: "v-1" }), []);

  const quiet = recordingStats(tone(120_000, 1000), RATE);
  const quietWarnings = recordingWarnings(quiet, { kind: "box", boxId: "v-1" });
  assert.deepEqual(
    quietWarnings.map((item) => item.tone),
    ["warn"],
  );
  assert.match(quietWarnings[0].en, /quiet/);

  const clipped = recordingStats(tone(120_000, 32767), RATE);
  assert.ok(clipped.clipRatio > 0.001);
  assert.ok(recordingWarnings(clipped, { kind: "box", boxId: "v-1" }).some((item) => /clips/.test(item.en)));

  const silent = recordingWarnings(recordingStats(noise(5000, 10), RATE), { kind: "box", boxId: "v-1" });
  assert.equal(silent.length, 1);
  assert.equal(silent[0].tone, "bad");

  const short = recordingWarnings(recordingStats(tone(600), RATE), { kind: "box", boxId: "v-1" });
  assert.equal(short[0].tone, "bad");

  const longBox = recordingWarnings(recordingStats(tone(30_000), RATE), { kind: "box", boxId: "v-1" });
  assert.ok(longBox.some((item) => item.tone === "warn" && /1–4 minutes/.test(item.en)));

  const allBoxes = recordingWarnings(recordingStats(tone(90_000), RATE), { kind: "source" }, 3);
  assert.ok(allBoxes.some((item) => /3 boxes/.test(item.en)));
  assert.deepEqual(recordingWarnings(recordingStats(tone(200_000), RATE), { kind: "source" }, 3), []);
});

test("float → 16-bit and the preview WAV header", () => {
  assert.deepEqual(Array.from(floatToInt16(new Float32Array([0, 1, -1, 2, -2, 0.5]))), [0, 32767, -32768, 32767, -32768, 16384]);
  const wav = int16Wav(new Int16Array([1, -1, 300]), RATE);
  const view = new DataView(wav.buffer);
  assert.equal(new TextDecoder().decode(wav.subarray(0, 4)), "RIFF");
  assert.equal(new TextDecoder().decode(wav.subarray(8, 12)), "WAVE");
  assert.equal(view.getUint16(22, true), 1, "mono");
  assert.equal(view.getUint32(24, true), RATE);
  assert.equal(view.getUint32(40, true), 6);
  assert.equal(view.getInt16(48, true), 300);
  assert.equal(wav.length, 50);
});

test("meter and teleprompter", () => {
  assert.equal(meterFraction(-120), 0);
  assert.equal(meterFraction(0), 1);
  assert.equal(meterFraction(-30), 0.5);
  const boxes = [
    { id: "v-1", titleFa: "اول", scriptFa: " متن یک " },
    { id: "v-2", titleFa: "دوم" },
  ];
  assert.equal(teleprompterText(boxes, { kind: "box", boxId: "v-1" }), "متن یک");
  assert.equal(teleprompterText(boxes, { kind: "box", boxId: "v-2" }), "");
  const all = teleprompterText(boxes, { kind: "source" });
  assert.match(all, /^1\. اول\n\nمتن یک\n\n— مکث دو ثانیه —\n\n2\. دوم\n\n\(متن ندارد\)$/);
});

test("permissions: only the microphone, only for the Studio page; never the camera or anything else", () => {
  const dev = "http://127.0.0.1:5173";
  assert.equal(isStudioPage("file:///C:/app/renderer/index.html"), true);
  assert.equal(isStudioPage("http://127.0.0.1:5173/#/project/1", dev), true);
  assert.equal(isStudioPage("http://127.0.0.1:5173/"), false, "no dev server outside development");
  assert.equal(isStudioPage("https://example.com/", dev), false);
  assert.equal(isStudioPage("not a url", dev), false);
  assert.equal(isStudioPage(undefined, dev), false);

  const page = "file:///C:/app/renderer/index.html";
  assert.equal(allowPermissionRequest("media", { mediaTypes: ["audio"], requestingUrl: page }), true);
  assert.equal(allowPermissionRequest("media", { mediaTypes: ["video"], requestingUrl: page }), false);
  assert.equal(allowPermissionRequest("media", { mediaTypes: ["audio", "video"], requestingUrl: page }), false);
  assert.equal(allowPermissionRequest("media", { mediaTypes: [], requestingUrl: page }), false);
  assert.equal(allowPermissionRequest("media", { mediaTypes: ["audio"], requestingUrl: "https://evil.example/" }), false);
  for (const other of ["geolocation", "notifications", "clipboard-read", "openExternal", "midi", "display-capture"])
    assert.equal(allowPermissionRequest(other, { mediaTypes: ["audio"], requestingUrl: page }), false, other);
  assert.equal(allowPermissionRequest("media", { mediaTypes: ["audio"], requestingUrl: "http://127.0.0.1:5173/" }, dev), true);

  assert.equal(allowPermissionCheck("media", "file://", { mediaType: "audio", requestingUrl: page }), true);
  assert.equal(allowPermissionCheck("media", "file://", { mediaType: "video", requestingUrl: page }), false);
  assert.equal(allowPermissionCheck("media", "https://evil.example", { mediaType: "audio" }), false);
  assert.equal(allowPermissionCheck("notifications", "file://", { requestingUrl: page }), false);
});
