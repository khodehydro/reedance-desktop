/** Operator stub of `../reeview` (ReeView is only in the studio). */
import { studioOnly } from "./studioOnly";

type Real = typeof import("../reeview");

export { REEVIEW_VIDEO_EXTENSIONS, SUBTITLE_EXTENSIONS } from "../../shared/reeviewMedia";
export const REEVIEW_DRAFT_MAX_BYTES: Real["REEVIEW_DRAFT_MAX_BYTES"] = 0;
export const REEVIEW_CLIP_MAX_BYTES: Real["REEVIEW_CLIP_MAX_BYTES"] = 0;
export const reeviewRoot = studioOnly<Real["reeviewRoot"]>("reeviewRoot");
export const readReeviewDoc = studioOnly<Real["readReeviewDoc"]>("readReeviewDoc");
export const writeReeviewDoc = studioOnly<Real["writeReeviewDoc"]>("writeReeviewDoc");
export const reeviewProjectExists: Real["reeviewProjectExists"] = () => false;
export const listReeviewProjects: Real["listReeviewProjects"] = () => [];
export const deleteReeviewProject = studioOnly<Real["deleteReeviewProject"]>("deleteReeviewProject");
/** The operator never treats a JSON as a film. */
export const looksLikeReeview: Real["looksLikeReeview"] = () => false;
export const importReeviewDraft = studioOnly<Real["importReeviewDraft"]>("importReeviewDraft");
export const importReeviewBytes = studioOnly<Real["importReeviewBytes"]>("importReeviewBytes");
export const saveReeviewDraft = studioOnly<Real["saveReeviewDraft"]>("saveReeviewDraft");
export const setReeviewTiming = studioOnly<Real["setReeviewTiming"]>("setReeviewTiming");
export const restoreReeview = studioOnly<Real["restoreReeview"]>("restoreReeview");
export const videoKeyOf = studioOnly<Real["videoKeyOf"]>("videoKeyOf");
export const linkReeviewVideo = studioOnly<Real["linkReeviewVideo"]>("linkReeviewVideo");
export const saveReeviewVideoProbe = studioOnly<Real["saveReeviewVideoProbe"]>("saveReeviewVideoProbe");
export const reeviewVideoPath: Real["reeviewVideoPath"] = () => null;
export const reeviewVideoMime = studioOnly<Real["reeviewVideoMime"]>("reeviewVideoMime");
export const reeviewPreviewPath: Real["reeviewPreviewPath"] = () => null;
export const reeviewPlayablePath: Real["reeviewPlayablePath"] = () => null;
export const reeviewPlayableMime = studioOnly<Real["reeviewPlayableMime"]>("reeviewPlayableMime");
export const inspectReeviewVideo = studioOnly<Real["inspectReeviewVideo"]>("inspectReeviewVideo");
export const cancelReeviewFfmpeg: Real["cancelReeviewFfmpeg"] = () => undefined;
export const buildReeviewPreview = studioOnly<Real["buildReeviewPreview"]>("buildReeviewPreview");
export const cutReeviewClipsWithFfmpeg = studioOnly<Real["cutReeviewClipsWithFfmpeg"]>("cutReeviewClipsWithFfmpeg");
export const readSyncSubtitle = studioOnly<Real["readSyncSubtitle"]>("readSyncSubtitle");
export const setSyncSubtitle = studioOnly<Real["setSyncSubtitle"]>("setSyncSubtitle");
export const autoSyncReeview = studioOnly<Real["autoSyncReeview"]>("autoSyncReeview");
export const reeviewClipPath: Real["reeviewClipPath"] = () => null;
export const storeReeviewClip = studioOnly<Real["storeReeviewClip"]>("storeReeviewClip");
export const reeviewState = studioOnly<Real["reeviewState"]>("reeviewState");
export const staleClips = studioOnly<Real["staleClips"]>("staleClips");
export const exportReeviewPack = studioOnly<Real["exportReeviewPack"]>("exportReeviewPack");
export const reeviewPackVersionInfo = studioOnly<Real["reeviewPackVersionInfo"]>("reeviewPackVersionInfo");
export const setReeviewAccess = studioOnly<Real["setReeviewAccess"]>("setReeviewAccess");
