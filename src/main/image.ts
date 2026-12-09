/**
 * ReeTalk cover illustrations with Gemini image models (Studio 1.0.22) —
 * main process only, no Electron import (runs under plain Node in the tests).
 *
 * 1. Scene: a free text model reads the dialogue and writes the "Scene"
 *    paragraph (only the two speakers, a venue only if the dialogue
 *    establishes one). The operator can edit it before anything is paid for.
 * 2. Image: the house-style prompt is sent to the image model (16:9), the
 *    result is cut to the exact 5:3 cover and saved in the dialogue's
 *    package folder (`generated-covers/`, 1.0.23).
 * 3. Apply: the operator looks at the candidate and attaches it as the cover
 *    (or generates another one); `cover.jpg` in the package folder follows.
 * Image and scene requests rotate over the image keys like speech does.
 */
import fs from "node:fs";
import path from "node:path";
import {
  COVER_ASPECT,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_IMAGE_SIZE,
  GENERATED_COVERS,
  REQUEST_ASPECT,
  SCENE_MAX_CHARS,
  SCENE_TEXT_MODEL,
  buildCoverPrompt,
  cleanScene,
  fallbackScene,
  imagePrice,
  isImageModel,
  isImageSize,
  sizeFor,
  type CoverCandidate,
  type CoverCastMember,
  type CoverPlan,
  type CoverSceneResult,
  type ImageModelId,
  type ImageProgressEvent,
  type ImageSize,
} from "../shared/image";
import { isReeTalkContent, type MediaInfo, type ReetalkDraft } from "../shared/types";
import { audit, flushNow, getSetting, setSetting } from "./db";
import { cropToRatio } from "./imageCodec";
import { COVER_LIMITS, COVER_MAX_BYTES, importCover, writePackageCover } from "./media";
import { packageDirFor, studioRoot, writeFileAtomic } from "./paths";
import { loadProject, readMedia, readProjectContent, saveMedia } from "./projects";
import { getSettings } from "./settings";
import { KeyRing, TtsError, postJson, withKeyRing, type JsonObject, type RetryEvents, type TtsTransport } from "./tts";
import { sha256Hex } from "./util";

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

const MODEL_SETTING = "image.model";
const SIZE_SETTING = "image.size";
const sceneSetting = (projectId: string): string => `image.scene:${projectId}`;

export function imageModel(): ImageModelId {
  const value = getSetting(MODEL_SETTING);
  return isImageModel(value) ? value : DEFAULT_IMAGE_MODEL;
}

export function imageSize(): ImageSize {
  const value = getSetting(SIZE_SETTING);
  return isImageSize(value) ? value : DEFAULT_IMAGE_SIZE;
}

export function setImageOptions(options: { model?: ImageModelId; size?: ImageSize }): void {
  if (options.model) setSetting(MODEL_SETTING, options.model);
  if (options.size) setSetting(SIZE_SETTING, options.size);
  flushNow();
}

export function savedScene(projectId: string): string | null {
  const value = getSetting(sceneSetting(projectId));
  return value && value.trim() ? value : null;
}

export function saveScene(projectId: string, scene: string): void {
  setSetting(sceneSetting(projectId), cleanScene(scene).slice(0, SCENE_MAX_CHARS));
  flushNow();
}

/* ------------------------------------------------------------------ */
/* Dialogue → cast and brief                                            */
/* ------------------------------------------------------------------ */

function dialogueOf(projectId: string): ReetalkDraft {
  const content = readProjectContent(loadProject(projectId));
  if (!isReeTalkContent(content)) throw new Error("cover images are made for ReeTalk dialogues / ساخت تصویر فقط برای گفت‌وگوهای ReeTalk است");
  return content as ReetalkDraft;
}

export function castOf(dialogue: ReetalkDraft): CoverCastMember[] {
  return dialogue.speakers.slice(0, 2).map((speaker) => ({ name: speaker.name, gender: speaker.gender }));
}

export function planCover(projectId: string): CoverPlan {
  const dialogue = dialogueOf(projectId);
  const cast = castOf(dialogue);
  const media = readMedia(projectId)?.media ?? null;
  const saved = savedScene(projectId);
  return {
    title: dialogue.title.en || dialogue.title.fa,
    cast,
    scene: saved ?? fallbackScene(cast, dialogue.title.en),
    sceneSaved: saved !== null,
    hasCover: !!media?.coverPath,
    hasAudio: !!media,
    packageDir: packageDir(projectId),
  };
}

/** What the text model reads: title, goal, speakers and the transcript (trimmed to a sane size). */
export function dialogueBrief(dialogue: ReetalkDraft, maxChars = 9000): string {
  const names = new Map(dialogue.speakers.map((speaker) => [speaker.id, speaker.name]));
  const head = [
    `Title: ${dialogue.title.en}`,
    `Goal of the lesson: ${dialogue.objective.en}`,
    `Speakers: ${dialogue.speakers.map((speaker) => `${speaker.name} (${speaker.gender})`).join(", ")}`,
    "Transcript:",
  ].join("\n");
  const lines: string[] = [];
  let size = head.length;
  for (const turn of dialogue.turns) {
    const line = `${names.get(turn.speakerId) ?? turn.speakerId}: ${turn.text.replace(/\s+/g, " ").trim()}`;
    if (size + line.length + 1 > maxChars) {
      lines.push("…");
      break;
    }
    lines.push(line);
    size += line.length + 1;
  }
  return `${head}\n${lines.join("\n")}`;
}

export const SCENE_INSTRUCTIONS = [
  "You write the \"Scene\" paragraph of an illustration prompt for the cover of a short language-learning dialogue between exactly two speakers.",
  "Rules:",
  "- In 2 to 4 concrete English sentences, describe what the two speakers are visibly doing together at the dialogue's central moment, their body language and their facial expressions.",
  "- Name a concrete venue only if the dialogue clearly establishes where both speakers physically are right now. If it does not (for example a phone call, a chat, or no place is mentioned), end with exactly this text: " +
    "\"The current venue and contact channel are not established. Use a neutral abstract background, with no identifiable cafe, school, home, park, or institutional room. The two figures represent the speaking roles without asserting a physical meeting.\"",
  "- Only the two speakers appear. Never show people who are only talked about, remembered events, or future plans as part of the scene.",
  "- If an object that normally carries writing appears (menu, phone, sign, book, ticket, screen), say that it shows no readable text and is a purely visual, abstract graphic prop.",
  "- Refer to the speakers by name. Do not describe the art style, colors, framing, or aspect ratio, and add no text overlays.",
  "- Output only the paragraph itself, without a heading, quotes, or the word \"Scene:\".",
].join("\n");

export function sceneRequest(brief: string, thinking: boolean): JsonObject {
  return {
    systemInstruction: { parts: [{ text: SCENE_INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ text: brief }] }],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 4096,
      ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
    },
  };
}

export function textFromResponse(json: unknown): string {
  const root = json as JsonObject;
  const candidate = ((root.candidates as JsonObject[] | undefined) ?? [])[0];
  const parts = (((candidate?.content as JsonObject | undefined)?.parts as JsonObject[] | undefined) ?? []).filter((part) => !part.thought);
  const text = parts.map((part) => (typeof part.text === "string" ? part.text : "")).join("").trim();
  if (!text) {
    const blocked = (root.promptFeedback as JsonObject | undefined)?.blockReason ?? candidate?.finishReason;
    throw new TtsError(`The text model returned no scene${blocked ? ` (${String(blocked)})` : ""} / مدل متنی صحنه‌ای ننوشت`, 502, !blocked);
  }
  return text;
}

const unknownFieldIn = (error: unknown, pattern: RegExp): boolean =>
  error instanceof TtsError && error.status === 400 && /unknown name|invalid json payload|cannot find field|unknown field|not supported|invalid argument/i.test(error.message) && pattern.test(error.message);

/**
 * Write the scene with the free text model. `rings` are tried in order
 * (image keys first, then the speech keys): the text model works on the free
 * tier, so a speech key is a fine fallback.
 */
export async function writeScene(
  dialogue: ReetalkDraft,
  rings: KeyRing[],
  transport: TtsTransport,
  events: RetryEvents = {},
  signal?: AbortSignal,
  model = SCENE_TEXT_MODEL,
): Promise<CoverSceneResult> {
  const brief = dialogueBrief(dialogue);
  let lastError: unknown = new Error("add an API key in Settings first / اول در تنظیمات کلید API وارد کنید");
  for (const ring of rings) {
    const used: { slot: number | null } = { slot: null };
    try {
      const text = await withKeyRing(
        transport,
        ring,
        async (key) => {
          used.slot = key.slot;
          try {
            return textFromResponse(await postJson(transport, key.key, model, sceneRequest(brief, true), signal, 120_000));
          } catch (error) {
            if (!unknownFieldIn(error, /thinking/i)) throw error;
            return textFromResponse(await postJson(transport, key.key, model, sceneRequest(brief, false), signal, 120_000));
          }
        },
        events,
        signal,
      );
      return { scene: cleanScene(text).slice(0, SCENE_MAX_CHARS), model, keySlot: used.slot };
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

/* ------------------------------------------------------------------ */
/* Image request                                                        */
/* ------------------------------------------------------------------ */

export interface ImageRequestForm {
  /** Send `imageConfig.imageSize` (dropped if the model rejects it). */
  withSize: boolean;
  /** `["IMAGE"]`, or `["TEXT","IMAGE"]` for models that insist on text too. */
  imageOnly: boolean;
}

export function imageRequest(prompt: string, size: ImageSize, form: ImageRequestForm = { withSize: true, imageOnly: true }): JsonObject {
  return {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: form.imageOnly ? ["IMAGE"] : ["TEXT", "IMAGE"],
      imageConfig: { aspectRatio: REQUEST_ASPECT, ...(form.withSize ? { imageSize: size } : {}) },
    },
  };
}

const BLOCK_REASONS = /SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/i;

/** The final image of the response (interim "thought" images are skipped). */
export function imageFromResponse(json: unknown): { data: Buffer; mimeType: string } {
  const root = json as JsonObject;
  const blocked = (root.promptFeedback as JsonObject | undefined)?.blockReason;
  if (blocked) {
    throw new TtsError(`Google blocked this prompt (${String(blocked)}) / گوگل این درخواست را رد کرد — صحنه را ساده‌تر بنویسید.`, 422);
  }
  const candidate = ((root.candidates as JsonObject[] | undefined) ?? [])[0];
  const parts = ((candidate?.content as JsonObject | undefined)?.parts as JsonObject[] | undefined) ?? [];
  let found: { data: Buffer; mimeType: string } | null = null;
  const texts: string[] = [];
  for (const part of parts) {
    if (part.thought) continue;
    const inline = (part.inlineData ?? part.inline_data) as JsonObject | undefined;
    const data = inline?.data;
    if (typeof data === "string" && data.length > 0) {
      found = { data: Buffer.from(data, "base64"), mimeType: String(inline?.mimeType ?? inline?.mime_type ?? "image/png") };
    } else if (typeof part.text === "string") texts.push(part.text);
  }
  if (found) return found;
  const reason = String(candidate?.finishReason ?? "");
  const said = texts.join(" ").trim().slice(0, 300);
  if (BLOCK_REASONS.test(reason)) {
    throw new TtsError(`The image was blocked by Google's safety filter (${reason}) / فیلتر ایمنی گوگل تصویر را رد کرد — صحنه را تغییر دهید.${said ? ` ${said}` : ""}`, 422);
  }
  throw new TtsError(
    `Gemini returned no image${reason ? ` (${reason})` : ""} / جمینی تصویری برنگرداند${said ? ` — ${said}` : ""}`,
    502,
    reason === "" || reason === "STOP" || reason === "OTHER" || reason === "NO_IMAGE" || reason === "IMAGE_OTHER",
  );
}

export async function requestImage(
  transport: TtsTransport,
  ring: KeyRing,
  model: ImageModelId,
  prompt: string,
  size: ImageSize,
  events: RetryEvents = {},
  signal?: AbortSignal,
): Promise<{ data: Buffer; mimeType: string; keySlot: number }> {
  const form: ImageRequestForm = { withSize: true, imageOnly: true };
  let keySlot = -1;
  const image = await withKeyRing(
    transport,
    ring,
    async (key) => {
      keySlot = key.slot;
      for (let attempt = 0; ; attempt += 1) {
        try {
          return imageFromResponse(await postJson(transport, key.key, model, imageRequest(prompt, size, form), signal, 300_000));
        } catch (error) {
          if (attempt < 2 && form.withSize && unknownFieldIn(error, /image_?size/i)) form.withSize = false;
          else if (attempt < 2 && form.imageOnly && unknownFieldIn(error, /modalit/i)) form.imageOnly = false;
          else throw error;
        }
      }
    },
    events,
    signal,
  );
  return { ...image, keySlot };
}

/* ------------------------------------------------------------------ */
/* Candidates                                                           */
/* ------------------------------------------------------------------ */

/**
 * Generated images live in the dialogue's package folder (1.0.23), next to
 * the `.rdpack` versions (the ReeTalk `latest.json` is gone since 1.0.34):
 *   <archive>/<lang>/<dialogueId>/generated-covers/cover-YYYYMMDD-HHMMSS-<id8>.jpg
 *   <archive>/<lang>/<dialogueId>/cover.jpg        ← the applied cover
 * They are kept (never pruned) so an earlier picture can be reused later via
 * the normal cover picker.
 */
export { GENERATED_COVERS };

export function packageDir(projectId: string, archiveRoot: string = getSettings().archiveDir): string {
  const dialogue = dialogueOf(projectId);
  return packageDirFor(archiveRoot, dialogue.targetLanguage, dialogue.dialogueId);
}

export function generatedCoversDir(projectId: string, archiveRoot?: string): string {
  return path.join(packageDir(projectId, archiveRoot), GENERATED_COVERS);
}

/** Where 1.0.22 kept candidates (studio-internal, pruned after three days). */
export function legacyCandidateDir(): string {
  return path.join(studioRoot(), "cover-candidates");
}

const TOKEN = /^[a-f0-9]{24}$/;

function checkToken(token: string): void {
  if (!TOKEN.test(token)) throw new Error("bad image id");
}

const pad = (value: number): string => String(value).padStart(2, "0");

/** `cover-20261125-143205-ab12cd34.jpg` (local time, first 8 hex of the image id). */
export function candidateFileName(token: string, at: Date = new Date()): string {
  checkToken(token);
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `cover-${stamp}-${token.slice(0, 8)}.jpg`;
}

/** The generated file for `token`; the content hash is checked, so a renamed or edited file is never attached by mistake. */
export function findCandidate(projectId: string, token: string, archiveRoot?: string): string | null {
  checkToken(token);
  const matches = (file: string): boolean => {
    try {
      return sha256Hex(fs.readFileSync(file)).slice(0, 24) === token;
    } catch {
      return false;
    }
  };
  const dir = generatedCoversDir(projectId, archiveRoot);
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith(`-${token.slice(0, 8)}.jpg`) && matches(path.join(dir, name))) return path.join(dir, name);
    }
  }
  const legacy = path.join(legacyCandidateDir(), `${token}.jpg`);
  return fs.existsSync(legacy) && matches(legacy) ? legacy : null;
}

/** 1.0.22 leftovers in the studio folder (the new package-folder images are kept). */
export function pruneLegacyCandidates(maxAgeDays = 3): void {
  const dir = legacyCandidateDir();
  if (!fs.existsSync(dir)) return;
  const cutoff = Date.now() - maxAgeDays * 86_400_000;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    try {
      if (fs.statSync(file).mtimeMs < cutoff) fs.rmSync(file, { force: true });
    } catch {
      /* ignore */
    }
  }
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    /* ignore */
  }
}

export interface GenerateCoverInput {
  scene: string;
  /** Full prompt edited by the operator; empty = built from the scene. */
  prompt?: string;
}

export async function generateCover(
  projectId: string,
  input: GenerateCoverInput,
  ring: KeyRing,
  transport: TtsTransport,
  options: { model: ImageModelId; size: ImageSize; archiveRoot?: string },
  onProgress: (event: ImageProgressEvent) => void = () => undefined,
  signal?: AbortSignal,
): Promise<CoverCandidate> {
  const dialogue = dialogueOf(projectId);
  const scene = cleanScene(input.scene).slice(0, SCENE_MAX_CHARS);
  if (!scene) throw new Error("write the scene first / اول صحنه را بنویسید");
  saveScene(projectId, scene);
  const prompt = input.prompt?.trim() ? input.prompt.trim() : buildCoverPrompt(scene, castOf(dialogue));
  const size = sizeFor(options.model, options.size);
  onProgress({ phase: "request" });
  const image = await requestImage(
    transport,
    ring,
    options.model,
    prompt,
    size,
    {
      onWait: (seconds, slot) => onProgress({ phase: "wait", waitSeconds: seconds, keySlot: slot >= 0 ? slot : undefined }),
      onSwitch: (from, to, reason) => onProgress({ phase: "switch", fromSlot: from, keySlot: to ?? undefined, reason }),
      onKey: (slot) => onProgress({ phase: "request", keySlot: slot }),
    },
    signal,
  );
  onProgress({ phase: "crop", keySlot: image.keySlot });
  let cut;
  try {
    cut = cropToRatio(image.data, COVER_ASPECT.width, COVER_ASPECT.height, COVER_MAX_BYTES);
  } catch (error) {
    throw new Error(`the generated image (${image.mimeType}) could not be read / تصویر ساخته‌شده خوانده نشد — ${(error as Error).message}`);
  }
  const limits = COVER_LIMITS.reetalk;
  if (cut.width > limits.maxSide || cut.height > limits.maxSide) throw new Error(`generated cover is ${cut.width}×${cut.height}, larger than the app accepts`);
  const token = sha256Hex(cut.buffer).slice(0, 24);
  const existing = findCandidate(projectId, token, options.archiveRoot);
  const filePath = existing ?? path.join(generatedCoversDir(projectId, options.archiveRoot), candidateFileName(token));
  if (!existing) writeFileAtomic(filePath, cut.buffer, 0o644);
  pruneLegacyCandidates();
  audit(projectId, "cover-generate", "operator", { model: options.model, size, keySlot: image.keySlot, width: cut.width, height: cut.height, file: path.basename(filePath) });
  flushNow();
  const data = cut.buffer.buffer.slice(cut.buffer.byteOffset, cut.buffer.byteOffset + cut.buffer.byteLength) as ArrayBuffer;
  return {
    token,
    filePath,
    fileName: path.basename(filePath),
    width: cut.width,
    height: cut.height,
    bytes: cut.buffer.length,
    data,
    model: options.model,
    size,
    priceUsd: imagePrice(options.model, size),
    keySlot: image.keySlot,
    keySwitches: ring.switches,
    sourceWidth: cut.sourceWidth,
    sourceHeight: cut.sourceHeight,
  };
}

/**
 * Attach a generated image as the dialogue cover (replaces the old cover) and
 * put a readable `cover.jpg` into the package folder next to the packs.
 */
export function applyCover(projectId: string, token: string, archiveRoot?: string): MediaInfo {
  dialogueOf(projectId);
  const file = findCandidate(projectId, token, archiveRoot);
  if (!file) throw new Error("this image is no longer available — generate it again / این تصویر دیگر موجود نیست؛ دوباره بسازید");
  const media = readMedia(projectId)?.media;
  if (!media) throw new Error("make or select the dialogue audio before the cover / اول صدای گفت‌وگو را بسازید یا انتخاب کنید");
  const updated = importCover(projectId, file, media, COVER_LIMITS.reetalk);
  saveMedia(projectId, updated, false);
  let packageCover: string | null = null;
  try {
    packageCover = writePackageCover(packageDir(projectId, archiveRoot), fs.readFileSync(updated.coverPath!), updated.coverExtension ?? "jpg");
  } catch (error) {
    audit(projectId, "package-cover-failed", "system", { message: (error as Error).message });
  }
  audit(projectId, "cover-apply-generated", "operator", { token, file: path.basename(file), packageCover });
  flushNow();
  return updated;
}
