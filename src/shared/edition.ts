/**
 * Which app this build is (1.0.55).
 *
 *   studio    Reedance Studio: everything (songs, ReeTalk, ReeView, reels,
 *             approval, the encrypted .rdpack and its keys). Owner only.
 *   operator  Reedance Operator: the song operator's app. Songs only (draft,
 *             audio, timeline and sync, Whisper, Gemini, story, learning,
 *             quiz, teacher voices, simulators). It never builds a pack: it
 *             hands a work package (.rdwork) to the studio.
 *
 * The edition is fixed at build time (`REEDANCE_EDITION=operator`): esbuild /
 * Vite replace `__REEDANCE_EDITION__` with a string, so every studio-only
 * branch is dead code in the operator bundle, and `scripts/edition.mjs`
 * swaps the studio-only modules for stubs so their code (and the pack keys)
 * never reach the operator installer. Tests may set
 * `globalThis.__REEDANCE_EDITION__` before importing; otherwise it is the studio.
 */
declare const __REEDANCE_EDITION__: string | undefined;

export type Edition = "studio" | "operator";

function readEdition(): Edition {
  const value = typeof __REEDANCE_EDITION__ !== "undefined" ? __REEDANCE_EDITION__ : undefined;
  return value === "operator" ? "operator" : "studio";
}

export const EDITION: Edition = readEdition();
export const IS_OPERATOR: boolean = EDITION === "operator";

/** Window title, menu and About box. */
export const APP_NAME = IS_OPERATOR ? "Reedance Operator" : "Reedance Studio";
/** Sidebar sub-title under the wordmark. */
export const APP_TAGLINE = IS_OPERATOR ? "Song Operator" : "Content Studio";
