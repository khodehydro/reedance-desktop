import fs from "node:fs";
import path from "node:path";
import type { AutoSyncModelId, AutoSyncProgressEvent, AutoSyncRunResult, AutoSyncSeparateResult, AutoSyncStatus, VocalSeparatorStatus } from "../shared/types";
import { isReeTalkContent } from "../shared/types";
import {
  AUTO_SYNC_MODELS,
  autoSyncModel,
  energyEnvelope,
  proposeTimings,
  type AutoSyncMode,
  whisperLanguage,
  whisperWords,
  type WhisperWord,
} from "../shared/autoSync";
import { storyTimingLines } from "../shared/storyTiming";
import { SEPARATOR_ENGINE_BUILD, SEPARATOR_MODEL, wavInterleaved, type SeparatorQuality } from "../shared/vocalSeparator";
import {
  cancelSeparation,
  deleteSeparatorModel,
  downloadSeparatorModel,
  separateVocals,
  separationRunning,
  separatorModelState,
  separatorThreads,
  stemsBinary,
} from "./separator";
import { audit } from "./db";
import { readClassStore } from "./classStore";
import { readVoicesStore } from "./voicesStore";
import { classTrackOrder } from "../shared/classStore";
import { loadProject, readMedia, readProjectContent } from "./projects";
import {
  WHISPER_BUILD,
  allModelStates,
  cancelTranscription,
  deleteModel,
  downloadModel,
  transcribe,
  transcriptionRunning,
  whisperBinary,
  whisperHome,
  whisperThreads,
} from "./whisper";

/**
 * Orchestration of the automatic sync for the IPC layer: model download with
 * progress, recognition, alignment. What is synced follows from the project:
 *   - song project   → the story narration (`media.storyAudio*`) against the
 *                      story lines (1.0.16);
 *   - ReeTalk project → the dialogue recording (`media.audio*`) against the
 *                      turns (1.0.18), with every turn ending on its speaker;
 *   - song project, target `lyrics` → the song audio (`media.audio*`) against
 *                      the lyric lines (1.0.36); the renderer sends the
 *                      isolated vocal (see shared/vocalIsolation.ts).
 * The renderer only receives a proposal; it applies it to the timeline as one
 * undoable edit and the normal save path validates it.
 */

let downloadAbort: AbortController | null = null;
let runAbort: AbortController | null = null;
let separateAbort: AbortController | null = null;

function separatorStatus(): VocalSeparatorStatus {
  const state = separatorModelState();
  return {
    engineAvailable: stemsBinary() !== null,
    engineBuild: SEPARATOR_ENGINE_BUILD,
    model: {
      id: SEPARATOR_MODEL.id,
      labelFa: SEPARATOR_MODEL.labelFa,
      labelEn: SEPARATOR_MODEL.labelEn,
      creditEn: SEPARATOR_MODEL.creditEn,
      bytes: SEPARATOR_MODEL.bytes,
      downloaded: state.downloaded,
      partialBytes: state.partialBytes,
    },
    threads: separatorThreads(),
  };
}

export function autoSyncStatus(): AutoSyncStatus {
  const states = new Map(allModelStates().map((state) => [state.id, state]));
  return {
    engineAvailable: whisperBinary() !== null,
    engineBuild: WHISPER_BUILD,
    models: AUTO_SYNC_MODELS.map((spec) => {
      const state = states.get(spec.id);
      return {
        id: spec.id,
        labelFa: spec.labelFa,
        labelEn: spec.labelEn,
        bytes: spec.bytes,
        recommended: spec.recommended,
        downloaded: state?.downloaded ?? false,
        partialBytes: state?.partialBytes ?? 0,
      };
    }),
    busy: downloadAbort ? "downloading" : separationRunning() || separateAbort ? "separating" : transcriptionRunning() || runAbort ? "transcribing" : "idle",
    threads: whisperThreads(),
    separator: separatorStatus(),
  };
}

/** Download (or resume) the vocal separator model (1.0.37), same progress events as a whisper model. */
export async function autoSyncSeparatorDownload(emit: (event: AutoSyncProgressEvent) => void): Promise<AutoSyncStatus> {
  if (downloadAbort) throw new Error("a model download is already running");
  const controller = new AbortController();
  downloadAbort = controller;
  try {
    await downloadSeparatorModel(
      (progress) =>
        emit({
          phase: "download",
          percent: progress.totalBytes ? Math.floor((progress.receivedBytes / progress.totalBytes) * 100) : 0,
          receivedBytes: progress.receivedBytes,
          totalBytes: progress.totalBytes,
          bytesPerSecond: progress.bytesPerSecond,
        }),
      controller.signal,
    );
  } finally {
    downloadAbort = null;
  }
  return autoSyncStatus();
}

export function autoSyncSeparatorDelete(): AutoSyncStatus {
  if (downloadAbort || separationRunning()) throw new Error("wait for the running job to finish");
  deleteSeparatorModel();
  return autoSyncStatus();
}

/**
 * Separate the vocal of a song project's audio (1.0.37). The renderer sends
 * the decoded song; the vocal comes back as WAV for the preview and for
 * whisper, and is cached per song audio + quality.
 */
export async function autoSyncSeparate(
  projectId: string,
  input: { pcm: Int16Array; sampleRate: number; channels: 1 | 2; quality: SeparatorQuality; fresh: boolean },
  emit: (event: AutoSyncProgressEvent) => void,
): Promise<AutoSyncSeparateResult> {
  if (separateAbort) throw new Error("a vocal separation is already running");
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (isReeTalkContent(content)) throw new Error("vocal separation is for songs / جداسازی وکال فقط برای آهنگ است");
  const media = readMedia(projectId)?.media ?? null;
  if (!media?.audioSha256) throw new Error("add the song audio first / اول صوت آهنگ را اضافه کنید");
  const controller = new AbortController();
  separateAbort = controller;
  try {
    emit({ phase: "separate", percent: 0 });
    const result = await separateVocals({
      audioSha: media.audioSha256,
      wav: wavInterleaved(input.pcm, input.sampleRate, input.channels),
      quality: input.quality,
      fresh: input.fresh,
      signal: controller.signal,
      onProgress: (percent) => emit({ phase: "separate", percent }),
    });
    emit({ phase: "separate", percent: 100 });
    if (!result.cached) {
      audit(projectId, "vocal-separation", "operator", {
        model: SEPARATOR_MODEL.id,
        engine: SEPARATOR_ENGINE_BUILD,
        quality: input.quality,
        threads: result.threads,
        audioMs: Math.round((input.pcm.length / input.channels / input.sampleRate) * 1000),
        elapsedMs: result.elapsedMs,
      });
    }
    return {
      wav: new Uint8Array(result.wav.buffer, result.wav.byteOffset, result.wav.byteLength),
      cached: result.cached,
      elapsedMs: result.elapsedMs,
      quality: input.quality,
      threads: result.threads,
    };
  } finally {
    separateAbort = null;
  }
}

export async function autoSyncDownload(modelId: AutoSyncModelId, emit: (event: AutoSyncProgressEvent) => void): Promise<AutoSyncStatus> {
  if (downloadAbort) throw new Error("a model download is already running");
  const controller = new AbortController();
  downloadAbort = controller;
  try {
    await downloadModel(
      modelId,
      (progress) =>
        emit({
          phase: "download",
          percent: progress.totalBytes ? Math.floor((progress.receivedBytes / progress.totalBytes) * 100) : 0,
          receivedBytes: progress.receivedBytes,
          totalBytes: progress.totalBytes,
          bytesPerSecond: progress.bytesPerSecond,
        }),
      controller.signal,
    );
  } finally {
    downloadAbort = null;
  }
  return autoSyncStatus();
}

export function autoSyncDelete(modelId: AutoSyncModelId): AutoSyncStatus {
  if (downloadAbort || transcriptionRunning()) throw new Error("wait for the running job to finish");
  deleteModel(modelId);
  return autoSyncStatus();
}

export function autoSyncCancel(): void {
  downloadAbort?.abort();
  runAbort?.abort();
  separateAbort?.abort();
  cancelTranscription();
  cancelSeparation();
}

/** Recognition cache; a separated vocal is cached apart per isolation (`.vocals` = 1.0.36 DSP, `.vocals-<tag>` = separator). */
export function recognitionCacheFile(audioSha: string, modelId: AutoSyncModelId, language: string, vocals = false, vocalSource?: string): string {
  const suffix = vocals ? (vocalSource ? `.vocals-${vocalSource}` : ".vocals") : "";
  return path.join(whisperHome(), "cache", `${audioSha}.${modelId}.${language}${suffix}.words.json`);
}

function readCache(file: string): WhisperWord[] | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { words?: WhisperWord[] };
    return Array.isArray(parsed.words) ? parsed.words : null;
  } catch {
    return null;
  }
}

export async function autoSyncRun(
  projectId: string,
  input: {
    pcm: Int16Array;
    sampleRate: number;
    modelId: AutoSyncModelId;
    fresh: boolean;
    target?: "story" | "lyrics" | "class-teacher" | "class-model" | "voices";
    vocals?: boolean;
    vocalSource?: string;
  },
  emit: (event: AutoSyncProgressEvent) => void,
): Promise<AutoSyncRunResult> {
  if (runAbort) throw new Error("an automatic sync is already running");
  const spec = autoSyncModel(input.modelId);
  if (!spec) throw new Error(`unknown model ${input.modelId}`);
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  const media = readMedia(projectId)?.media ?? null;
  const pcmDurationMs = Math.round((input.pcm.length / input.sampleRate) * 1000);
  let mode: AutoSyncMode;
  let audioSha: string;
  let declaredMs: number | undefined;
  let lines: { id: string; text: string }[];
  let classLanguage: string | undefined;
  if (isReeTalkContent(content)) {
    mode = "dialogue";
    if (!media?.audioSha256) throw new Error("add the dialogue audio first / اول صوت مکالمه را اضافه کنید");
    audioSha = media.audioSha256;
    declaredMs = media.durationMs;
    lines = content.turns.filter((turn) => turn.text.trim()).map((turn) => ({ id: turn.id, text: turn.text }));
    if (lines.length === 0) throw new Error("the dialogue has no turns to sync / مکالمه نوبتی برای سینک ندارد");
  } else if (input.target === "class-teacher" || input.target === "class-model") {
    // Song class (1.0.46): the recording of one track, in its recording order.
    mode = "story";
    const track = input.target === "class-teacher" ? "teacher" : "model";
    if (!content.class) throw new Error("this project has no class / این پروژه کلاس ندارد");
    const audio = readClassStore(projectId).tracks[track];
    if (!audio) throw new Error("add the class audio first / اول صدای کلاس را اضافه کنید");
    audioSha = audio.sha256;
    declaredMs = audio.durationMs;
    lines = classTrackOrder(content.class, track).map((segment) => ({ id: segment.id, text: segment.text }));
    if (lines.length === 0) throw new Error("the class has no segments for this track / کلاس برای این صدا تکه‌ای ندارد");
    classLanguage = track === "teacher" ? "fa" : content.targetLanguage;
  } else if (input.target === "voices") {
    // Teacher voices (1.0.48): the single recording; every box script is one "line" (only box start/end are used).
    mode = "story";
    if (!content.voices) throw new Error("this project has no voices / این پروژه ویس ندارد");
    const source = readVoicesStore(projectId).source;
    if (!source) throw new Error("add the single recording first / اول فایل یکجای صدا را اضافه کنید");
    audioSha = source.sha256;
    declaredMs = source.durationMs;
    const missing = content.voices.boxes.filter((box) => !box.scriptFa?.trim()).map((box) => box.id);
    if (missing.length)
      throw new Error(`Whisper needs the teacher text of every box; missing: ${missing.join(", ")} / Whisper متن معلم همهٔ باکس‌ها را لازم دارد`);
    lines = content.voices.boxes.map((box) => ({ id: box.id, text: box.scriptFa!.trim() }));
    classLanguage = "fa";
  } else if (input.target === "lyrics") {
    mode = "lyrics";
    if (!media?.audioSha256) throw new Error("add the song audio first / اول صوت آهنگ را اضافه کنید");
    audioSha = media.audioSha256;
    declaredMs = media.durationMs;
    // Every lyric line keeps its slot (also the empty ones would break the order), so only empty text is skipped.
    lines = content.lyrics.filter((line) => line.text.trim()).map((line) => ({ id: line.id, text: line.text }));
    if (lines.length === 0) throw new Error("the song has no lyric lines to sync / آهنگ سطری برای سینک ندارد");
  } else {
    mode = "story";
    if (!media?.storyAudioSha256) throw new Error("add the story audio first / اول صوت داستان را اضافه کنید");
    audioSha = media.storyAudioSha256;
    declaredMs = media.storyAudioDurationMs;
    lines = storyTimingLines(content).map((line) => ({ id: line.id, text: line.text }));
    if (lines.length === 0) throw new Error("the story has no lines to sync / داستان سطری برای سینک ندارد");
  }
  const language = whisperLanguage(classLanguage ?? content.targetLanguage);
  const durationMs = declaredMs && declaredMs > 0 ? declaredMs : pcmDurationMs;
  const controller = new AbortController();
  runAbort = controller;
  const started = Date.now();
  try {
    emit({ phase: "prepare", percent: 0 });
    const vocals = mode === "lyrics" && input.vocals === true;
    const vocalSource = vocals ? input.vocalSource : undefined;
    const cachePath = recognitionCacheFile(audioSha, spec.id, language, vocals, vocalSource);
    let words = input.fresh ? null : readCache(cachePath);
    const cached = words !== null;
    if (!words) {
      emit({ phase: "transcribe", percent: 0 });
      const result = await transcribe({
        pcm: input.pcm,
        sampleRate: input.sampleRate,
        language,
        modelId: spec.id,
        signal: controller.signal,
        onProgress: (percent) => emit({ phase: "transcribe", percent }),
      });
      words = whisperWords(result.json);
      fs.mkdirSync(path.dirname(cachePath), { recursive: true });
      fs.writeFileSync(cachePath, JSON.stringify({ model: spec.id, language, build: WHISPER_BUILD, vocals, vocalSource: vocalSource ?? null, words }));
    }
    if (controller.signal.aborted) throw new Error("cancelled");
    emit({ phase: "align", percent: 100 });
    const envelope = energyEnvelope(input.pcm, input.sampleRate);
    const proposal = proposeTimings({ lines, words, language, durationMs, envelope, mode });
    const elapsedMs = Date.now() - started;
    audit(
      projectId,
      input.target === "voices"
        ? "voices-auto-sync"
        : classLanguage
          ? "class-auto-sync"
          : mode === "dialogue"
            ? "reetalk-auto-sync"
            : mode === "lyrics"
              ? "lyrics-auto-sync"
              : "story-auto-sync",
      "operator",
      {
        ...(input.target?.startsWith("class-") || input.target === "voices" ? { target: input.target } : {}),
        mode,
        vocals,
        vocalSource: vocalSource ?? (vocals ? "dsp" : null),
        model: spec.id,
        language,
        cached,
        lines: proposal.lines.length,
        flagged: proposal.flaggedCount,
        matchedRatio: proposal.matchedRatio,
        elapsedMs,
      },
    );
    return { ...proposal, mode, modelId: spec.id, language, cached, elapsedMs, durationMs };
  } finally {
    runAbort = null;
  }
}
