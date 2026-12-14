/**
 * ReeView automatic sync (1.0.58): subtitle files, the piecewise time map,
 * speech activity, the alignment on synthetic films (a frame-rate drift, a
 * cut, only the card sentences, hand-placed anchors) and — with an ffmpeg
 * binary (REEDANCE_FFMPEG or vendor/ffmpeg) — a real 5.1 film whose subtitle
 * slips 4.3 % (23.976 → 25 fps): listened to, cached and put right.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import {
  applyTimeMap,
  cleanTimeMap,
  isPiecewise,
  KNOWN_RATES,
  originalTimesOf,
  remapDraft,
  shiftCard,
  timeMapDrift,
  TIME_MAP_MAX_POINTS,
  warpFromAnchors,
  type ReeviewDraft,
  type TimeMap,
} from "../src/shared/reeview";
import {
  alignSubtitles,
  decodeSubtitleBytes,
  draftCues,
  parseCueTime,
  parseSubtitleText,
  quantizeDb,
  speechActivity,
  SPEECH_FRAME_MS,
  subtitleMatch,
} from "../src/shared/reeviewSync";
import { ffmpegBinary, readAudioLoudness } from "../src/main/ffmpeg";
import * as store from "../src/main/reeview";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-reeview-sync-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");
after(() => fs.rmSync(workspace, { recursive: true, force: true }));

const fixture = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as ReeviewDraft;
const PAL = 25 / 23.976;

/* ------------------------------------------------------------------------ */
/* Subtitle files                                                            */
/* ------------------------------------------------------------------------ */

test("cue times: SRT, VTT and ASS forms", () => {
  assert.equal(parseCueTime("01:02:03,456"), 3_723_456);
  assert.equal(parseCueTime("1:02:03.45"), 3_723_450);
  assert.equal(parseCueTime("02:03.4"), 123_400);
  assert.equal(parseCueTime("00:61:00,000"), null);
  assert.equal(parseCueTime("soon"), null);
});

test("SRT with a BOM, CRLF, tags, two-line cues, duplicates and broken cues", () => {
  const srt = [
    "\uFEFF1",
    "00:00:01,000 --> 00:00:03,500",
    "<i>Hello</i> there,",
    "{\\an8}my friend.",
    "",
    "2",
    "00:00:05,000 --> 00:00:04,000",
    "Backwards.",
    "",
    "3",
    "00:00:06,000 --> 00:00:08,000 X1:10 X2:20",
    "Where were you?",
    "",
    "4",
    "00:00:06,000 --> 00:00:08,000",
    "Where were you?",
    "",
    "5",
    "00:00:09,000 --> 00:00:59,000",
    "Too long to be one line.",
    "",
  ].join("\r\n");
  const cues = parseSubtitleText(srt);
  assert.deepEqual(cues, [
    { startMs: 1000, endMs: 3500, text: "Hello there, my friend." },
    { startMs: 6000, endMs: 8000, text: "Where were you?" },
  ]);
});

test("WebVTT and ASS (format order, commas in the text, signs left out)", () => {
  const vtt = "WEBVTT\n\nNOTE made by hand\n\n00:01.000 --> 00:02.500 align:start\nOne\n\nintro\n01:00:00.000 --> 01:00:01.250\nTwo\n";
  assert.deepEqual(
    parseSubtitleText(vtt).map((cue) => [cue.startMs, cue.endMs, cue.text]),
    [
      [1000, 2500, "One"],
      [3_600_000, 3_601_250, "Two"],
    ],
  );
  const ass = [
    "[Script Info]",
    "Title: test",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname",
    "Style: Default,Arial",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:10.00,0:00:12.50,Default,,0,0,0,,Well, {\\i1}that{\\i0} is odd.\\NReally.",
    "Dialogue: 0,0:00:13.00,0:00:15.00,Sign,,0,0,0,,EXIT",
    "Comment: 0,0:00:16.00,0:00:17.00,Default,,0,0,0,,not shown",
    "Dialogue: 0,0:00:20.00,0:00:21.00,Default,,0,0,0,,Bye.",
  ].join("\n");
  assert.deepEqual(
    parseSubtitleText(ass).map((cue) => [cue.startMs, cue.endMs, cue.text]),
    [
      [10_000, 12_500, "Well, that is odd. Really."],
      [20_000, 21_000, "Bye."],
    ],
  );
});

test("subtitle bytes: UTF-8, UTF-16 with a BOM and Windows-1252", () => {
  const text = "1\n00:00:01,000 --> 00:00:02,000\nCafé\n";
  assert.equal(decodeSubtitleBytes(new Uint8Array(Buffer.from(text, "utf8"))), text);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  assert.equal(decodeSubtitleBytes(new Uint8Array(utf16)), text);
  const latin = Buffer.from(text, "latin1");
  assert.equal(parseSubtitleText(decodeSubtitleBytes(new Uint8Array(latin)))[0].text, "Café");
});

test("subtitleMatch: is this the subtitle the JSON was made from", () => {
  const lines = { "c-1-l1": [1000, 2000], "c-1-l2": [5000, 6000], "c-2-l1": [9000, 9500] } as Record<string, [number, number]>;
  assert.equal(
    subtitleMatch(
      [
        [1010, 2000],
        [4990, 6000],
        [9000, 9400],
        [12000, 13000],
      ],
      lines,
    ),
    1,
  );
  assert.equal(
    subtitleMatch(
      [
        [1500, 2000],
        [5000, 6000],
      ],
      lines,
    ),
    0.33,
  );
  assert.equal(subtitleMatch([], lines), 0);
});

/* ------------------------------------------------------------------------ */
/* The piecewise map                                                         */
/* ------------------------------------------------------------------------ */

test("a piecewise map interpolates between points and goes on with its rate outside", () => {
  const map: TimeMap = {
    rate: 1.01,
    offsetMs: 0,
    points: [
      [10_000, 12_000],
      [70_000, 70_000],
      [130_000, 140_000],
    ],
  };
  assert.equal(isPiecewise(map), true);
  assert.equal(applyTimeMap(10_000, map), 12_000);
  assert.equal(applyTimeMap(40_000, map), 41_000);
  assert.equal(applyTimeMap(100_000, map), 105_000);
  assert.equal(applyTimeMap(0, map), 1_900);
  assert.equal(applyTimeMap(230_000, map), 241_000);
  assert.equal(timeMapDrift(70_000, map), 0);
  // A straight map is unchanged by the new code.
  assert.equal(applyTimeMap(60_000, { rate: PAL, offsetMs: 500 }), Math.round(60_000 * PAL + 500));
  assert.equal(isPiecewise({ rate: 1, offsetMs: 0, points: [[0, 0]] }), false);
});

test("cleanTimeMap keeps good maps and refuses bad ones", () => {
  assert.deepEqual(cleanTimeMap({ rate: 1, offsetMs: 12.4 }), { rate: 1, offsetMs: 12 });
  assert.deepEqual(
    cleanTimeMap({
      rate: 1,
      offsetMs: 0,
      points: [
        [0, 100],
        [60_000, 60_500.4],
      ],
    }),
    {
      rate: 1,
      offsetMs: 0,
      points: [
        [0, 100],
        [60_000, 60_500],
      ],
    },
  );
  assert.equal(cleanTimeMap({ rate: 1.2, offsetMs: 0 }), null);
  assert.equal(cleanTimeMap({ rate: 1, offsetMs: 4_000_000 }), null);
  assert.equal(
    cleanTimeMap({
      rate: 1,
      offsetMs: 0,
      points: [
        [60_000, 1000],
        [0, 0],
      ],
    }),
    null,
    "unsorted",
  );
  assert.equal(
    cleanTimeMap({
      rate: 1,
      offsetMs: 0,
      points: [
        [0, 10_000],
        [60_000, 1_000],
      ],
    }),
    null,
    "backwards",
  );
  assert.equal(
    cleanTimeMap({
      rate: 1,
      offsetMs: 0,
      points: [
        [0, 0],
        [10, 10],
      ],
    }),
    null,
    "too close",
  );
  assert.equal(
    cleanTimeMap({
      rate: 1,
      offsetMs: 0,
      points: [
        [0, 0],
        [1000, "x"],
      ],
    }),
    null,
  );
  const many = Array.from({ length: TIME_MAP_MAX_POINTS + 1 }, (_, index) => [index * 1000, index * 1000]);
  assert.equal(cleanTimeMap({ rate: 1, offsetMs: 0, points: many }), null);
  assert.equal(cleanTimeMap("map"), null);
});

test("warpFromAnchors goes through every anchor and drops the ones that run backwards", () => {
  const anchors = [
    { sourceMs: 100_000, targetMs: 101_000 },
    { sourceMs: 1_000_000, targetMs: 1_030_000 },
    { sourceMs: 500_000, targetMs: 505_000 },
    { sourceMs: 700_000, targetMs: 300_000 },
  ];
  const { map, dropped } = warpFromAnchors(anchors);
  assert.deepEqual(dropped, [{ sourceMs: 700_000, targetMs: 300_000 }]);
  assert.deepEqual(map.points, [
    [100_000, 101_000],
    [500_000, 505_000],
    [1_000_000, 1_030_000],
  ]);
  for (const anchor of anchors.slice(0, 3)) assert.equal(applyTimeMap(anchor.sourceMs, map), anchor.targetMs);
  // One anchor: just an offset.
  assert.deepEqual(warpFromAnchors([{ sourceMs: 1000, targetMs: 3000 }]).map, { rate: 1, offsetMs: 2000 });
});

test("remapDraft with a piecewise map moves cards and sentences, pinned cards stay", () => {
  const draft = structuredClone(fixture);
  const original = originalTimesOf(draft);
  const map: TimeMap = {
    rate: 1,
    offsetMs: 0,
    points: [
      [0, 1000],
      [1_000_000, 1_000_000],
      [4_000_000, 3_900_000],
    ],
  };
  const next = remapDraft(draft, original, map, new Set(["c-2"]));
  assert.equal(next.cards[0].lines[0].startMs, applyTimeMap(original.lines[draft.cards[0].lines[0].id][0], map));
  assert.equal(next.cards[1].startMs, draft.cards[1].startMs);
  assert.equal(next.cards[4].endMs, applyTimeMap(original.cards["c-5"][1], map));
});

/* ------------------------------------------------------------------------ */
/* Synthetic films                                                           */
/* ------------------------------------------------------------------------ */

function random(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
}

/**
 * A made-up film: subtitle cues every few seconds, a noise floor, loud music
 * without dialogue now and then, 15 % of the cues without speech, short
 * speech without cues, and the cues spoken at `truth(subtitle time)`.
 */
function syntheticFilm(truth: (ms: number) => number, minutes: number, seed = 5): { cues: { startMs: number; endMs: number }[]; loudness: Uint8Array } {
  const rnd = random(seed);
  const cues: { startMs: number; endMs: number }[] = [];
  let at = 5000;
  while (at < minutes * 60_000) {
    const length = 800 + rnd() * 3500;
    cues.push({ startMs: Math.round(at), endMs: Math.round(at + length) });
    at += length + 300 + rnd() * (rnd() < 0.1 ? 40_000 : 5000);
  }
  const frames = Math.ceil(truth(minutes * 60_000 + 60_000) / SPEECH_FRAME_MS);
  const loudness = new Uint8Array(frames);
  for (let index = 0; index < frames; index += 1) loudness[index] = quantizeDb(-50 + (rnd() - 0.5) * 10);
  for (let k = 0; k < minutes; k += 1) {
    const start = Math.floor(rnd() * frames);
    for (let index = start; index < Math.min(frames, start + 2000); index += 1) loudness[index] = quantizeDb(-28 + (rnd() - 0.5) * 8);
  }
  for (const cue of cues) {
    if (rnd() < 0.15) continue;
    const from = Math.round(truth(cue.startMs) / SPEECH_FRAME_MS);
    const to = Math.round(truth(cue.endMs) / SPEECH_FRAME_MS);
    for (let index = from; index < to && index < frames; index += 1) loudness[index] = quantizeDb((index % 25 < 4 ? -45 : -20) + (rnd() - 0.5) * 8);
  }
  for (let k = 0; k < minutes * 3; k += 1) {
    const start = Math.floor(rnd() * frames);
    for (let index = start; index < Math.min(frames, start + 150); index += 1) loudness[index] = quantizeDb(-22);
  }
  return { cues, loudness };
}

function cardsOf(cues: { startMs: number; endMs: number }[], minutes: number, count: number): { id: string; lines: [number, number][] }[] {
  return Array.from({ length: count }, (_, k) => {
    const at = ((k + 0.5) * minutes * 60_000) / count;
    const first = cues.findIndex((cue) => cue.startMs >= at);
    return { id: `c-${k + 1}`, lines: cues.slice(first, first + 2 + (k % 4)).map((cue): [number, number] => [cue.startMs, cue.endMs]) };
  });
}

test("speechActivity: speech against the local floor, music and quiet rooms alike", () => {
  const loudness = new Uint8Array(6000).fill(quantizeDb(-60));
  for (let index = 1000; index < 1200; index += 1) loudness[index] = quantizeDb(-20);
  for (let index = 3000; index < 6000; index += 1) loudness[index] = quantizeDb(-30);
  for (let index = 4000; index < 4200; index += 1) loudness[index] = quantizeDb(-8);
  const activity = speechActivity(loudness);
  assert.equal(activity.length, 6000);
  assert.ok(activity[1100] > 0.9 && activity[500] < 0.05, "speech in a quiet room");
  assert.ok(activity[4100] > 0.9 && activity[5000] < 0.3, "louder speech over a loud bed");
  // ±75 ms of hold, symmetric: the edges move by the same amount both ways.
  assert.ok(activity[994] > 0.9 && activity[1206] > 0.9 && activity[990] < 0.05 && activity[1210] < 0.05);
  assert.equal(speechActivity(new Uint8Array(0)).length, 0);
});

test("a subtitle that slips 4.3 % (23.976 → 25 fps): one straight map, snapped to the known rate", () => {
  const truth = (ms: number): number => ms * PAL + 2000;
  const { cues, loudness } = syntheticFilm(truth, 50);
  const cards = cardsOf(cues, 50, 15);
  const result = alignSubtitles({ activity: speechActivity(loudness), cues, cards });
  assert.equal(result.model, "linear");
  assert.equal(result.rate, KNOWN_RATES[1].rate);
  assert.equal(result.quality, "high");
  assert.equal(result.cards.filter((card) => card.check).length, 0);
  for (const cue of cues) assert.ok(Math.abs(applyTimeMap(cue.startMs, result.map) - truth(cue.startMs)) < 120, `cue at ${cue.startMs}`);
  // After half an hour the subtitle was more than a minute off; now it is not.
  assert.ok(Math.abs(truth(30 * 60_000) - 30 * 60_000) > 75_000);
});

test("only the card sentences (no subtitle file): each card is a unit and the line still comes out", () => {
  const truth = (ms: number): number => ms * PAL + 800;
  const { cues, loudness } = syntheticFilm(truth, 120, 11);
  const cards = cardsOf(cues, 120, 34);
  const sentences = cards.flatMap((card) => card.lines.map(([startMs, endMs]) => ({ startMs, endMs })));
  const result = alignSubtitles({ activity: speechActivity(loudness), cues: sentences, cards });
  assert.equal(result.model, "linear");
  assert.ok(Math.abs(result.rate - PAL) < 0.0003, `rate ${result.rate}`);
  const errors = cards.map((card) => Math.abs(applyTimeMap(card.lines[0][0], result.map) - truth(card.lines[0][0])));
  assert.ok(Math.max(...errors) < 400, `worst card ${Math.max(...errors)} ms`);
  assert.notEqual(result.quality, "low");
});

test("a cut in the film: piecewise map, both sides right, the cards by the cut are checked", () => {
  const cutAt = 900_000;
  const truth = (ms: number): number => (ms < cutAt ? ms + 1500 : ms + 1500 - 25_000);
  const { cues, loudness } = syntheticFilm(truth, 50, 7);
  const cards = cardsOf(cues, 50, 10);
  const result = alignSubtitles({ activity: speechActivity(loudness), cues, cards });
  assert.equal(result.model, "piecewise");
  assert.ok(result.segments >= 2);
  assert.ok(cleanTimeMap(result.map), "the map passes the store's checks");
  const far = cues.filter((cue) => Math.abs(cue.startMs - cutAt) > 200_000);
  const wrong = far.filter((cue) => Math.abs(applyTimeMap(cue.startMs, result.map) - truth(cue.startMs)) > 250);
  assert.ok(wrong.length <= far.length * 0.03, `${wrong.length} of ${far.length} cues off`);
  for (const card of result.cards) {
    const source = cards.find((item) => item.id === card.id)!.lines[0][0];
    const off = Math.abs(applyTimeMap(source, result.map) - truth(source));
    assert.ok(off < 400 || card.check, `${card.id} is ${off} ms off and not marked`);
  }
});

test("hand-placed anchors: the map goes through them", () => {
  const truth = (ms: number): number => ms * 1.001 + 3000;
  const { cues, loudness } = syntheticFilm(truth, 30, 3);
  const fixed = [{ sourceMs: 600_000, targetMs: Math.round(truth(600_000)) + 900 }];
  const result = alignSubtitles({ activity: speechActivity(loudness), cues, fixed });
  assert.ok(Math.abs(applyTimeMap(600_000, result.map) - fixed[0].targetMs) <= 2);
  assert.ok(Math.abs(applyTimeMap(1_500_000, result.map) - truth(1_500_000)) < 200);
});

test("no speech at all: low confidence, no wild map", () => {
  const cues = Array.from({ length: 200 }, (_, index) => ({ startMs: 5000 + index * 6000, endMs: 7000 + index * 6000 }));
  const result = alignSubtitles({ activity: speechActivity(new Uint8Array(150_000).fill(quantizeDb(-40))), cues });
  assert.equal(result.quality, "low");
  assert.equal(result.chunks.filter((chunk) => chunk.used).length, 0);
  assert.ok(cleanTimeMap(result.map));
});

test("draftCues lists the sentences in film order", () => {
  assert.deepEqual(draftCues({ b: [5000, 6000], a: [1000, 2000], bad: [3000, 3000] }), [
    { startMs: 1000, endMs: 2000 },
    { startMs: 5000, endMs: 6000 },
  ]);
});

/* ------------------------------------------------------------------------ */
/* The store                                                                 */
/* ------------------------------------------------------------------------ */

function compactDraft(movieId: string, gapMs: number): ReeviewDraft {
  const draft = structuredClone(fixture);
  draft.movieId = movieId;
  let at = 20_000;
  draft.cards = draft.cards.map((card) => {
    const moved = shiftCard(card, at - card.startMs);
    at = moved.endMs + gapMs;
    return moved;
  });
  return draft;
}

test("the store keeps piecewise maps and refuses broken ones", () => {
  const draft = compactDraft("en-sync-store-test", 30_000);
  const imported = store.importReeviewBytes(Buffer.from(JSON.stringify(draft)), "en-sync-store-test.reeview.json");
  const map: TimeMap = {
    rate: 1.002,
    offsetMs: 300,
    points: [
      [0, 300],
      [60_000, 60_400],
      [200_000, 200_900],
    ],
  };
  const doc = store.setReeviewTiming(imported.projectId, { map });
  assert.deepEqual(doc.map, map);
  assert.deepEqual(store.readReeviewDoc(imported.projectId).map, map);
  assert.throws(
    () =>
      store.setReeviewTiming(imported.projectId, {
        map: {
          rate: 1,
          offsetMs: 0,
          points: [
            [0, 5000],
            [1000, 10],
          ],
        },
      }),
    /points are invalid/,
  );
  // A damaged stored map falls back to "no change" instead of breaking the project.
  const file = path.join(store.reeviewRoot(), "projects", `${imported.projectId}.json`);
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  raw.map = {
    rate: 1,
    offsetMs: 0,
    points: [
      [5, 5],
      [1, 1],
    ],
  };
  fs.writeFileSync(file, JSON.stringify(raw));
  assert.deepEqual(store.readReeviewDoc(imported.projectId).map, { rate: 1, offsetMs: 0 });
});

test("the subtitle for the sync: read, matched against the JSON, kept and forgotten", () => {
  const draft = compactDraft("en-sync-subtitle-test", 30_000);
  const imported = store.importReeviewBytes(Buffer.from(JSON.stringify(draft)), "en-sync-subtitle-test.reeview.json");
  const lines = draft.cards.flatMap((card) => card.lines);
  const extra = Array.from({ length: 30 }, (_, index) => ({ startMs: 400_000 + index * 5000, endMs: 402_000 + index * 5000 }));
  const all = [...lines.map((line) => ({ startMs: line.startMs, endMs: line.endMs })), ...extra];
  const stamp = (ms: number): string => new Date(ms).toISOString().slice(11, 23).replace(".", ",");
  const srt = all.map((cue, index) => `${index + 1}\n${stamp(cue.startMs)} --> ${stamp(cue.endMs)}\nline ${index + 1}\n`).join("\n");
  const file = path.join(workspace, "film.en.srt");
  fs.writeFileSync(file, srt);
  const subtitle = store.readSyncSubtitle(imported.projectId, file);
  assert.equal(subtitle.cues.length, all.length);
  assert.equal(subtitle.match, 1);
  assert.match(subtitle.sha256, /^[0-9a-f]{64}$/);
  let doc = store.setSyncSubtitle(imported.projectId, subtitle);
  assert.equal(store.readReeviewDoc(imported.projectId).syncSubtitle?.fileName, "film.en.srt");
  assert.equal(JSON.stringify(doc).includes("line 1"), false, "only the times are kept");
  doc = store.setSyncSubtitle(imported.projectId, null);
  assert.equal(doc.syncSubtitle, undefined);
  const wrong = path.join(workspace, "film.txt");
  fs.writeFileSync(wrong, srt);
  assert.throws(() => store.readSyncSubtitle(imported.projectId, wrong), /srt, \.ass/);
  const short = path.join(workspace, "short.srt");
  fs.writeFileSync(short, "1\n00:00:01,000 --> 00:00:02,000\nhi\n");
  assert.throws(() => store.readSyncSubtitle(imported.projectId, short), /only 1 lines/);
});

/* ------------------------------------------------------------------------ */
/* A real film through ffmpeg                                                */
/* ------------------------------------------------------------------------ */

const binary = ffmpegBinary();

/** 6-channel 8 kHz WAV: music on the front left/right, dialogue bursts on the centre at `truth(cue)`. */
function surroundWav(file: string, seconds: number, cues: { startMs: number; endMs: number }[], truth: (ms: number) => number): void {
  const rate = 8000;
  const channels = 6;
  const frames = seconds * rate;
  const data = Buffer.alloc(frames * channels * 2);
  const speaking = new Uint8Array(frames);
  for (const cue of cues)
    for (let index = Math.round((truth(cue.startMs) / 1000) * rate); index < Math.min(frames, (truth(cue.endMs) / 1000) * rate); index += 1)
      speaking[index] = 1;
  const rnd = random(9);
  for (let index = 0; index < frames; index += 1) {
    const music = Math.round(6000 * Math.sin((2 * Math.PI * 330 * index) / rate) + 3000 * Math.sin((2 * Math.PI * 523 * index) / rate));
    const syllable = Math.floor(index / (rate * 0.18)) % 3 !== 2;
    const voice =
      speaking[index] && syllable ? Math.round((rnd() - 0.5) * 9000 + 7000 * Math.sin((2 * Math.PI * 700 * index) / rate)) : Math.round((rnd() - 0.5) * 120);
    const base = index * channels * 2;
    data.writeInt16LE(music, base);
    data.writeInt16LE(Math.round(music * 0.9), base + 2);
    data.writeInt16LE(Math.max(-32768, Math.min(32767, voice)), base + 4);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * channels * 2, 28);
  header.writeUInt16LE(channels * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}

test(
  "a real 5.1 film whose subtitle slips 4.3 %: listened to (centre channel), cached, put right",
  { skip: binary ? false : "no ffmpeg binary (set REEDANCE_FFMPEG)", timeout: 600_000 },
  async () => {
    const movieId = "en-sync-film-test";
    const draft = compactDraft(movieId, 50_000);
    const truth = (ms: number): number => ms * PAL + 1500;
    // The whole subtitle: the card sentences plus dialogue every few seconds in between.
    const rnd = random(4);
    const cues: { startMs: number; endMs: number }[] = draft.cards.flatMap((card) => card.lines.map((line) => ({ startMs: line.startMs, endMs: line.endMs })));
    for (let at = 3000; at < 330_000; at += 2500 + rnd() * 4000) {
      const length = 900 + rnd() * 2200;
      if (!cues.some((cue) => cue.startMs < at + length + 400 && cue.endMs + 400 > at)) cues.push({ startMs: Math.round(at), endMs: Math.round(at + length) });
    }
    cues.sort((a, b) => a.startMs - b.startMs);
    const seconds = Math.ceil(truth(cues[cues.length - 1].endMs) / 1000) + 10;
    const wav = path.join(workspace, "dialogue.wav");
    surroundWav(wav, seconds, cues, truth);
    const film = path.join(workspace, "film-sync.mkv");
    const made = spawnSync(
      binary!,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        `color=c=gray:size=160x120:rate=5:duration=${seconds}`,
        "-i",
        wav,
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "mpeg4",
        "-q:v",
        "10",
        "-c:a",
        "ac3",
        "-b:a",
        "192k",
        "-af",
        "aformat=channel_layouts=5.1",
        "-metadata:s:a:0",
        "language=eng",
        film,
      ],
      { encoding: "utf8" },
    );
    assert.equal(made.status, 0, made.stderr);
    fs.rmSync(wav);

    // The loudness on its own: about one byte per 10 ms of film.
    const loudness = await readAudioLoudness(film, 1, { channels: 6 });
    assert.ok(Math.abs(loudness.length - seconds * 100) < 50, `${loudness.length} frames for ${seconds} s`);

    const imported = store.importReeviewBytes(Buffer.from(JSON.stringify(draft)), `${movieId}.reeview.json`);
    store.linkReeviewVideo(imported.projectId, film);
    await store.inspectReeviewVideo(imported.projectId);
    const stamp = (ms: number): string => new Date(ms).toISOString().slice(11, 23).replace(".", ",");
    const srt = path.join(workspace, "film-sync.en.srt");
    fs.writeFileSync(srt, cues.map((cue, index) => `${index + 1}\n${stamp(cue.startMs)} --> ${stamp(cue.endMs)}\nline\n`).join("\n"));
    store.setSyncSubtitle(imported.projectId, store.readSyncSubtitle(imported.projectId, srt));

    const phases: number[] = [];
    const first = await store.autoSyncReeview(imported.projectId, (progress) => {
      assert.equal(progress.phase, "sync");
      phases.push(progress.fraction);
    });
    assert.equal(phases.at(-1), 1);
    assert.equal(first.cached, false);
    assert.equal(first.source, "subtitle");
    assert.equal(first.subtitleMatch, 1);
    assert.equal(first.audioTrack.channels, 6);
    assert.equal(first.model, "linear");
    assert.equal(first.rate, KNOWN_RATES[1].rate);
    assert.ok(Math.abs(first.offsetMs - 1500) < 150, `offset ${first.offsetMs}`);

    // Applied the way the timeline does: every sentence lands on its speech.
    const doc = store.readReeviewDoc(imported.projectId);
    const synced = remapDraft(doc.draft, doc.original, first.map);
    for (const card of synced.cards)
      for (const line of card.lines) {
        const source = doc.original.lines[line.id][0];
        assert.ok(Math.abs(line.startMs - truth(source)) < 150, `${line.id}: ${line.startMs} vs ${Math.round(truth(source))}`);
      }

    // Second run (only the card sentences now): instant from the cache, the same answer.
    store.setSyncSubtitle(imported.projectId, null);
    const second = await store.autoSyncReeview(imported.projectId, () => undefined);
    assert.equal(second.cached, true);
    assert.equal(second.source, "draft");
    assert.ok(Math.abs(applyTimeMap(300_000, second.map) - truth(300_000)) < 300);

    // A new preview does not throw the loudness away; deleting the project does.
    const previews = path.join(store.reeviewRoot(), "previews");
    assert.ok(fs.readdirSync(previews).some((name) => name.endsWith(".speech1")));
    store.deleteReeviewProject(imported.projectId);
    assert.equal(
      fs.readdirSync(previews).some((name) => name.startsWith(movieId)),
      false,
    );
  },
);
