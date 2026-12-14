/**
 * Operator stub of `../reetalk`: ReeTalk is only in the studio. The operator
 * still recognises a ReeTalk draft so it can refuse it with a clear message.
 */
import type { ReetalkDraft } from "../../shared/types";
import { studioOnly } from "./studioOnly";

type Real = typeof import("../reetalk");

export const REETALK_DIALOGUE_ID_RE: Real["REETALK_DIALOGUE_ID_RE"] = /^[a-z]{2}-t[0-9]{2}-s[0-9]{2}$/;
export const REETALK_MIN_TURNS: Real["REETALK_MIN_TURNS"] = 8;
export const REETALK_MAX_TURNS: Real["REETALK_MAX_TURNS"] = 120;
export const REETALK_MIN_TURNS_PER_SPEAKER: Real["REETALK_MIN_TURNS_PER_SPEAKER"] = 4;
export function isReeTalkDraft(value: unknown): value is ReetalkDraft {
  return !!value && typeof value === "object" && (value as { contentType?: unknown }).contentType === "reetalk";
}
export const validateReeTalkDraft = studioOnly<Real["validateReeTalkDraft"]>("ReeTalk");
export const assembleDialogue = studioOnly<Real["assembleDialogue"]>("ReeTalk");
export const validateReeTalkDialogue = studioOnly<Real["validateReeTalkDialogue"]>("ReeTalk");
export const turnIds = studioOnly<Real["turnIds"]>("ReeTalk");
