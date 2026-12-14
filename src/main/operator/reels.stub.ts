/** Operator stub of `../reels` (reels from songs and films are only in the studio). */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../reels");

export const REEL_VIDEO_MAX_BYTES: Real["REEL_VIDEO_MAX_BYTES"] = 0;
export const REEL_IMAGE_MAX_BYTES: Real["REEL_IMAGE_MAX_BYTES"] = 0;
export const REEL_OUTPUT_MAX_BYTES: Real["REEL_OUTPUT_MAX_BYTES"] = 0;
export const reelsRoot = studioOnly<Real["reelsRoot"]>("reelsRoot");
export const reelAssetPath: Real["reelAssetPath"] = () => null;
export const reelAssetMime: Real["reelAssetMime"] = () => "application/octet-stream";
export const readReelsDoc = studioOnly<Real["readReelsDoc"]>("readReelsDoc");
export const writeReelsDoc = studioOnly<Real["writeReelsDoc"]>("writeReelsDoc");
/** Deleting a song project calls it: nothing to remove. */
export const removeReelsDoc: Real["removeReelsDoc"] = () => undefined;
export const readRvReelsDoc = studioOnly<Real["readRvReelsDoc"]>("readRvReelsDoc");
export const writeRvReelsDoc = studioOnly<Real["writeRvReelsDoc"]>("writeRvReelsDoc");
export const removeRvReelsDoc: Real["removeRvReelsDoc"] = () => undefined;
export const followRvReels: Real["followRvReels"] = () => 0;
export const sniffReelMedia: Real["sniffReelMedia"] = () => null;
export const importReelAsset = studioOnly<Real["importReelAsset"]>("importReelAsset");
export const describeReelAsset: Real["describeReelAsset"] = () => null;
