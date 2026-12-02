/**
 * End-to-end check of the automatic sync with the real engine (CI): story
 * narration (`--mode story`, default) or a two-voice ReeTalk-style dialogue
 * (`--mode dialogue`, where turn ends are scored too).
 *
 *   node --import tsx scripts/autosync-e2e.ts --wav n.wav --truth n.truth.json \
 *     --story tests/fixtures/autosync-e2e-story-en.json --bin vendor/whisper/whisper-cli.exe \
 *     --model models/ggml-large-v3.bin --model-id large-v3 --label blas-large-v3
 *
 * Runs whisper-cli exactly like the studio does (same arguments, same
 * parsing, same alignment and waveform refinement), compares every line start
 * with the SAPI word-boundary truth and prints a report (also as GitHub
 * annotations and job summary, and to --report as JSON).
 */
import fs from "node:fs";
import path from "node:path";
import { energyEnvelope, proposeTimings, whisperWords, PRE_ROLL_MS, TAIL_MS, type AutoSyncMode, type AutoSyncModelId } from "../src/shared/autoSync";
import { transcribe } from "../src/main/whisper";

const args = process.argv.slice(2);
const option = (name: string, fallback?: string): string => {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : fallback;
  if (value === undefined) throw new Error(`missing ${name}`);
  return value;
};

function readWav(file: string): { pcm: Int16Array; sampleRate: number } {
  const buffer = fs.readFileSync(file);
  if (buffer.toString("ascii", 0, 4) !== "RIFF") throw new Error("not a wav");
  let offset = 12;
  let sampleRate = 16000;
  while (offset < buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "fmt ") sampleRate = buffer.readUInt32LE(offset + 12);
    if (id === "data") {
      const data = buffer.subarray(offset + 8, offset + 8 + size);
      return { pcm: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), sampleRate };
    }
    offset += 8 + size;
  }
  throw new Error("no data chunk");
}

/**
 * Reference end of a line's voice: the last sample above −40 dBFS inside its
 * SAPI clip (the synthesizer pads clips with digital silence, the room tone
 * between clips is far below this level).
 */
function voiceOffsetMs(pcm: Int16Array, sampleRate: number, clipStartMs: number, clipEndMs: number): number {
  const level = Math.round(32768 * 10 ** (-40 / 20));
  const from = Math.max(0, Math.floor((clipStartMs / 1000) * sampleRate));
  for (let index = Math.min(pcm.length - 1, Math.ceil((clipEndMs / 1000) * sampleRate)); index >= from; index -= 1) {
    if (Math.abs(pcm[index]) >= level) return Math.round(((index + 1) / sampleRate) * 1000);
  }
  return clipEndMs;
}

function stats(values: number[]): { median: number; p90: number; max: number; mean: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))];
  return { median: at(0.5), p90: at(0.9), max: sorted[sorted.length - 1], mean: Math.round(values.reduce((s, v) => s + v, 0) / values.length) };
}

async function main(): Promise<void> {
  const label = option("--label", "run");
  const story = JSON.parse(fs.readFileSync(option("--story"), "utf8")) as { language: string; lines: { id: string; text: string }[] };
  const truth = JSON.parse(fs.readFileSync(option("--truth"), "utf8").replace(/^\uFEFF/, "")) as {
    durationMs: number;
    voice: string;
    lines: { id: string; speaker?: string; onsetMs: number; clipStartMs: number; clipEndMs: number }[];
  };
  const mode = option("--mode", "story") as AutoSyncMode;
  if (mode !== "story" && mode !== "dialogue") throw new Error(`unknown --mode ${mode}`);
  const { pcm, sampleRate } = readWav(option("--wav"));
  const durationMs = Math.round((pcm.length / sampleRate) * 1000);
  const modelId = option("--model-id", "large-v3") as AutoSyncModelId;
  const threads = Number(option("--threads", "4"));
  process.env.REEDANCE_WHISPER_HOME = path.resolve(option("--home", path.join("e2e-work", label)));

  let lastPercent = -1;
  const result = await transcribe({
    pcm,
    sampleRate,
    language: story.language,
    modelId,
    binary: path.resolve(option("--bin")),
    modelFile: path.resolve(option("--model")),
    threads,
    onProgress: (percent) => {
      if (percent >= lastPercent + 20) {
        lastPercent = percent;
        console.log(`[${label}] whisper ${percent}%`);
      }
    },
  });
  const words = whisperWords(result.json);
  const envelope = energyEnvelope(pcm, sampleRate);
  const lines = story.lines.map((line) => ({ id: line.id, text: line.text }));
  const proposal = proposeTimings({ lines, words, language: story.language, durationMs, envelope, mode });
  const raw = proposeTimings({ lines, words, language: story.language, durationMs, mode });

  const truthById = new Map(truth.lines.map((line) => [line.id, line]));
  const rows = proposal.lines.map((line, index) => {
    const reference = truthById.get(line.lineId)!;
    const offset = voiceOffsetMs(pcm, sampleRate, reference.clipStartMs, reference.clipEndMs);
    const nextStart = proposal.lines[index + 1]?.startMs ?? durationMs;
    return {
      n: index + 1,
      id: line.lineId,
      speaker: reference.speaker ?? "",
      truthOnset: reference.onsetMs,
      start: line.startMs,
      end: line.endMs,
      truthOffset: offset,
      // Dialogue: the turn should end at the voice offset + tail (capped by the next turn).
      endErrorMs: line.endMs - Math.min(offset + TAIL_MS, nextStart),
      // Signed error of the speech onset implied by the cut (start + pre-roll).
      errorMs: line.startMs + PRE_ROLL_MS - reference.onsetMs,
      rawErrorMs: raw.lines[index].startMs - reference.onsetMs,
      confidence: line.confidence,
      flagged: line.flagged,
      reasons: line.reasons.join(","),
    };
  });
  const absolute = rows.map((row) => Math.abs(row.errorMs));
  const rawAbsolute = rows.map((row) => Math.abs(row.rawErrorMs));
  const summary = {
    label,
    modelId,
    voice: truth.voice,
    audioSeconds: Math.round(durationMs / 1000),
    lines: rows.length,
    words: words.length,
    whisperSeconds: Math.round(result.elapsedMs / 1000),
    realtimeFactor: Math.round((result.elapsedMs / durationMs) * 100) / 100,
    threads: result.threads,
    matchedRatio: proposal.matchedRatio,
    flagged: proposal.flaggedCount,
    refinedErrorMs: stats(absolute),
    whisperOnlyErrorMs: stats(rawAbsolute),
    within100ms: rows.filter((row) => Math.abs(row.errorMs) <= 100).length,
    within250ms: rows.filter((row) => Math.abs(row.errorMs) <= 250).length,
    mode,
    ...(mode === "dialogue"
      ? {
          endErrorMs: stats(rows.map((row) => Math.abs(row.endErrorMs))),
          endsWithin100ms: rows.filter((row) => Math.abs(row.endErrorMs) <= 100).length,
          // A turn whose end reaches into the next speaker's voice would play the reply.
          endsIntoNextVoice: rows.filter((row, index) => index < rows.length - 1 && row.end > rows[index + 1].truthOnset - 20).length,
        }
      : {}),
  };
  console.log(JSON.stringify(summary, null, 2));
  console.table(rows);
  const report = { summary, rows, transcript: words.map((word) => word.text).join(" ") };
  if (args.includes("--report")) fs.writeFileSync(option("--report"), JSON.stringify(report, null, 2));
  const line = `${label}: whisper ${summary.whisperSeconds}s for ${summary.audioSeconds}s audio (x${summary.realtimeFactor}), matched ${Math.round(summary.matchedRatio * 100)}%, ` +
    `onset error median ${summary.refinedErrorMs.median}ms p90 ${summary.refinedErrorMs.p90}ms max ${summary.refinedErrorMs.max}ms ` +
    `(whisper-only median ${summary.whisperOnlyErrorMs.median}ms max ${summary.whisperOnlyErrorMs.max}ms), ` +
    `${summary.within100ms}/${summary.lines} within 100ms, flagged ${summary.flagged}` +
    (mode === "dialogue" && "endErrorMs" in summary && summary.endErrorMs
      ? `; turn ends: median ${summary.endErrorMs.median}ms p90 ${summary.endErrorMs.p90}ms max ${summary.endErrorMs.max}ms, ` +
        `${summary.endsWithin100ms}/${summary.lines} within 100ms, ${summary.endsIntoNextVoice} reach into the reply`
      : "");
  console.log(`::notice title=autosync ${label}::${line}`);
  const worst = [...rows].sort((a, b) => Math.abs(b.errorMs) - Math.abs(a.errorMs)).slice(0, 5);
  console.log(`::notice title=autosync ${label} worst::${worst.map((row) => `#${row.n} ${row.errorMs}ms${row.flagged ? " (flagged)" : ""}`).join(", ")}`);
  if (args.includes("--diagnose")) {
    // Compact per-line dump + the recognised words, as annotations (CI logs/artifacts are not always reachable).
    const lineDump = rows
      .map((row) => `#${row.n} on=${row.truthOnset} off=${row.truthOffset} s=${row.start} e=${row.end} raw=${raw.lines[row.n - 1].startMs}-${raw.lines[row.n - 1].endMs} err=${row.errorMs}/${row.endErrorMs} c=${row.confidence.toFixed(2)}${row.flagged ? ` F:${row.reasons}` : ""}`)
      .join(" | ");
    console.log(`::notice title=autosync ${label} lines::${lineDump}`);
    const wordDump = words.map((word) => `${word.text}@${word.startMs}-${word.endMs}`).join(" ");
    for (let part = 0; part * 6000 < wordDump.length; part += 1) {
      console.log(`::notice title=autosync ${label} words ${part + 1}::${wordDump.slice(part * 6000, (part + 1) * 6000)}`);
    }
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${label}\n\n${line}\n\n`);
  }
}

main().catch((error) => {
  console.error(error);
  console.log(`::error title=autosync e2e::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
