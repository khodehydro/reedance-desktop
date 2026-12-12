/**
 * Gemini speech generation (Studio 1.0.20).
 *
 * Pure, process-independent part of the feature: the model and voice
 * catalogue, the studio's automatic voice choice, how a dialogue or story is
 * split into requests, and how per-line clips are laid out on one audio track
 * with exact turn/line timings. The network, the key and the MP3 encoder live
 * in `src/main/tts.ts`.
 */

export const TTS_MODELS = [
  {
    id: "gemini-3.8-flash-tts",
    label: "Gemini 3.8 Flash TTS",
    fa: "بهترین کیفیت و اجرای طبیعی‌تر",
    en: "Best fidelity and most natural acting",
  },
  {
    id: "gemini-3.8-flash-lite-tts",
    label: "Gemini 3.8 Flash-Lite TTS",
    fa: "سریع‌تر و ارزان‌تر",
    en: "Faster and cheaper",
  },
] as const;

export type TtsModelId = (typeof TTS_MODELS)[number]["id"];
export const DEFAULT_TTS_MODEL: TtsModelId = "gemini-3.8-flash-tts";

export function isTtsModel(value: unknown): value is TtsModelId {
  return typeof value === "string" && TTS_MODELS.some((model) => model.id === value);
}

export type TtsGender = "man" | "woman";

/**
 * The six studio voices: three masculine and three feminine prebuilt Gemini
 * voices. Prebuilt voices are the only kind the two-speaker request accepts,
 * and they speak every target language of the studio.
 */
export const TTS_VOICES = [
  { name: "Puck", gender: "man", fa: "شاد و پرانرژی", en: "Upbeat" },
  { name: "Charon", gender: "man", fa: "روشن و آگاه", en: "Informative" },
  { name: "Achird", gender: "man", fa: "صمیمی و دوستانه", en: "Friendly" },
  { name: "Kore", gender: "woman", fa: "محکم و واضح", en: "Firm" },
  { name: "Aoede", gender: "woman", fa: "سبک و روان", en: "Breezy" },
  { name: "Sulafat", gender: "woman", fa: "گرم و دلنشین", en: "Warm" },
] as const satisfies readonly { name: string; gender: TtsGender; fa: string; en: string }[];

export type TtsVoiceName = (typeof TTS_VOICES)[number]["name"];

export function isTtsVoice(value: unknown): value is TtsVoiceName {
  return typeof value === "string" && TTS_VOICES.some((voice) => voice.name === value);
}

export function voiceGender(name: TtsVoiceName): TtsGender {
  return TTS_VOICES.find((voice) => voice.name === name)?.gender ?? "woman";
}

export function voicesOf(gender: TtsGender): TtsVoiceName[] {
  return TTS_VOICES.filter((voice) => voice.gender === gender).map((voice) => voice.name);
}

/** Small stable string hash (FNV-1a) so the same project always gets the same voices. */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Automatic casting: every speaker gets a voice of their own gender, two
 * speakers of the same gender never share a voice, and the choice is stable
 * per project (seeded by the dialogue/song id) while different projects use
 * different voices.
 */
export function autoVoices(seed: string, genders: readonly TtsGender[]): TtsVoiceName[] {
  const used: Record<TtsGender, number> = { man: 0, woman: 0 };
  return genders.map((gender) => {
    const pool = voicesOf(gender);
    const pick = pool[(seedOf(`${gender}:${seed}`) + used[gender]) % pool.length];
    used[gender] += 1;
    return pick;
  });
}

/** Story narrator: one of the six voices, stable per song. */
export function narratorVoice(seed: string): TtsVoiceName {
  return TTS_VOICES[seedOf(`narrator:${seed}`) % TTS_VOICES.length].name;
}

/**
 * "together": the whole dialogue/story in as few requests as possible (the
 * most natural flow and the lightest on the free quota); the timeline is then
 * synced with Whisper. "per-line": one request per turn/line, joined with
 * fixed pauses — every timing is exact from the start, no Whisper needed.
 */
export type TtsMode = "together" | "per-line";
export type TtsPace = "natural" | "slow";
export type TtsTarget = "dialogue" | "story";

export function paceStyle(pace: TtsPace): string {
  return pace === "slow" ? "speaking a little slowly and very clearly, for language learners" : "";
}

/** A line of the script: a ReeTalk turn or a story line. */
export interface TtsLine {
  id: string;
  text: string;
  /** Speaker id (dialogue) — the narrator for a story. */
  speaker: string;
  /** Story only: index of the page, so a page break gets a longer pause. */
  page?: number;
}

/**
 * Text sent to the model. `<…>` and `|…|` are vocal-tag / backchannel syntax
 * for Gemini TTS, so they are removed from the transcript — the published
 * text in dialogue.json / lesson.json is never changed.
 */
export function ttsText(text: string): string {
  return text.replace(/[<>|]/g, " ").replace(/\s+/g, " ").trim();
}

/** Per request character budget in "together" mode (~3–4 minutes of speech). */
export const TTS_CHUNK_CHARS = 2400;

/** Split lines into consecutive groups of at most `maxChars` characters (a line is never split). */
export function chunkLines<T extends { text: string }>(lines: readonly T[], maxChars = TTS_CHUNK_CHARS): T[][] {
  const groups: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const line of lines) {
    const length = ttsText(line.text).length + 1;
    if (current.length > 0 && size + length > maxChars) {
      groups.push(current);
      current = [];
      size = 0;
    }
    current.push(line);
    size += length;
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

export function ttsRequestCount(lines: readonly { text: string }[], mode: TtsMode): number {
  const spoken = lines.filter((line) => ttsText(line.text).length > 0);
  return mode === "per-line" ? spoken.length : chunkLines(spoken).length;
}

/** Output format of the generated audio: MP3, 128 kbps, mono, Gemini's native 24 kHz. */
export const TTS_SAMPLE_RATE = 24_000;
export const TTS_MP3_KBPS = 128;
/**
 * Encoder delay of the MP3 stream in samples (LAME: 576 + 529 decoder delay).
 * Decoders without gapless info play the audio this much later, so exact
 * per-line timings are shifted by it.
 */
export const MP3_ENCODER_DELAY = 1105;

/** Pauses used in "per-line" mode, in milliseconds. */
export const TTS_GAPS = {
  leadIn: 300,
  turn: 450,
  line: 380,
  page: 800,
  tail: 600,
} as const;

export interface LaidOutClip {
  id: string;
  /** Sample offset of the clip inside the joined track. */
  offset: number;
  samples: number;
}

export interface LaidOutMark {
  lineId: string;
  startMs: number;
  endMs: number;
}

/**
 * Join clips with pauses and return each line's exact interval in the final
 * MP3 (encoder delay included). Pause before a clip: lead-in for the first,
 * a page pause on a story page change, otherwise the turn/line pause.
 */
export function layoutClips(
  clips: readonly { id: string; samples: number; page?: number }[],
  target: TtsTarget,
  sampleRate = TTS_SAMPLE_RATE,
): { clips: LaidOutClip[]; marks: LaidOutMark[]; totalSamples: number } {
  const ms = (value: number): number => Math.round((value * sampleRate) / 1000);
  const laid: LaidOutClip[] = [];
  const marks: LaidOutMark[] = [];
  let cursor = 0;
  clips.forEach((clip, index) => {
    const previous = clips[index - 1];
    const pause =
      index === 0
        ? TTS_GAPS.leadIn
        : target === "story" && previous && previous.page !== clip.page
          ? TTS_GAPS.page
          : target === "story"
            ? TTS_GAPS.line
            : TTS_GAPS.turn;
    cursor += ms(pause);
    laid.push({ id: clip.id, offset: cursor, samples: clip.samples });
    const startMs = Math.round(((cursor + MP3_ENCODER_DELAY) * 1000) / sampleRate);
    const endMs = Math.max(startMs + 1, Math.round(((cursor + clip.samples + MP3_ENCODER_DELAY) * 1000) / sampleRate));
    marks.push({ lineId: clip.id, startMs, endMs });
    cursor += clip.samples;
  });
  cursor += ms(TTS_GAPS.tail);
  return { clips: laid, marks, totalSamples: cursor };
}

/* ------------------------------------------------------------------ */
/* IPC payloads                                                         */
/* ------------------------------------------------------------------ */

/**
 * API keys: any number per kind (1.0.22; ten fixed slots in 1.0.21). When the
 * key in use runs out of quota the next one takes over.
 *  - "tts": speech generation (works on the free tier).
 *  - "image": ReeTalk cover illustrations (Gemini image models need billing).
 */
export type ApiKeyKind = "tts" | "image";

export function isApiKeyKind(value: unknown): value is ApiKeyKind {
  return value === "tts" || value === "image";
}

/** Upper bound of the internal key id (not a limit on how many keys can be added). */
export const KEY_SLOT_MAX = 999_999;

export interface TtsKeySlot {
  /** Stable internal id of the key (its list position is shown to the operator). */
  slot: number;
  configured: boolean;
  /** Last four characters, to recognise which key is stored. */
  last4: string | null;
  /** Protected by the OS (Windows DPAPI via safeStorage). */
  encrypted: boolean;
  /** ISO time until which the daily quota of this key is used up. */
  exhaustedUntil: string | null;
  /** The key was rejected by Google (invalid / revoked). */
  invalid: string | null;
  /** Last time a request with this key succeeded. */
  lastOkAt: string | null;
}
export type ApiKeySlot = TtsKeySlot;

/** The stored keys of one kind (no key material). */
export interface KeyListStatus {
  kind: ApiKeyKind;
  /** At least one key is stored. Keys never leave the main process. */
  configured: boolean;
  /** Only stored keys, in order. */
  keys: TtsKeySlot[];
  /** Key used first for the next request (the last one that worked). */
  activeSlot: number | null;
}

export interface TtsStatus extends KeyListStatus {
  model: TtsModelId;
}

/** Result of "add keys": several keys can be pasted at once. */
export interface KeyAddResult {
  status: KeyListStatus;
  added: number;
  /** Already stored in this list. */
  duplicates: number;
  /** Did not look like a Google AI Studio key. */
  invalid: number;
}

export interface TtsTestResult {
  /** Key that was tested. */
  slot?: number;
  ok: boolean;
  /** HTTP status of the check (0 = no connection). */
  status: number;
  model: string;
  /** The selected model is listed for this key. */
  modelAvailable: boolean;
  /** Every model of this kind (TTS / image) the key can use. */
  models: string[];
  latencyMs: number;
  message: string;
}
export type KeyTestResult = TtsTestResult;

/** What the generate dialog shows before anything is sent. */
export interface TtsPlan {
  target: TtsTarget;
  speakers: { id: string; name: string; gender: TtsGender }[];
  /** The studio's automatic choice (stable per project). */
  voices: Record<string, TtsVoiceName>;
  lines: number;
  characters: number;
  /** Requests needed per mode (cached clips are not subtracted). */
  requests: Record<TtsMode, number>;
  /** Rough length of the result. */
  estimatedSeconds: number;
  /** The slot already holds audio that would be replaced. */
  replaces: boolean;
  /** Timings that would be replaced. */
  existingMarks: number;
}

/** ~14 characters of English per second at a natural learner-friendly pace. */
export function estimateSeconds(characters: number, lines: number, pace: TtsPace = "natural"): number {
  const speech = characters / (pace === "slow" ? 11 : 14);
  return Math.round(speech + lines * 0.45);
}

export interface TtsGenerateInput {
  target: TtsTarget;
  mode: TtsMode;
  pace: TtsPace;
  /** Voice per speaker id (dialogue) or `{ narrator }` (story). */
  voices: Record<string, TtsVoiceName>;
}

export type TtsPhase = "prepare" | "request" | "wait" | "switch" | "encode" | "save";

export interface TtsProgressEvent {
  phase: TtsPhase;
  /** Requests finished (or served from the cache) so far. */
  done: number;
  total: number;
  /** "wait": seconds until the next attempt after a rate limit. */
  waitSeconds?: number;
  /** Line being generated ("per-line") or first line of the chunk. */
  lineId?: string;
  /** Key slot in use (0-based). */
  keySlot?: number;
  /** "switch": the slot that ran out and why. */
  fromSlot?: number;
  reason?: "daily" | "rate" | "invalid" | "denied";
}

export interface TtsGenerateResult {
  target: TtsTarget;
  mode: TtsMode;
  model: TtsModelId;
  requests: number;
  /** Clips reused from the local cache (no quota used). */
  cached: number;
  durationMs: number;
  bytes: number;
  /** "per-line": every turn/line already has its exact timing. */
  timed: boolean;
  voices: Record<string, TtsVoiceName>;
  /** Key slots that produced audio in this run. */
  keySlots: number[];
  /** How many times another key took over. */
  keySwitches: number;
}

export interface Mp3ConvertResult {
  kind: "audio" | "story-audio";
  beforeBytes: number;
  afterBytes: number;
  durationMs: number;
  /** Timings kept (shifted by the encoder delay). */
  keptMarks: number;
}

/* ------------------------------------------------------------------ */
/* Song class (1.0.46): one recording per track                         */
/* ------------------------------------------------------------------ */

/** Class recordings: mono 24 kHz, 64 kbps (speech only, half the size of the dialogue audio). */
export const CLASS_MP3_KBPS = 64;
/** Pause between two class chunks inside one recording. */
export const CLASS_CHUNK_GAP_MS = 700;

export type ClassVoiceSlot = "teacher" | "modelA" | "modelB";

/** A voice of `gender` for `slot`: keeps the current one if it fits, never the voice of another slot of the same request. */
export function classVoiceForGender(gender: TtsGender, slot: ClassVoiceSlot, chosen: Partial<Record<ClassVoiceSlot, TtsVoiceName>>): TtsVoiceName {
  const current = chosen[slot];
  if (current && voiceGender(current) === gender) return current;
  const taken = new Set(
    Object.entries(chosen)
      .filter(([other]) => other !== slot)
      .map(([, voice]) => voice),
  );
  const options = voicesOf(gender);
  return options.find((voice) => !taken.has(voice)) ?? options[0];
}

export interface ClassTtsPlan {
  track: "teacher" | "model";
  segments: number;
  characters: number;
  requests: number;
  /** Requests already in the local cache (no quota). */
  cachedRequests: number;
  estimatedSeconds: number;
  /** Automatic voices (stable per song) and the stored choice. */
  voices: Partial<Record<ClassVoiceSlot, TtsVoiceName>>;
  genders: Partial<Record<ClassVoiceSlot, TtsGender>>;
  twoSpeakers: boolean;
  replaces: boolean;
}

export interface ClassTtsInput {
  track: "teacher" | "model";
  voices: Partial<Record<ClassVoiceSlot, TtsVoiceName>>;
}

export interface ClassTtsResult {
  track: "teacher" | "model";
  model: TtsModelId;
  requests: number;
  cached: number;
  durationMs: number;
  bytes: number;
  /** Segments that got a first timing from the pauses (Whisper refines them). */
  timed: number;
  lowConfidence: number;
  voices: Partial<Record<ClassVoiceSlot, TtsVoiceName>>;
  keySlots: number[];
  keySwitches: number;
  /** Far shorter than the text needs: Gemini probably stopped early; check the last segments before syncing. */
  suspectShort: boolean;
}

/* ---- Teacher voices (1.0.48): every box script in ONE Gemini request ---- */

export interface VoicesTtsPlan {
  boxes: number;
  characters: number;
  /** Always 1: the whole text is one request. */
  requests: number;
  cachedRequests: number;
  estimatedSeconds: number;
  gender: TtsGender;
  /** Automatic voice for the teacher gender (stable per song) or the stored choice. */
  voice: TtsVoiceName;
  /** Boxes without scriptFa: generation needs a script for every box. */
  missingScripts: string[];
  /** A recording already exists (generation replaces it and every cut box file). */
  replaces: boolean;
}

export interface VoicesTtsInput {
  voice?: TtsVoiceName;
}

export interface VoicesTtsResult {
  model: TtsModelId;
  requests: number;
  cached: number;
  durationMs: number;
  bytes: number;
  voice: TtsVoiceName;
  /** Boxes cut into their own file. */
  boxes: number;
  /** Boxes whose boundary was a guess (no clear two-second pause). */
  lowConfidence: number;
  keySlots: number[];
  keySwitches: number;
  /** Far shorter than the text needs: Gemini probably stopped early; listen to the last box. */
  suspectShort: boolean;
}
