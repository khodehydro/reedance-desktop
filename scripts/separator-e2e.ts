/**
 * Real-engine check of the neural vocal separator (Studio 1.0.37, CI).
 *
 *   node --import tsx scripts/separator-e2e.ts --vocal e2e/narration.wav \
 *     --bin vendor/stems/stems-split.exe --model e2e-models/mel_band_roformer_kim-0.2B-v1.0-F16.gguf \
 *     --out e2e --report e2e/separator.json [--quality fast|full]
 *
 * Builds a test "song": the SAPI narration (16 kHz, known line onsets) as the
 * voice in the stereo centre, over a synthetic band with drums, a centred
 * bass, a centred plucked instrument and a wide pad, at about the same
 * loudness as the voice. Then it runs the studio's own separateVocals()
 * (same stems-split arguments, same parsing) and the 1.0.36 DSP isolation,
 * and scores both against the clean voice (SI-SDR, higher is better).
 * It writes 16 kHz mono WAVs of the mix, the DSP vocal and the AI vocal so the
 * workflow can run whisper on each (scripts/autosync-e2e.ts).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isolateVocals, toInt16 } from "../src/shared/vocalIsolation";
import { wavInterleaved, type SeparatorQuality } from "../src/shared/vocalSeparator";

const args = process.argv.slice(2);
const option = (name: string, fallback?: string): string => {
  const index = args.indexOf(name);
  const value = index >= 0 ? args[index + 1] : fallback;
  if (value === undefined) throw new Error(`missing ${name}`);
  return value;
};

const RATE = 44100;
const WHISPER_RATE = 16000;

function readWav(file: string): { channels: Float32Array[]; sampleRate: number } {
  const buffer = fs.readFileSync(file);
  if (buffer.toString("ascii", 0, 4) !== "RIFF") throw new Error(`${file}: not a wav`);
  let offset = 12;
  let sampleRate = 16000;
  let count = 1;
  let bits = 16;
  let format = 1;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      format = buffer.readUInt16LE(offset + 8);
      count = buffer.readUInt16LE(offset + 10);
      sampleRate = buffer.readUInt32LE(offset + 12);
      bits = buffer.readUInt16LE(offset + 22);
    }
    if (id === "data") {
      const frames = Math.floor(size / (count * (bits / 8)));
      const channels = Array.from({ length: count }, () => new Float32Array(frames));
      const base = offset + 8;
      for (let frame = 0; frame < frames; frame += 1) {
        for (let channel = 0; channel < count; channel += 1) {
          const at = base + (frame * count + channel) * (bits / 8);
          channels[channel][frame] = format === 3 && bits === 32 ? buffer.readFloatLE(at) : buffer.readInt16LE(at) / 32768;
        }
      }
      return { channels, sampleRate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`${file}: no data chunk`);
}

/** Windowed-sinc resampler (16 zero crossings, cutoff at the lower Nyquist). */
function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input.slice();
  const ratio = to / from;
  const out = new Float32Array(Math.round(input.length * ratio));
  const cutoff = Math.min(1, ratio) * 0.95;
  const half = 16 / cutoff;
  for (let index = 0; index < out.length; index += 1) {
    const centre = index / ratio;
    const first = Math.max(0, Math.ceil(centre - half));
    const last = Math.min(input.length - 1, Math.floor(centre + half));
    let sum = 0;
    let weight = 0;
    for (let source = first; source <= last; source += 1) {
      const x = source - centre;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * cutoff * x) / (Math.PI * cutoff * x);
      const window = 0.5 + 0.5 * Math.cos((Math.PI * x) / half);
      const tap = sinc * window;
      sum += input[source] * tap;
      weight += tap;
    }
    out[index] = weight ? sum / weight : 0;
  }
  return out;
}

function rms(signal: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < signal.length; index += 1) sum += signal[index] * signal[index];
  return Math.sqrt(sum / Math.max(1, signal.length));
}

/** Scale-invariant SDR of an estimate against the clean reference, in dB. */
function siSdr(estimate: Float32Array, reference: Float32Array): number {
  const length = Math.min(estimate.length, reference.length);
  let dot = 0;
  let energy = 0;
  for (let index = 0; index < length; index += 1) {
    dot += estimate[index] * reference[index];
    energy += reference[index] * reference[index];
  }
  const alpha = dot / (energy || 1);
  let target = 0;
  let noise = 0;
  for (let index = 0; index < length; index += 1) {
    const t = alpha * reference[index];
    target += t * t;
    noise += (estimate[index] - t) ** 2;
  }
  return Math.round(10 * Math.log10(target / (noise || 1e-12)) * 100) / 100;
}

/** A small band in A minor (Am–F–C–G, 96 bpm): stereo [left, right]. */
function band(frames: number): [Float32Array, Float32Array] {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const beat = 60 / 96;
  const chords = [
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [261.63, 329.63, 392.0],
    [196.0, 246.94, 293.66],
  ];
  const roots = [55.0, 43.65, 65.41, 49.0];
  let noiseState = 12345;
  const noise = (): number => {
    noiseState = (noiseState * 1103515245 + 12345) >>> 0;
    return noiseState / 2 ** 31 - 1;
  };
  let hatPrev = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    const t = frame / RATE;
    const beatIndex = Math.floor(t / beat);
    const inBeat = t - beatIndex * beat;
    const bar = Math.floor(beatIndex / 4) % 4;
    const chord = chords[bar];
    // Kick on every beat: falling sine.
    const kick = Math.sin(2 * Math.PI * (50 + 70 * Math.exp(-inBeat * 30)) * inBeat) * Math.exp(-inBeat * 9) * 0.55;
    // Snare on 2 and 4: noise + body.
    const snareOn = beatIndex % 2 === 1;
    const snare = snareOn ? (noise() * 0.6 + Math.sin(2 * Math.PI * 185 * inBeat) * 0.4) * Math.exp(-inBeat * 18) * 0.4 : 0;
    // Hi-hat on eighths: high-passed noise, right of centre.
    const inEighth = t % (beat / 2);
    const raw = noise();
    const hat = (raw - hatPrev) * Math.exp(-inEighth * 60) * 0.12;
    hatPrev = raw;
    // Bass: sawtooth (6 harmonics) on the root, centred.
    let bass = 0;
    for (let h = 1; h <= 6; h += 1) bass += Math.sin(2 * Math.PI * roots[bar] * h * t) / h;
    bass *= 0.16;
    // Plucked chord tones on eighths, centred (shares the voice's range).
    const pluckNote = chord[Math.floor(t / (beat / 2)) % 3] * 2;
    let pluck = 0;
    for (let h = 1; h <= 5; h += 1) pluck += Math.sin(2 * Math.PI * pluckNote * h * inEighth) / (h * h);
    pluck *= Math.exp(-inEighth * 7) * 0.22;
    // Pad: the chord with soft harmonics and vibrato, spread left/right.
    let padL = 0;
    let padR = 0;
    chord.forEach((note, n) => {
      const vibrato = 1 + 0.003 * Math.sin(2 * Math.PI * (5 + n) * t);
      let tone = 0;
      for (let h = 1; h <= 4; h += 1) tone += Math.sin(2 * Math.PI * note * h * vibrato * t + n) / (h * 1.5);
      padL += tone * (n === 0 ? 0.8 : n === 1 ? 0.5 : 0.25);
      padR += tone * (n === 0 ? 0.25 : n === 1 ? 0.5 : 0.8);
    });
    padL *= 0.05;
    padR *= 0.05;
    const centre = kick + snare + bass + pluck;
    left[frame] = centre + padL + hat * 0.4;
    right[frame] = centre + padR + hat;
  }
  return [left, right];
}

function writeMono16k(file: string, signal: Float32Array): void {
  let peak = 0;
  for (let index = 0; index < signal.length; index += 1) peak = Math.max(peak, Math.abs(signal[index]));
  const scaled = peak > 0.99 ? signal.map((value) => (value / peak) * 0.99) : signal;
  fs.writeFileSync(file, wavInterleaved(toInt16(scaled), WHISPER_RATE, 1));
}

async function main(): Promise<void> {
  const out = path.resolve(option("--out", "e2e"));
  fs.mkdirSync(out, { recursive: true });
  const quality = option("--quality", "fast") as SeparatorQuality;
  const voice16 = readWav(option("--vocal"));
  const voice = resample(voice16.channels[0], voice16.sampleRate, RATE);
  const [musicL, musicR] = band(voice.length);
  // Voice and band at about the same loudness (the voice a little on top, as in a mix).
  const gain = (rms(voice) / Math.max(1e-9, (rms(musicL) + rms(musicR)) / 2)) * 0.9;
  const mixL = new Float32Array(voice.length);
  const mixR = new Float32Array(voice.length);
  let peak = 0;
  for (let index = 0; index < voice.length; index += 1) {
    mixL[index] = voice[index] + musicL[index] * gain;
    mixR[index] = voice[index] + musicR[index] * gain;
    peak = Math.max(peak, Math.abs(mixL[index]), Math.abs(mixR[index]));
  }
  const norm = peak > 0.95 ? 0.95 / peak : 1;
  const interleaved = new Int16Array(voice.length * 2);
  for (let index = 0; index < voice.length; index += 1) {
    mixL[index] *= norm;
    mixR[index] *= norm;
    interleaved[index * 2] = Math.round(Math.max(-1, Math.min(1, mixL[index])) * 32767);
    interleaved[index * 2 + 1] = Math.round(Math.max(-1, Math.min(1, mixR[index])) * 32767);
  }
  const reference = voice.map((value) => value * norm);
  const mixWav = wavInterleaved(interleaved, RATE, 2);
  fs.writeFileSync(path.join(out, "song-mix.wav"), mixWav);

  // The reference and every candidate are scored as 16 kHz mono (what whisper hears).
  const reference16 = resample(reference, RATE, WHISPER_RATE);
  const mixMono = mixL.map((value, index) => (value + mixR[index]) / 2);
  const mix16 = resample(mixMono, RATE, WHISPER_RATE);
  writeMono16k(path.join(out, "song-mix16k.wav"), mix16);

  // 1.0.36 DSP isolation, as the renderer runs it (16 kHz stereo in).
  const dspStarted = Date.now();
  const dsp = await isolateVocals(resample(mixL, RATE, WHISPER_RATE), resample(mixR, RATE, WHISPER_RATE), WHISPER_RATE);
  const dspMs = Date.now() - dspStarted;
  writeMono16k(path.join(out, "song-dsp16k.wav"), dsp.vocals);

  // 1.0.37 AI separation through the studio's own code path.
  process.env.REEDANCE_SEPARATOR_HOME = path.resolve(option("--home", path.join("e2e-work", "separator")));
  const { separateVocals } = await import("../src/main/separator");
  let last = -1;
  const result = await separateVocals({
    audioSha: crypto.createHash("sha256").update(mixWav).digest("hex"),
    wav: mixWav,
    quality,
    fresh: true,
    binary: path.resolve(option("--bin")),
    modelFile: path.resolve(option("--model")),
    onProgress: (percent) => {
      if (percent >= last + 10) {
        last = percent;
        console.log(`[separator] ${percent}%`);
      }
    },
  });
  const tmp = path.join(out, "song-ai.wav");
  fs.writeFileSync(tmp, result.wav);
  const ai = readWav(tmp);
  const aiMono = ai.channels.length > 1 ? ai.channels[0].map((value, index) => (value + ai.channels[1][index]) / 2) : ai.channels[0];
  const ai16 = resample(aiMono, ai.sampleRate, WHISPER_RATE);
  writeMono16k(path.join(out, "song-ai16k.wav"), ai16);

  const audioSeconds = Math.round((voice.length / RATE) * 10) / 10;
  const summary = {
    quality,
    audioSeconds,
    cpu: os.cpus()[0]?.model ?? "?",
    logicalCpus: os.cpus().length,
    separatorSeconds: Math.round(result.elapsedMs / 100) / 10,
    separatorRealtimeFactor: Math.round((result.elapsedMs / 1000 / audioSeconds) * 100) / 100,
    dspSeconds: Math.round(dspMs / 100) / 10,
    siSdrDb: {
      mix: siSdr(mix16, reference16),
      dsp: siSdr(dsp.vocals, reference16),
      ai: siSdr(ai16, reference16),
    },
  };
  console.log(JSON.stringify(summary, null, 2));
  if (args.includes("--report")) fs.writeFileSync(option("--report"), JSON.stringify(summary, null, 2));
  const line =
    `separator (${quality}): ${summary.separatorSeconds}s for ${audioSeconds}s of audio (x${summary.separatorRealtimeFactor}) on ${summary.cpu} (${summary.logicalCpus} logical CPUs); ` +
    `SI-SDR of the voice: mix ${summary.siSdrDb.mix} dB, simple DSP ${summary.siSdrDb.dsp} dB, AI ${summary.siSdrDb.ai} dB`;
  console.log(`::notice title=vocal separator::${line}`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Vocal separator\n\n${line}\n\n`);
  if (!(summary.siSdrDb.ai > summary.siSdrDb.mix + 3)) {
    console.log("::error title=vocal separator::the AI vocal is not clearly cleaner than the mix");
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  console.log(`::error title=vocal separator::${String(error instanceof Error ? error.message : error).replace(/\r?\n/g, " | ")}`);
  process.exit(1);
});
