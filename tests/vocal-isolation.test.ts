import assert from "node:assert/strict";
import test from "node:test";
import { bandWeight, centreWeight, fft, fftPlan, isolateVocals, toInt16, wavFromPcm } from "../src/shared/vocalIsolation";

const RATE = 16000;

function tone(hz: number, seconds: number, amplitude = 0.3): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let index = 0; index < out.length; index += 1) out[index] = amplitude * Math.sin((2 * Math.PI * hz * index) / RATE);
  return out;
}

/** Amplitude of `hz` in `signal` (single-bin DFT over the middle second). */
function level(signal: Float32Array, hz: number): number {
  const from = Math.floor(signal.length / 2 - RATE / 2);
  let re = 0;
  let im = 0;
  for (let index = 0; index < RATE; index += 1) {
    const angle = (2 * Math.PI * hz * index) / RATE;
    re += signal[from + index] * Math.cos(angle);
    im -= signal[from + index] * Math.sin(angle);
  }
  return (2 * Math.hypot(re, im)) / RATE;
}

test("FFT round trip is exact", () => {
  const plan = fftPlan(64);
  const re = new Float64Array(64).map((_, index) => Math.sin(index) + index / 10);
  const im = new Float64Array(64);
  const original = Array.from(re);
  fft(re, im, plan);
  fft(re, im, plan, true);
  re.forEach((value, index) => assert.ok(Math.abs(value / 64 - original[index]) < 1e-9));
});

test("with every step off the signal comes back unchanged (only normalised)", async () => {
  const input = tone(330, 2);
  const { vocals } = await isolateVocals(input, input, RATE, { centre: 0, percussion: 0, band: false });
  const scale = 0.9 / 0.3;
  for (let index = 2000; index < input.length - 2000; index += 97) assert.ok(Math.abs(vocals[index] - input[index] * scale) < 1e-3, `sample ${index}`);
});

test("a centred voice survives, a hard-panned instrument and the bass are pushed down", async () => {
  const voice = tone(440, 3, 0.25);
  const guitar = tone(1250, 3, 0.25); // left channel only
  const bass = tone(55, 3, 0.4); // centred, but below the vocal band
  const left = new Float32Array(voice.length);
  const right = new Float32Array(voice.length);
  for (let index = 0; index < voice.length; index += 1) {
    left[index] = voice[index] + guitar[index] + bass[index];
    right[index] = voice[index] + bass[index];
  }
  const { vocals, centreShare } = await isolateVocals(left, right, RATE);
  const voiceLevel = level(vocals, 440);
  assert.ok(voiceLevel > 0.5, `voice kept (${voiceLevel})`);
  assert.ok(level(vocals, 1250) < voiceLevel * 0.15, `side guitar suppressed (${level(vocals, 1250)} vs ${voiceLevel})`);
  assert.ok(level(vocals, 55) < voiceLevel * 0.05, "bass removed");
  assert.ok(centreShare > 0 && centreShare < 1);
});

test("weights: centre 1 for identical channels, floor for one-sided or inverted", () => {
  assert.equal(Math.round(centreWeight(1, 0.5, 1, 0.5) * 100), 100);
  assert.ok(centreWeight(1, 0, 0, 0) < 0.1);
  assert.ok(centreWeight(1, 0, -1, 0) < 0.1);
  assert.equal(bandWeight(50, 8000), 0);
  assert.equal(bandWeight(1000, 8000), 1);
  assert.ok(bandWeight(7900, 8000) < 0.6 && bandWeight(7900, 8000) > 0.4);
});

test("a four-minute song is isolated in a few seconds", async () => {
  const seconds = 240;
  const left = new Float32Array(seconds * RATE);
  const right = new Float32Array(seconds * RATE);
  for (let index = 0; index < left.length; index += 1) {
    const value = 0.2 * Math.sin(index * 0.17) + 0.05 * Math.sin(index * 0.031);
    left[index] = value + 0.1 * Math.sin(index * 0.6);
    right[index] = value;
  }
  const started = Date.now();
  let yields = 0;
  const { vocals } = await isolateVocals(left, right, RATE, { yieldEvery: async () => void (yields += 1) });
  const elapsed = Date.now() - started;
  assert.equal(vocals.length, left.length);
  assert.ok(yields > 10, "yields to the UI");
  assert.ok(elapsed < 30000, `took ${elapsed} ms`);
  console.log(`4-minute isolation: ${elapsed} ms`);
});

test("WAV preview header", () => {
  const wav = wavFromPcm(toInt16(new Float32Array([0, 0.5, -1])), RATE);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), "RIFF");
  assert.equal(wav.length, 44 + 6);
  assert.equal(new DataView(wav.buffer).getUint32(24, true), RATE);
});
