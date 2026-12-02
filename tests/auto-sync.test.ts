import test from "node:test";
import assert from "node:assert/strict";
import {
  alignTokens,
  enforceOrder,
  energyEnvelope,
  hypothesisTokens,
  normalizeWord,
  PRE_ROLL_MS,
  proposeDialogueTimings,
  proposeStoryTimings,
  referenceTokens,
  TAIL_MS,
  whisperLanguage,
  whisperWords,
  type AutoSyncInputLine,
  type WhisperWord,
} from "../src/shared/autoSync";
import { whisperArgs, wavBytes, parseWhisperJsonText } from "../src/main/whisper";

const SR = 16000;

/** Deterministic PRNG so the synthetic narration is the same on every run. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

interface TruthWord {
  text: string;
  line: number;
  startMs: number;
  endMs: number;
}

/**
 * A fake narration: every word is a voiced burst (harmonics + noise) whose
 * length follows its letters, short gaps between words, a real pause between
 * lines, a low noise floor everywhere.
 */
function narrate(
  lines: readonly AutoSyncInputLine[],
  options: {
    pauseMs?: number;
    leadMs?: number;
    seed?: number;
    /** Per-line voice (dialogue tests): fundamental frequency and loudness. */
    voice?: (lineIndex: number) => { pitch: number; gain: number };
    /** Per-line pause after the line, overriding pauseMs + jitter. */
    pauseAfter?: (lineIndex: number) => number;
  } = {},
) {
  const random = rng(options.seed ?? 7);
  const truth: TruthWord[] = [];
  let cursor = options.leadMs ?? 600;
  lines.forEach((line, lineIndex) => {
    const words = line.text.split(/\s+/).filter(Boolean);
    words.forEach((word, index) => {
      const length = Math.max(160, Array.from(word).length * 65 + random() * 60);
      truth.push({ text: word, line: lineIndex, startMs: Math.round(cursor), endMs: Math.round(cursor + length) });
      cursor += length + (index < words.length - 1 ? 30 + random() * 40 : 0);
    });
    cursor += options.pauseAfter ? options.pauseAfter(lineIndex) : (options.pauseMs ?? 550) + random() * 250;
  });
  const durationMs = Math.round(cursor + 700);
  const pcm = new Int16Array(Math.ceil((durationMs / 1000) * SR));
  for (let index = 0; index < pcm.length; index += 1) pcm[index] = Math.round((random() - 0.5) * 60); // noise floor ≈ −60 dBFS
  for (const word of truth) {
    const from = Math.floor((word.startMs / 1000) * SR);
    const to = Math.floor((word.endMs / 1000) * SR);
    for (let index = from; index < to && index < pcm.length; index += 1) {
      const t = index / SR;
      const edge = Math.min(1, (index - from) / 160, (to - index) / 160);
      const { pitch, gain } = options.voice?.(word.line) ?? { pitch: 140, gain: 1 };
      const voice = Math.sin(2 * Math.PI * pitch * t) * 0.5 + Math.sin(2 * Math.PI * pitch * 2 * t) * 0.25 + (random() - 0.5) * 0.2;
      pcm[index] = Math.round(voice * 9000 * gain * edge);
    }
  }
  return { truth, pcm, durationMs };
}

/** Whisper-like recognition: jittered times, optional edits. */
function recognise(truth: readonly TruthWord[], edit: (words: WhisperWord[]) => WhisperWord[] = (words) => words, seed = 3): WhisperWord[] {
  const random = rng(seed);
  const words = truth.map((word) => {
    const jitterStart = (random() - 0.5) * 300;
    const jitterEnd = (random() - 0.5) * 300;
    const startMs = Math.max(0, Math.round(word.startMs + jitterStart));
    return { text: word.text, startMs, endMs: Math.max(startMs + 20, Math.round(word.endMs + jitterEnd)), p: 0.9 };
  });
  return edit(words);
}

const STORY: AutoSyncInputLine[] = [
  { id: "s1", text: "Mia found an old guitar in her grandmother's attic." },
  { id: "s2", text: "The strings were rusty, but one note still rang true." },
  { id: "s3", text: "She played it every night after school." },
  { id: "s4", text: "Soon the whole street stopped to listen." },
  { id: "s5", text: "One evening, a stranger left a letter at her door." },
  { id: "s6", text: "It said: keep playing, the city needs your song." },
];

function lineStartsTruth(truth: readonly TruthWord[], count: number): number[] {
  return Array.from({ length: count }, (_, line) => truth.find((word) => word.line === line)!.startMs);
}

function assertGateValid(lines: { startMs: number; endMs: number }[], durationMs: number): void {
  lines.forEach((line, index) => {
    assert.ok(Number.isInteger(line.startMs) && Number.isInteger(line.endMs), "integer ms");
    assert.ok(line.startMs >= 0 && line.startMs < durationMs, `start inside audio (${line.startMs})`);
    assert.ok(line.endMs > line.startMs, `end after start on line ${index}`);
    assert.ok(line.endMs <= durationMs, "end inside audio");
    const next = lines[index + 1];
    if (next) {
      assert.ok(next.startMs > line.startMs, "starts strictly rising");
      assert.ok(line.endMs <= next.startMs, "end not past the next start");
    }
  });
}

test("clean narration: every line starts within 100 ms of the voice onset", () => {
  const { truth, pcm, durationMs } = narrate(STORY);
  const words = recognise(truth);
  const proposal = proposeStoryTimings({ lines: STORY, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  const starts = lineStartsTruth(truth, STORY.length);
  assert.equal(proposal.lines.length, STORY.length);
  proposal.lines.forEach((line, index) => {
    // The cut sits PRE_ROLL_MS (80 ms) before the onset.
    assert.ok(Math.abs(line.startMs + 80 - starts[index]) <= 100, `line ${index + 1}: ${line.startMs} vs onset ${starts[index]}`);
    assert.equal(line.flagged, false, `line ${index + 1} should not be flagged (${line.reasons.join(",")})`);
  });
  assertGateValid(proposal.lines, durationMs);
  assert.equal(proposal.flaggedCount, 0);
  assert.ok(proposal.matchedRatio > 0.95);
});

test("misheard, merged, split and hallucinated words still align", () => {
  const { truth, pcm, durationMs } = narrate(STORY, { seed: 11 });
  const words = recognise(truth, (list) => {
    const out = [...list];
    out[1] = { ...out[1], text: "fount" }; // misheard
    // "grandmother's" heard as "grand mothers"
    const gIndex = out.findIndex((word) => word.text.startsWith("grandmother"));
    const g = out[gIndex];
    const mid = Math.round((g.startMs + g.endMs) / 2);
    out.splice(gIndex, 1, { ...g, text: "grand", endMs: mid }, { ...g, text: "mothers", startMs: mid });
    // "every night" heard as "everynight"
    const eIndex = out.findIndex((word) => word.text === "every");
    out.splice(eIndex, 2, { ...out[eIndex], text: "everynight", endMs: out[eIndex + 1].endMs });
    out.push({ text: "Thank", startMs: durationMs - 500, endMs: durationMs - 300, p: 0.2 }); // hallucination in the tail silence
    out.push({ text: "you.", startMs: durationMs - 300, endMs: durationMs - 100, p: 0.2 });
    return out;
  });
  const proposal = proposeStoryTimings({ lines: STORY, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  const starts = lineStartsTruth(truth, STORY.length);
  proposal.lines.forEach((line, index) => {
    assert.ok(Math.abs(line.startMs + 80 - starts[index]) <= 120, `line ${index + 1}: ${line.startMs} vs ${starts[index]}`);
  });
  assertGateValid(proposal.lines, durationMs);
});

test("a line whisper skipped entirely is interpolated, snapped to the pause and flagged", () => {
  const { truth, pcm, durationMs } = narrate(STORY, { seed: 5 });
  const words = recognise(truth, (list) => list.filter((_, index) => truth[index].line !== 3));
  const proposal = proposeStoryTimings({ lines: STORY, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  const line4 = proposal.lines[3];
  assert.equal(line4.flagged, true);
  assert.ok(line4.reasons.includes("unmatched"));
  const starts = lineStartsTruth(truth, STORY.length);
  // Even the guessed line lands in the right pause thanks to the waveform.
  assert.ok(Math.abs(line4.startMs + 80 - starts[3]) <= 150, `guessed line: ${line4.startMs} vs ${starts[3]}`);
  assert.ok(Math.abs(proposal.lines[4].startMs + 80 - starts[4]) <= 100);
  assertGateValid(proposal.lines, durationMs);
});

test("a breath in the pause does not pull the next line's start early", () => {
  const { truth, pcm, durationMs } = narrate(STORY, { seed: 13, pauseMs: 800 });
  const starts = lineStartsTruth(truth, STORY.length);
  const random = rng(99);
  for (const line of [2, 4]) {
    const from = Math.floor(((starts[line] - 550) / 1000) * SR);
    const to = Math.floor(((starts[line] - 200) / 1000) * SR);
    for (let index = from; index < to; index += 1) pcm[index] = Math.round((random() - 0.5) * 1000); // ≈ −41 dBFS breath
  }
  const proposal = proposeStoryTimings({ lines: STORY, words: recognise(truth), language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  for (const line of [2, 4]) {
    assert.ok(Math.abs(proposal.lines[line].startMs + 80 - starts[line]) <= 100, `line ${line + 1}: ${proposal.lines[line].startMs} vs ${starts[line]}`);
  }
  assertGateValid(proposal.lines, durationMs);
});

test("without a waveform the word times alone still give a valid, ordered sync", () => {
  const { truth, durationMs } = narrate(STORY, { seed: 9 });
  const proposal = proposeStoryTimings({ lines: STORY, words: recognise(truth), language: "en", durationMs });
  const starts = lineStartsTruth(truth, STORY.length);
  proposal.lines.forEach((line, index) => assert.ok(Math.abs(line.startMs - starts[index]) <= 250));
  assertGateValid(proposal.lines, durationMs);
});

test("short pauses keep the highlight on until the next line; long pauses release it", () => {
  const { truth, pcm, durationMs } = narrate(STORY.slice(0, 3), { pauseMs: 2200, seed: 2 });
  const proposal = proposeStoryTimings({ lines: STORY.slice(0, 3), words: recognise(truth), language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  assert.ok(proposal.lines[0].endMs < proposal.lines[1].startMs - 1000, "long pause: the line ends in the pause");
  const tight = narrate(STORY.slice(0, 3), { pauseMs: 450, seed: 2 });
  const tightProposal = proposeStoryTimings({ lines: STORY.slice(0, 3), words: recognise(tight.truth), language: "en", durationMs: tight.durationMs, envelope: energyEnvelope(tight.pcm, SR) });
  assert.equal(tightProposal.lines[0].endMs, tightProposal.lines[1].startMs);
});

/* ---------------------------------------------------------------------- */
/* ReeTalk dialogue mode (1.0.18)                                          */
/* ---------------------------------------------------------------------- */

const DIALOGUE: AutoSyncInputLine[] = [
  { id: "t01", text: "Excuse me, is this seat free?" },
  { id: "t02", text: "Yes." },
  { id: "t03", text: "Thanks! Are you waiting for the eight o'clock train?" },
  { id: "t04", text: "Okay, no, the nine fifteen to Leeds." },
  { id: "t05", text: "Oh, I think that one is cancelled today." },
  { id: "t06", text: "Really?" },
  { id: "t07", text: "Check the board over there, next to the café." },
  { id: "t08", text: "Thank you so much." },
];
/** Speaker A: low and loud. Speaker B: higher and 8 dB quieter. Pauses from a quick reply to a long think. */
const DIALOGUE_VOICES = (line: number) => (line % 2 === 0 ? { pitch: 125, gain: 1 } : { pitch: 220, gain: 0.4 });
const DIALOGUE_PAUSES = [260, 900, 320, 1400, 240, 700, 500, 0];

test("dialogue: every turn starts at its speaker's onset and ends where the speaker stops", () => {
  const { truth, pcm, durationMs } = narrate(DIALOGUE, { voice: DIALOGUE_VOICES, pauseAfter: (line) => DIALOGUE_PAUSES[line], seed: 11 });
  const proposal = proposeDialogueTimings({ lines: DIALOGUE, words: recognise(truth, undefined, 5), language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  assert.equal(proposal.lines.length, DIALOGUE.length);
  assertGateValid(proposal.lines, durationMs);
  proposal.lines.forEach((line, index) => {
    const words = truth.filter((word) => word.line === index);
    const onset = words[0].startMs;
    const offset = words[words.length - 1].endMs;
    assert.ok(Math.abs(line.startMs + 80 - onset) <= 60, `turn ${index + 1} start ${line.startMs} vs onset ${onset}`);
    // Ends on the speaker's last voiced frame + tail — never stretched to the reply.
    const expectedEnd = Math.min(offset + TAIL_MS, proposal.lines[index + 1]?.startMs ?? durationMs);
    assert.ok(Math.abs(line.endMs - expectedEnd) <= 60, `turn ${index + 1} end ${line.endMs} vs ${expectedEnd} (offset ${offset})`);
    assert.equal(line.flagged, false, `turn ${index + 1} flagged: ${line.reasons.join(",")}`);
  });
  // A gap of 900 ms after "Yes." stays silent instead of being held by the turn.
  assert.ok(proposal.lines[2].startMs - proposal.lines[1].endMs > 400, "the pause after a short turn is not bridged");
});

/*
 * Reproduces the real-engine e2e (two SAPI voices, large-v3-turbo): "Okay." is
 * a whole turn of ~0.4 s followed by a pause, and whisper put the word ~265 ms
 * after its true onset. Whisper also starts every turn's first word where the
 * previous word ended (the pause is swallowed), so word starts are early and
 * only the late one-word turn exercises the breath/blip skipping.
 */
const CAFE: AutoSyncInputLine[] = [
  { id: "c1", text: "It is noisy, but I love it." },
  { id: "c2", text: "Okay." },
  { id: "c3", text: "Here we are. Two coffees and two cakes?" },
  { id: "c4", text: "Yes, please. This one is on me." },
];
const CAFE_PAUSES = [1400, 1100, 1600, 0];

function whisperLike(truth: readonly TruthWord[], lateMs: Record<number, number> = {}): WhisperWord[] {
  return truth.map((word, index) => {
    const turnStart = index > 0 && truth[index - 1].line !== word.line;
    const late = turnStart ? lateMs[word.line] : undefined;
    if (late !== undefined) return { text: word.text, startMs: word.startMs + late, endMs: word.startMs + late + 1, p: 0.9 };
    return { text: word.text, startMs: turnStart ? truth[index - 1].endMs : word.startMs, endMs: word.endMs, p: 0.9 };
  });
}

test("dialogue: a short one-word turn heard late by whisper is not skipped as a breath", () => {
  const { truth, pcm, durationMs } = narrate(CAFE, { voice: (line) => DIALOGUE_VOICES(line), pauseAfter: (line) => CAFE_PAUSES[line], seed: 21 });
  const okay = truth.find((word) => word.line === 1)!;
  assert.ok(okay.endMs - okay.startMs <= 450, "the one-word turn is shorter than the blip limit");
  const words = whisperLike(truth, { 1: 265 });
  for (const run of [proposeDialogueTimings, proposeStoryTimings]) {
    const proposal = run({ lines: CAFE, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
    proposal.lines.forEach((line, index) => {
      const onset = truth.find((word) => word.line === index)!.startMs;
      assert.ok(Math.abs(line.startMs + PRE_ROLL_MS - onset) <= 60, `${run.name} turn ${index + 1}: ${line.startMs} vs onset ${onset}`);
      assert.ok(!line.reasons.includes("off-voice"), `${run.name} turn ${index + 1} is not flagged off-voice`);
    });
    assertGateValid(proposal.lines, durationMs);
  }
});

test("dialogue: a cut that misses the words whisper heard is flagged off-voice", () => {
  const { truth, pcm, durationMs } = narrate(CAFE, { voice: (line) => DIALOGUE_VOICES(line), pauseAfter: (line) => CAFE_PAUSES[line], seed: 21 });
  const words = whisperLike(truth);
  // The waveform has no voice where whisper heard "Okay." (e.g. a very quiet
  // reply under the room noise): the cut snaps to the next speaker's voice.
  const okay = truth.find((word) => word.line === 1)!;
  for (let index = Math.floor((okay.startMs / 1000) * SR); index < Math.ceil((okay.endMs / 1000) * SR); index += 1) pcm[index] = 0;
  const proposal = proposeDialogueTimings({ lines: CAFE, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  const turn = proposal.lines[1];
  assert.ok(turn.startMs + PRE_ROLL_MS > okay.endMs + 100, "the cut snapped past the heard word (the failure being guarded)");
  assert.ok(turn.reasons.includes("off-voice"), `reasons: ${turn.reasons.join(",")}`);
  assert.ok(turn.flagged, "an off-voice turn is always shown yellow");
  for (const index of [0, 2, 3]) assert.ok(!proposal.lines[index].reasons.includes("off-voice"), `turn ${index + 1} is fine`);
  assertGateValid(proposal.lines, durationMs);
});

test("dialogue: a merged word (\"Any time\" heard as \"Anytime\") swallowing the pause is not a false off-voice", () => {
  const lines: AutoSyncInputLine[] = [...CAFE, { id: "c5", text: "Any time. Enjoy your trip." }];
  const { truth, pcm, durationMs } = narrate(lines, { voice: (line) => DIALOGUE_VOICES(line), pauseAfter: (line) => [1400, 1100, 1600, 1300, 0][line], seed: 21 });
  const words = whisperLike(truth);
  // Whisper (large-v3, real e2e): "Anytime.@95360-96880" — one word, its start
  // at the previous word's end, its end only ~230 ms after the true onset.
  const any = truth.findIndex((word) => word.line === 4);
  const onset = truth[any].startMs;
  words.splice(any, 2, { text: "Anytime.", startMs: truth[any - 1].endMs, endMs: onset + 230, p: 0.9 });
  const proposal = proposeDialogueTimings({ lines, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  const turn = proposal.lines[4];
  assert.ok(Math.abs(turn.startMs + PRE_ROLL_MS - onset) <= 60, `${turn.startMs} vs onset ${onset}`);
  assert.ok(!turn.reasons.includes("off-voice"), `reasons: ${turn.reasons.join(",")}`);
  proposal.lines.forEach((line, index) => assert.ok(!line.reasons.includes("off-voice"), `turn ${index + 1}`));
});

test("dialogue: a one-word turn whisper dropped is placed in its gap and flagged", () => {
  const { truth, pcm, durationMs } = narrate(DIALOGUE, { voice: DIALOGUE_VOICES, pauseAfter: (line) => DIALOGUE_PAUSES[line], seed: 11 });
  // Whisper often swallows short interjections between two longer turns.
  const words = recognise(truth, (list) => list.filter((word) => word.text !== "Yes." && word.text !== "Really?"), 5);
  const proposal = proposeDialogueTimings({ lines: DIALOGUE, words, language: "en", durationMs, envelope: energyEnvelope(pcm, SR) });
  assertGateValid(proposal.lines, durationMs);
  for (const index of [1, 5]) {
    const line = proposal.lines[index];
    const word = truth.find((candidate) => candidate.line === index)!;
    assert.ok(line.flagged && line.reasons.includes("unmatched"), `turn ${index + 1} is flagged as unmatched`);
    assert.ok(line.startMs <= word.startMs && line.endMs >= word.startMs, `turn ${index + 1} still covers its voice (${line.startMs}–${line.endMs} vs ${word.startMs})`);
  }
  // The neighbours keep their exact boundaries.
  for (const index of [0, 2, 4, 6]) assert.equal(proposal.lines[index].flagged, false, `turn ${index + 1}`);
});

test("story mode still bridges the same short pauses that dialogue mode keeps", () => {
  const { truth, pcm, durationMs } = narrate(DIALOGUE, { voice: DIALOGUE_VOICES, pauseAfter: (line) => DIALOGUE_PAUSES[line], seed: 11 });
  const input = { lines: DIALOGUE, words: recognise(truth, undefined, 5), language: "en", durationMs, envelope: energyEnvelope(pcm, SR) };
  const story = proposeStoryTimings(input);
  const dialogue = proposeDialogueTimings(input);
  assert.equal(story.lines[1].endMs, story.lines[2].startMs, "story: held through the 900 ms pause");
  assert.ok(dialogue.lines[1].endMs < dialogue.lines[2].startMs, "dialogue: released at the speaker's offset");
  story.lines.forEach((line, index) => assert.equal(line.startMs, dialogue.lines[index].startMs, "starts are identical in both modes"));
});

test("Turkish, German, Russian and French normalisation", () => {
  assert.equal(normalizeWord("İstanbul'da", "tr"), "istanbulda");
  assert.equal(normalizeWord("IŞIK", "tr"), "ısık");
  assert.equal(normalizeWord("Işık", "tr"), normalizeWord("ışık", "tr"));
  assert.equal(normalizeWord("Straße", "de"), "strasse");
  assert.equal(normalizeWord("Ёлка", "ru"), "елка");
  assert.equal(normalizeWord("l'amour,", "fr"), "lamour");
  assert.equal(normalizeWord("¿Dónde?", "es"), "donde");
  assert.equal(normalizeWord("학교에", "ko"), "학교에");
});

test("Turkish story aligns with dotted/dotless i differences in the recognition", () => {
  const lines: AutoSyncInputLine[] = [
    { id: "t1", text: "İstanbul'da yağmur yağıyordu." },
    { id: "t2", text: "Işıklar suyun üstünde dans ediyordu." },
    { id: "t3", text: "Elif pencereden sokağı izledi." },
  ];
  const { truth, pcm, durationMs } = narrate(lines, { seed: 4 });
  const words = recognise(truth, (list) => list.map((word) => ({ ...word, text: word.text.toLocaleLowerCase("tr") })));
  const proposal = proposeStoryTimings({ lines, words, language: "tr", durationMs, envelope: energyEnvelope(pcm, SR) });
  assert.ok(proposal.matchedRatio === 1, `matched ${proposal.matchedRatio}`);
  const starts = lineStartsTruth(truth, lines.length);
  proposal.lines.forEach((line, index) => assert.ok(Math.abs(line.startMs + 80 - starts[index]) <= 100));
});

test("Korean aligns per syllable, independent of word spacing", () => {
  const lines: AutoSyncInputLine[] = [
    { id: "k1", text: "나는 매일 아침 학교에 간다." },
    { id: "k2", text: "오늘은 비가 많이 왔다." },
    { id: "k3", text: "친구가 우산을 빌려 주었다." },
  ];
  const { truth, pcm, durationMs } = narrate(lines, { seed: 8 });
  // Whisper spaces Korean differently: merge every pair of words.
  const words = recognise(truth, (list) => {
    const out: WhisperWord[] = [];
    for (let index = 0; index < list.length; index += 2) {
      const a = list[index];
      const b = list[index + 1];
      out.push(b && truth[index].line === truth[index + 1].line ? { text: a.text + b.text, startMs: a.startMs, endMs: b.endMs, p: 0.9 } : a);
      if (b && truth[index].line !== truth[index + 1].line) out.push(b);
    }
    return out;
  });
  const proposal = proposeStoryTimings({ lines, words, language: "ko", durationMs, envelope: energyEnvelope(pcm, SR) });
  const starts = lineStartsTruth(truth, lines.length);
  proposal.lines.forEach((line, index) => assert.ok(Math.abs(line.startMs + 80 - starts[index]) <= 100, `ko line ${index + 1}`));
  assert.ok(proposal.matchedRatio > 0.95);
  assertGateValid(proposal.lines, durationMs);
});

test("Spanish punctuation and accents do not break matching", () => {
  const ref = referenceTokens([{ id: "e1", text: "¿Dónde está la canción, mamá?" }], "es");
  const hyp = hypothesisTokens([{ text: "Donde", startMs: 0, endMs: 300, p: 1 }, { text: "esta", startMs: 300, endMs: 500, p: 1 }, { text: "la", startMs: 500, endMs: 600, p: 1 }, { text: "cancion", startMs: 600, endMs: 1000, p: 1 }, { text: "mama", startMs: 1000, endMs: 1300, p: 1 }], "es");
  const matches = alignTokens(ref, hyp);
  assert.ok(matches.every((match) => match && match.kind === "exact"));
});

test("whisper.cpp -ojf output: tokens to words, DTW times, specials dropped", () => {
  const json = {
    transcription: [
      {
        offsets: { from: 0, to: 2500 },
        text: " Hello, world.",
        tokens: [
          { text: "[_BEG_]", offsets: { from: 0, to: 0 }, id: 50364, p: 0.9, t_dtw_start: -1, t_dtw: -1 },
          { text: " Hel", offsets: { from: 0, to: 300 }, id: 1, p: 0.8, t_dtw_start: 52, t_dtw: 70 },
          { text: "lo", offsets: { from: 300, to: 500 }, id: 2, p: 0.9, t_dtw_start: 70, t_dtw: 95 },
          { text: ",", offsets: { from: 500, to: 900 }, id: 3, p: 0.9, t_dtw_start: 95, t_dtw: 160 },
          { text: " world", offsets: { from: 900, to: 1500 }, id: 4, p: 0.7, t_dtw_start: 110, t_dtw: 150 },
          { text: ".", offsets: { from: 1500, to: 2000 }, id: 5, p: 0.9, t_dtw_start: 150, t_dtw: 210 },
          { text: "[_TT_125]", offsets: { from: 2500, to: 2500 }, id: 50489, p: 0.5, t_dtw_start: -1, t_dtw: -1 },
        ],
      },
      {
        offsets: { from: 2500, to: 4000 },
        text: " Again",
        tokens: [{ text: " Again", offsets: { from: 2600, to: 3100 }, id: 6, p: 0.95, t_dtw_start: 262, t_dtw: 300 }],
      },
    ],
  };
  const words = whisperWords(json);
  assert.deepEqual(
    words.map((word) => [word.text, word.startMs, word.endMs]),
    [
      ["Hello,", 520, 950], // punctuation joins the text, not the timing
      ["world.", 1100, 1500],
      ["Again", 2620, 3000],
    ],
  );
  // Without DTW the token offsets are used.
  const plain = whisperWords({ transcription: [{ offsets: { from: 0, to: 900 }, tokens: [{ text: " Hi", offsets: { from: 100, to: 400 }, p: 0.9, t_dtw: -1 }] }] });
  assert.deepEqual(plain.map((word) => [word.startMs, word.endMs]), [[100, 400]]);
  assert.deepEqual(whisperWords(null), []);
  // whisper.cpp does not escape control characters.
  assert.deepEqual(parseWhisperJsonText('{"transcription":[{"text":"a\u0001b"}]}'), { transcription: [{ text: "a b" }] });
});

test("enforceOrder repairs crossing, duplicate and out-of-range times", () => {
  const fixed = enforceOrder(
    [
      { startMs: 500, endMs: 3000 },
      { startMs: 400, endMs: 900 },
      { startMs: 400, endMs: 300 },
      { startMs: 9_000, endMs: 12_000 },
    ],
    10_000,
  );
  assertGateValid(fixed, 10_000);
  assert.equal(fixed[0].startMs, 500);
  assert.ok(fixed[3].endMs <= 10_000);
  const crowded = enforceOrder(Array.from({ length: 50 }, () => ({ startMs: 0, endMs: 0 })), 1000);
  assertGateValid(crowded, 1000);
});

test("helpers: language codes, WAV header, whisper arguments", () => {
  assert.equal(whisperLanguage("tr"), "tr");
  assert.equal(whisperLanguage("en-US"), "en");
  assert.equal(whisperLanguage(""), "auto");
  const wav = wavBytes(new Int16Array([0, 1000, -1000]), 16000);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.length, 44 + 6);
  const args = whisperArgs({ model: "models/ggml-large-v3.bin", wav: "work/a.wav", out: "work/a", language: "tr", dtw: "large.v3", threads: 4 });
  for (const flag of ["-ojf", "-nfa", "-pp"]) assert.ok(args.includes(flag));
  assert.equal(args[args.indexOf("-dtw") + 1], "large.v3");
  assert.equal(args[args.indexOf("-l") + 1], "tr");
  // Only relative ASCII paths reach whisper-cli (Windows ANSI argv).
  assert.ok(!args.some((arg) => /[^\x20-\x7e]/.test(arg)));
});
