import fs from "node:fs";
import path from "node:path";
import type { AutoSyncModelId, AutoSyncProgressEvent, AutoSyncRunResult, AutoSyncStatus } from "../shared/types";
import { isReeTalkContent } from "../shared/types";
import {
  AUTO_SYNC_MODELS,
  autoSyncModel,
  energyEnvelope,
  proposeStoryTimings,
  whisperLanguage,
  whisperWords,
  type WhisperWord,
} from "../shared/autoSync";
import { storyTimingLines } from "../shared/storyTiming";
import { audit } from "./db";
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
 * Orchestration of the automatic story sync for the IPC layer: model
 * download with progress, recognition of the story narration, alignment to
 * the story lines. The renderer only receives a proposal; it applies it to
 * the timeline as one undoable edit and the normal save path validates it.
 */

let downloadAbort: AbortController | null = null;
let runAbort: AbortController | null = null;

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
    busy: downloadAbort ? "downloading" : transcriptionRunning() || runAbort ? "transcribing" : "idle",
    threads: whisperThreads(),
  };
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
  cancelTranscription();
}

function cacheFile(audioSha: string, modelId: AutoSyncModelId, language: string): string {
  return path.join(whisperHome(), "cache", `${audioSha}.${modelId}.${language}.words.json`);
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
  input: { pcm: Int16Array; sampleRate: number; modelId: AutoSyncModelId; fresh: boolean },
  emit: (event: AutoSyncProgressEvent) => void,
): Promise<AutoSyncRunResult> {
  if (runAbort) throw new Error("an automatic sync is already running");
  const spec = autoSyncModel(input.modelId);
  if (!spec) throw new Error(`unknown model ${input.modelId}`);
  const row = loadProject(projectId);
  const content = readProjectContent(row);
  if (isReeTalkContent(content)) throw new Error("ReeTalk dialogues have no story");
  const media = readMedia(projectId)?.media ?? null;
  if (!media?.storyAudioSha256) throw new Error("add the story audio first / اول صوت داستان را اضافه کنید");
  const lines = storyTimingLines(content).map((line) => ({ id: line.id, text: line.text }));
  if (lines.length === 0) throw new Error("the story has no lines to sync / داستان سطری برای سینک ندارد");
  const language = whisperLanguage(content.targetLanguage);
  const pcmDurationMs = Math.round((input.pcm.length / input.sampleRate) * 1000);
  const durationMs = media.storyAudioDurationMs && media.storyAudioDurationMs > 0 ? media.storyAudioDurationMs : pcmDurationMs;
  const controller = new AbortController();
  runAbort = controller;
  const started = Date.now();
  try {
    emit({ phase: "prepare", percent: 0 });
    const cachePath = cacheFile(media.storyAudioSha256, spec.id, language);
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
      fs.writeFileSync(cachePath, JSON.stringify({ model: spec.id, language, build: WHISPER_BUILD, words }));
    }
    if (controller.signal.aborted) throw new Error("cancelled");
    emit({ phase: "align", percent: 100 });
    const envelope = energyEnvelope(input.pcm, input.sampleRate);
    const proposal = proposeStoryTimings({ lines, words, language, durationMs, envelope });
    const elapsedMs = Date.now() - started;
    audit(projectId, "story-auto-sync", "operator", {
      model: spec.id,
      language,
      cached,
      lines: proposal.lines.length,
      flagged: proposal.flaggedCount,
      matchedRatio: proposal.matchedRatio,
      elapsedMs,
    });
    return { ...proposal, modelId: spec.id, language, cached, elapsedMs, durationMs };
  } finally {
    runAbort = null;
  }
}
