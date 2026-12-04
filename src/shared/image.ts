/**
 * ReeTalk cover illustrations with Gemini image models (Studio 1.0.22).
 *
 * Pure part: the model catalogue with prices, the fixed house style and the
 * prompt builder. The renderer uses `buildCoverPrompt` for the live preview;
 * the main process sends exactly the same text.
 */

export const IMAGE_MODELS = [
  {
    id: "gemini-nano-banana-2.1",
    label: "Nano Banana 2.1",
    fa: "پیشنهادی: کیفیت خوب، قیمت مناسب",
    en: "Recommended: good quality, fair price",
    sizes: ["1K", "2K"],
    priceUsd: { "1K": 0.0336, "2K": 0.0504 },
  },
  {
    id: "gemini-3.1-flash-lite-image",
    label: "Gemini 3.1 Flash-Lite Image",
    fa: "ارزان‌ترین (فقط 1K)",
    en: "Cheapest (1K only)",
    sizes: ["1K"],
    priceUsd: { "1K": 0.0336 },
  },
  {
    id: "gemini-3-pro-image",
    label: "Gemini 3 Pro Image",
    fa: "بالاترین کیفیت، گران‌تر",
    en: "Highest quality, more expensive",
    sizes: ["1K", "2K"],
    priceUsd: { "1K": 0.134, "2K": 0.134 },
  },
] as const satisfies readonly {
  id: string;
  label: string;
  fa: string;
  en: string;
  sizes: readonly ImageSize[];
  priceUsd: Partial<Record<ImageSize, number>>;
}[];

export type ImageSize = "1K" | "2K";
export type ImageModelId = (typeof IMAGE_MODELS)[number]["id"];
export const DEFAULT_IMAGE_MODEL: ImageModelId = "gemini-nano-banana-2.1";
export const DEFAULT_IMAGE_SIZE: ImageSize = "2K";

/** Free text model that reads the dialogue and writes the "Scene" paragraph. */
export const SCENE_TEXT_MODEL = "gemini-3.8-flash";

export function isImageModel(value: unknown): value is ImageModelId {
  return typeof value === "string" && IMAGE_MODELS.some((model) => model.id === value);
}

export function isImageSize(value: unknown): value is ImageSize {
  return value === "1K" || value === "2K";
}

/** The size actually used: a model without 2K falls back to 1K. */
export function sizeFor(model: ImageModelId, size: ImageSize): ImageSize {
  const entry = IMAGE_MODELS.find((item) => item.id === model);
  return entry && (entry.sizes as readonly ImageSize[]).includes(size) ? size : "1K";
}

export function imagePrice(model: ImageModelId, size: ImageSize): number {
  const entry = IMAGE_MODELS.find((item) => item.id === model);
  const prices = (entry?.priceUsd ?? {}) as Partial<Record<ImageSize, number>>;
  return prices[sizeFor(model, size)] ?? 0;
}

/**
 * Gemini has no 5:3 output: 16:9 is requested and cut to 5:3 in the studio
 * (about 3% from each side; faces are asked to stay inside safe margins).
 */
export const COVER_ASPECT = { width: 5, height: 3 } as const;
export const REQUEST_ASPECT = "16:9";

/** House style, verbatim from the operator's reference prompts. */
export const COVER_STYLE =
  "Stylized 2D character illustration with angular, geometric shapes, sharp-edged gouache and cel-shading, and dry-brush texture. " +
  "Bold ink linework with varied thickness, expressive large angular eyes, distinct blushed cheeks and nose, and sharp facial planes. " +
  "High-contrast color palette adapted to the scene's mood, simplified graphic background with flat shapes, no 3D render, no soft airbrushing, no text.";

export const NEUTRAL_VENUE =
  "The current venue and contact channel are not established. Use a neutral abstract background, with no identifiable cafe, school, home, park, or institutional room. " +
  "The two figures represent the speaking roles without asserting a physical meeting.";

export const COVER_CLOSING =
  "One cohesive landscape 5:3 cover illustration, clear facial expressions and interaction readable at thumbnail size; keep faces inside safe margins. " +
  "No collage, speech bubbles, lettering, numerals, logos, watermarks, readable signs, or readable screens. " +
  "Do not turn a remembered event, future plan, or a person merely discussed into the current scene.";

export interface CoverCastMember {
  name: string;
  gender: "man" | "woman";
}

export function castLine(cast: readonly CoverCastMember[]): string {
  const people = cast.map((member) => `${member.name.trim() || "Speaker"} (adult ${member.gender === "man" ? "man" : "woman"})`);
  return `Cast continuity: ${people.join("; ")}. Exactly two focal speaking characters (with clear, expressive interactions).`;
}

/**
 * Scene used when no scene has been written yet: no venue is asserted and
 * the title is left out (titles are often whole sentences).
 */
export function fallbackScene(cast: readonly CoverCastMember[], _topic = ""): string {
  const [first, second] = cast;
  const names = `${first?.name.trim() || "The first speaker"} and ${second?.name.trim() || "the second speaker"}`;
  return `${names} are in a lively, friendly conversation, facing each other with clear, expressive reactions. ${NEUTRAL_VENUE}`;
}

/** Remove a leading "Scene:" and collapse whitespace. */
export function cleanScene(scene: string): string {
  return scene
    .replace(/^\s*["'`]+|["'`]+\s*$/g, "")
    .replace(/^\s*scene\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const SCENE_MAX_CHARS = 2000;

/** The full prompt sent to the image model. */
export function buildCoverPrompt(scene: string, cast: readonly CoverCastMember[]): string {
  return [COVER_STYLE, `Scene: ${cleanScene(scene)}`, castLine(cast), COVER_CLOSING].join("\n\n");
}

/* ------------------------------------------------------------------ */
/* IPC payloads                                                         */
/* ------------------------------------------------------------------ */

export interface ImageStatus {
  /** Image keys stored. */
  keys: number;
  /** Speech keys stored (used for writing the scene when no image key works for text). */
  ttsKeys: number;
  model: ImageModelId;
  size: ImageSize;
}

/** Sub-folder of the dialogue's package folder that keeps every generated image (1.0.23). */
export const GENERATED_COVERS = "generated-covers";

export interface CoverPlan {
  title: string;
  cast: CoverCastMember[];
  /** The scene saved for this dialogue, or the neutral fallback. */
  scene: string;
  /** `scene` was written for this dialogue before (by the model or the operator). */
  sceneSaved: boolean;
  hasCover: boolean;
  /** A cover can only be attached after the dialogue audio exists. */
  hasAudio: boolean;
  /** The dialogue's package folder (packs, latest.json, cover.jpg, generated-covers/). */
  packageDir: string;
}

export interface CoverSceneResult {
  scene: string;
  model: string;
  keySlot: number | null;
}

export interface CoverCandidate {
  /** Id of the generated image (first 24 hex of its SHA-256). */
  token: string;
  /** The saved JPEG in the package folder: `<archive>/<lang>/<dialogueId>/generated-covers/…`. */
  filePath: string;
  fileName: string;
  width: number;
  height: number;
  bytes: number;
  /** JPEG bytes of the cropped 5:3 image. */
  data: ArrayBuffer;
  model: ImageModelId;
  size: ImageSize;
  priceUsd: number;
  keySlot: number;
  keySwitches: number;
  /** Size Gemini returned before the 5:3 cut. */
  sourceWidth: number;
  sourceHeight: number;
}

export type ImagePhase = "scene" | "request" | "wait" | "switch" | "crop";

export interface ImageProgressEvent {
  phase: ImagePhase;
  waitSeconds?: number;
  keySlot?: number;
  fromSlot?: number;
  reason?: "daily" | "rate" | "invalid" | "denied";
}
