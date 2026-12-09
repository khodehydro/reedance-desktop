/**
 * Neural vocal separation for the song lyric sync (Studio 1.0.37).
 *
 * The 1.0.36 DSP isolation (shared/vocalIsolation.ts: stereo centre + HPSS +
 * vocal band) was not clean enough on real songs, so the studio now runs a
 * real separation network before whisper:
 *
 *   - engine: stems.cpp `stems-split` (C++/ggml, no Python, MIT), the
 *     Windows x64 "core" runtime of a pinned release, shipped in the installer
 *     under resources/stems (scripts/fetch-stems.mjs);
 *   - model:  Kimberley Jensen's Mel-Band RoFormer vocal model (MIT, vocal SDR
 *     about 11 dB on the MVSep multisong set, Demucs v4 ft is about 8.4), in
 *     stems.cpp's GGUF F16 form (457 MB), downloaded once on demand from a
 *     pinned Hugging Face revision and verified against its SHA-256.
 *
 * Everything runs on the CPU of the computer; no audio leaves it.
 */

/** Pinned stems.cpp release; mirrored in scripts/fetch-stems.mjs. */
export const SEPARATOR_ENGINE_BUILD = "v0.1.10";

export type SeparatorModelId = "roformer-kim";

export interface SeparatorModelSpec {
  id: SeparatorModelId;
  fileName: string;
  url: string;
  sha256: string;
  bytes: number;
  labelFa: string;
  labelEn: string;
  /** Upstream model and licence, shown next to the download. */
  creditEn: string;
}

const KIM_REVISION = "c94578e0fc8b280270cdb47e7e4822d6c76e1331";

export const SEPARATOR_MODEL: SeparatorModelSpec = {
  id: "roformer-kim",
  fileName: "mel_band_roformer_kim-0.2B-v1.0-F16.gguf",
  url: `https://huggingface.co/thepatch/mel-band-roformer-kim-GGUF/resolve/${KIM_REVISION}/mel_band_roformer_kim-0.2B-v1.0-F16.gguf`,
  sha256: "096e097b66367654c9b909979a55cf873a7a4d784f4599d4754ff420492ee139",
  bytes: 456987072,
  labelFa: "جداساز هوش مصنوعی Mel-Band RoFormer",
  labelEn: "Mel-Band RoFormer AI separator",
  creditEn: "Mel-Band RoFormer vocal model by Kimberley Jensen (MIT), stems.cpp GGUF",
};

/**
 * `fast`: 20 % chunk overlap, the least that still cross-fades the model's
 * 10 % chunk fades fully; about 1.6× faster than `full` (the checkpoint's own
 * 50 %). For whisper the difference is inaudible; `full` is for a cleaner
 * preview.
 */
export type SeparatorQuality = "fast" | "full";

export function separatorOverlap(quality: SeparatorQuality): number {
  return quality === "full" ? 0.5 : 0.2;
}

export function isSeparatorQuality(value: unknown): value is SeparatorQuality {
  return value === "fast" || value === "full";
}

/** Tag of the separated vocal in the recognition cache (`<sha>.<model>.<lang>.vocals-<tag>.words.json`). */
export function separatorVocalTag(quality: SeparatorQuality): string {
  return `${SEPARATOR_MODEL.id}-${quality}`;
}

/** Command line of stems-split: only the vocal stem is written. Paths are relative and ASCII-only (see main/separator.ts). */
export function stemsSplitArgs(input: { model: string; wav: string; out: string; quality: SeparatorQuality; threads?: number }): string[] {
  const args = [
    "-m", input.model,
    "-i", input.wav,
    "-o", input.out,
    "--stems", "vocals",
    "--overlap", String(separatorOverlap(input.quality)),
  ];
  // Without --threads stems.cpp uses every physical core (it asks Windows for the core topology).
  if (input.threads && input.threads > 0) args.push("--threads", String(Math.floor(input.threads)));
  return args;
}

/**
 * stems-split reports `\r[stems] segment 3/40` on stderr (carriage returns,
 * no newline until the end). Returns 0..100 or null for other lines.
 */
export function parseStemsProgress(line: string): number | null {
  const match = /\[stems\]\s+segment\s+(\d+)\s*\/\s*(\d+)/.exec(line);
  if (!match) return null;
  const done = Number(match[1]);
  const total = Number(match[2]);
  if (!(total > 0)) return null;
  return Math.max(0, Math.min(100, Math.floor((done / total) * 100)));
}

/** Rough seconds left from the elapsed time and the percentage (null until it is meaningful). */
export function remainingSeconds(elapsedMs: number, percent: number): number | null {
  if (percent < 3 || percent >= 100 || elapsedMs < 4000) return null;
  return Math.round(((elapsedMs / percent) * (100 - percent)) / 1000);
}

/** Interleaved 16-bit PCM (any channel count) → WAV bytes. */
export function wavInterleaved(pcm: Int16Array, sampleRate: number, channels: number): Uint8Array {
  const dataBytes = pcm.length * 2;
  const out = new Uint8Array(44 + dataBytes);
  const view = new DataView(out.buffer);
  const ascii = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) out[offset + index] = text.charCodeAt(index);
  };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);
  out.set(new Uint8Array(pcm.buffer, pcm.byteOffset, dataBytes), 44);
  return out;
}

/** Minimal check that bytes are a RIFF/WAVE file (the separated stem read back from disk). */
export function looksLikeWav(bytes: Uint8Array): boolean {
  if (bytes.length < 44) return false;
  const tag = (offset: number): string => String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
  return tag(0) === "RIFF" && tag(8) === "WAVE";
}
