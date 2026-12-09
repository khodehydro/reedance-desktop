import test from "node:test";
import assert from "node:assert/strict";
import { energyEnvelope, holdGapFor, LYRICS_HOLD_GAP_MS, proposeLyricsTimings, proposeStoryTimings, type AutoSyncInputLine, type WhisperWord } from "../src/shared/autoSync";
import { isolateVocals, toInt16 } from "../src/shared/vocalIsolation";

/**
 * Song lyrics auto-sync (1.0.36): a synthetic stereo song — a centred sung
 * vocal, hard-panned chords, a centred kick + snare and a bass line — goes
 * through the vocal isolation, and the pause detection on the isolated vocal
 * must put the lines where the singer starts.
 */

const SR = 16000;

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const LYRICS: AutoSyncInputLine[] = [
  { id: "l1", text: "I walk alone beneath the city lights" },
  { id: "l2", text: "Your voice is calling through the rain" },
  { id: "l3", text: "Hold on tonight, hold on to me" },
  { id: "l4", text: "We are the fire that never fades" },
  { id: "l5", text: "Hold on tonight, hold on to me" },
];

interface Truth {
  text: string;
  line: number;
  startMs: number;
  endMs: number;
}

function song(seed = 5) {
  const random = rng(seed);
  const truth: Truth[] = [];
  let cursor = 4000; // instrumental intro
  LYRICS.forEach((line, lineIndex) => {
    const words = line.text.split(/\s+/);
    words.forEach((word, index) => {
      const length = Math.max(220, Array.from(word).length * 95 + random() * 80); // sung: slower than speech
      truth.push({ text: word, line: lineIndex, startMs: Math.round(cursor), endMs: Math.round(cursor + length) });
      cursor += length + (index < words.length - 1 ? 25 : 0);
    });
    cursor += lineIndex === 2 ? 3500 : 420 + random() * 200; // a breath, one instrumental break
  });
  const durationMs = Math.round(cursor + 3000);
  const total = Math.ceil((durationMs / 1000) * SR);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const vocal = new Float32Array(total);
  for (const word of truth) {
    const from = Math.floor((word.startMs / 1000) * SR);
    const to = Math.floor((word.endMs / 1000) * SR);
    const pitch = 200 + 60 * Math.sin(word.startMs);
    for (let index = from; index < to; index += 1) {
      const t = index / SR;
      const edge = Math.min(1, (index - from) / 200, (to - index) / 200);
      const vibrato = 1 + 0.02 * Math.sin(2 * Math.PI * 5.5 * t);
      vocal[index] =
        edge * (0.3 * Math.sin(2 * Math.PI * pitch * vibrato * t) + 0.15 * Math.sin(4 * Math.PI * pitch * vibrato * t) + 0.08 * Math.sin(6 * Math.PI * pitch * vibrato * t) + (random() - 0.5) * 0.04);
    }
  }
  const beat = 500; // 120 bpm
  for (let index = 0; index < total; index += 1) {
    const t = index / SR;
    const ms = t * 1000;
    // Chords: two different hard-panned instruments, as loud as the voice.
    const chordL = 0.12 * (Math.sin(2 * Math.PI * 330 * t) + Math.sin(2 * Math.PI * 415 * t) + Math.sin(2 * Math.PI * 494 * t));
    const chordR = 0.12 * (Math.sin(2 * Math.PI * 262 * t) + Math.sin(2 * Math.PI * 392 * t) + Math.sin(2 * Math.PI * 523 * t));
    // Bass: centred, low.
    const bass = 0.3 * Math.sin(2 * Math.PI * 55 * t);
    // Kick on every beat, snare on 2 and 4: centred.
    const inBeat = ms % beat;
    const kick = 0.5 * Math.exp(-inBeat / 40) * Math.sin(2 * Math.PI * 60 * (inBeat / 1000));
    const inBar = ms % (beat * 2);
    const snare = inBar >= beat ? 0.25 * Math.exp(-(inBar - beat) / 30) * (random() - 0.5) * 2 : 0;
    left[index] = vocal[index] + chordL + bass + kick + snare;
    right[index] = vocal[index] + chordR + bass + kick + snare;
  }
  return { truth, left, right, durationMs };
}

function recognise(truth: readonly Truth[], seed = 9): WhisperWord[] {
  const random = rng(seed);
  return truth.map((word) => {
    const startMs = Math.max(0, Math.round(word.startMs + (random() - 0.5) * 360));
    return { text: word.text, startMs, endMs: Math.max(startMs + 30, Math.round(word.endMs + (random() - 0.5) * 360)), p: 0.8 };
  });
}

test("lyrics mode: lines start at the singer's onset on the isolated vocal", async () => {
  const { truth, left, right, durationMs } = song();
  const { vocals } = await isolateVocals(left, right, SR);
  const pcm = toInt16(vocals);
  const proposal = proposeLyricsTimings({ lines: LYRICS, words: recognise(truth), language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  assert.equal(proposal.lines.length, LYRICS.length);
  proposal.lines.forEach((line, index) => {
    const onset = truth.find((word) => word.line === index)!.startMs;
    assert.ok(Math.abs(line.startMs + 80 - onset) <= 150, `line ${index + 1}: ${line.startMs} vs onset ${onset}`);
    assert.ok(!line.reasons.includes("no-pause"), "a missing pause is not a review reason for sung lines");
  });
  // The 3.5 s instrumental break after line 3 releases the highlight; the breaths do not.
  assert.ok(proposal.lines[2].endMs < proposal.lines[3].startMs - 1500, "break: line 3 ends with the voice");
  assert.equal(proposal.lines[0].endMs, proposal.lines[1].startMs, "breath: held to the next line");
  assert.ok(proposal.matchedRatio > 0.95);
});

test("isolation makes the line onsets findable that the full mix hides", async () => {
  const { truth, left, right, durationMs } = song(8);
  const words = recognise(truth, 4);
  const mix = new Int16Array(left.length);
  for (let index = 0; index < mix.length; index += 1) mix[index] = Math.round(Math.max(-1, Math.min(1, (left[index] + right[index]) / 2)) * 32767);
  const isolated = toInt16((await isolateVocals(left, right, SR)).vocals);
  const error = (pcm: Int16Array): number => {
    const proposal = proposeLyricsTimings({ lines: LYRICS, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
    return proposal.lines.reduce((sum, line, index) => sum + Math.abs(line.startMs + 80 - truth.find((word) => word.line === index)!.startMs), 0) / LYRICS.length;
  };
  const onMix = error(mix);
  const onVocal = error(isolated);
  assert.ok(onVocal < 150, `isolated: mean start error ${onVocal.toFixed(0)} ms`);
  console.log(`mean start error: mix ${onMix.toFixed(0)} ms, isolated vocal ${onVocal.toFixed(0)} ms`);
  assert.ok(onVocal <= onMix, `isolated (${onVocal.toFixed(0)} ms) is not worse than the mix (${onMix.toFixed(0)} ms)`);
});

test("hold gaps per mode", () => {
  assert.equal(holdGapFor("dialogue"), 0);
  assert.equal(holdGapFor("lyrics"), LYRICS_HOLD_GAP_MS);
  assert.ok(holdGapFor("lyrics") > holdGapFor("story"));
  // Story mode would flag a sung line without a pause; lyrics mode does not.
  const lines: AutoSyncInputLine[] = [
    { id: "a", text: "one two three" },
    { id: "b", text: "four five six" },
  ];
  const words: WhisperWord[] = ["one", "two", "three", "four", "five", "six"].map((text, index) => ({ text, startMs: 500 + index * 400, endMs: 850 + index * 400, p: 0.9 }));
  // Quiet intro, then music everywhere: no pause between the two lines.
  const flat = new Float32Array(400).map((_, frame) => (frame < 45 ? -60 : -10));
  assert.ok(proposeStoryTimings({ lines, words, language: "en", durationMs: 4000, envelope: flat }).lines[1].reasons.includes("no-pause"));
  assert.ok(!proposeLyricsTimings({ lines, words, language: "en", durationMs: 4000, envelope: flat }).lines[1].reasons.includes("no-pause"));
});
