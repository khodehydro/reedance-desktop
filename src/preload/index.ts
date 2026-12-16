import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { StudioApi } from "../shared/types";
import { CH } from "../shared/ipc";

/**
 * The only bridge between the sandboxed renderer and the main process.
 *
 * It exposes a fixed, typed allowlist of operations — no `ipcRenderer`, no
 * `require`, no arbitrary channel names; the only paths that cross it are those
 * of files the user dropped onto a drop zone (resolved here). Every payload is
 * re-validated inside the main process.
 */
/**
 * Path of a file dropped onto a drop zone (1.0.19). Only a real `File` from a
 * drag & drop resolves to a path; anything else is rejected here, and the
 * main process re-checks the path, the extension and the file itself.
 */
function droppedPath(file: File | undefined): string | undefined {
  if (file === undefined || file === null) return undefined;
  const target = webUtils.getPathForFile(file);
  if (!target) throw new Error("the dropped item is not a file on this computer");
  return target;
}

const api: StudioApi = {
  app: {
    info: () => ipcRenderer.invoke(CH.appInfo),
    rescan: () => ipcRenderer.invoke(CH.appRescan),
    openExternal: (url) => ipcRenderer.invoke(CH.appOpenExternal, url),
    showItemInFolder: (target) => ipcRenderer.invoke(CH.appShowItem, target),
    saveTextFile: (options) => ipcRenderer.invoke(CH.appSaveText, options),
    onLibraryChanged: (callback) => {
      const listener = (): void => callback();
      ipcRenderer.on(CH.appLibraryChanged, listener);
      return () => ipcRenderer.removeListener(CH.appLibraryChanged, listener);
    },
    onCommand: (callback) => {
      const listener = (_event: unknown, command: string): void => callback(command as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.appCommand, listener);
      return () => ipcRenderer.removeListener(CH.appCommand, listener);
    },
  },
  settings: {
    get: () => ipcRenderer.invoke(CH.settingsGet),
    set: (patch) => ipcRenderer.invoke(CH.settingsSet, patch),
    pickFolder: (title) => ipcRenderer.invoke(CH.settingsPickFolder, title),
  },
  library: {
    list: () => ipcRenderer.invoke(CH.libraryList),
  },
  work: {
    export: (projectId, note, recipients) => ipcRenderer.invoke(CH.workExport, projectId, note, recipients),
    preview: (file) => ipcRenderer.invoke(CH.workPreview, droppedPath(file)),
    import: (ticket, confirm) => ipcRenderer.invoke(CH.workImport, ticket, confirm),
    origin: (projectId) => ipcRenderer.invoke(CH.workOrigin, projectId),
    identity: () => ipcRenderer.invoke(CH.workIdentity),
    resetIdentity: () => ipcRenderer.invoke(CH.workResetIdentity),
    saveIdentityCard: () => ipcRenderer.invoke(CH.workSaveIdentityCard),
    operators: () => ipcRenderer.invoke(CH.workOperators),
    addOperatorCard: (file) => ipcRenderer.invoke(CH.workAddOperatorCard, droppedPath(file)),
    setOperatorStatus: (fingerprint, status) => ipcRenderer.invoke(CH.workSetOperatorStatus, fingerprint, status),
    removeOperator: (fingerprint) => ipcRenderer.invoke(CH.workRemoveOperator, fingerprint),
  },
  projects: {
    importDraft: (file) => ipcRenderer.invoke(CH.projectImport, droppedPath(file)),
    createEmpty: (input) => ipcRenderer.invoke(CH.projectCreate, input),
    get: (projectId) => ipcRenderer.invoke(CH.projectGet, projectId),
    saveContent: (projectId, content) => ipcRenderer.invoke(CH.projectSaveContent, projectId, content),
    replaceDraft: (projectId) => ipcRenderer.invoke(CH.projectReplaceDraft, projectId),
    saveRights: (projectId, rights) => ipcRenderer.invoke(CH.projectSaveRights, projectId, rights),
    setHostFileName: (projectId, fileName) => ipcRenderer.invoke(CH.projectSetHostFileName, projectId, fileName),
    setAccess: (projectId, tier) => ipcRenderer.invoke(CH.projectSetAccess, projectId, tier),
    openFolder: (projectId) => ipcRenderer.invoke(CH.projectOpenFolder, projectId),
    remove: (projectId) => ipcRenderer.invoke(CH.projectRemove, projectId),
  },
  media: {
    selectAudio: (projectId, file) => ipcRenderer.invoke(CH.mediaSelectAudio, projectId, droppedPath(file)),
    selectCover: (projectId, file) => ipcRenderer.invoke(CH.mediaSelectCover, projectId, droppedPath(file)),
    removeCover: (projectId) => ipcRenderer.invoke(CH.mediaRemoveCover, projectId),
    coverFromAudio: (projectId) => ipcRenderer.invoke(CH.mediaCoverFromAudio, projectId),
    selectStoryAudio: (projectId, file) => ipcRenderer.invoke(CH.mediaSelectStoryAudio, projectId, droppedPath(file)),
    removeStoryAudio: (projectId) => ipcRenderer.invoke(CH.mediaRemoveStoryAudio, projectId),
    restore: (projectId, slot, target) => ipcRenderer.invoke(CH.mediaRestore, projectId, slot, target),
    reportDuration: (projectId, durationMs, kind) => ipcRenderer.invoke(CH.mediaReportDuration, projectId, durationMs, kind),
    playUrl: (projectId, kind) => ipcRenderer.invoke(CH.mediaPlayUrl, projectId, kind),
    bytes: (projectId, kind) => ipcRenderer.invoke(CH.mediaBytes, projectId, kind),
    speak: (input) => ipcRenderer.invoke(CH.mediaSpeak, input),
  },
  marks: {
    save: (projectId, marks) => ipcRenderer.invoke(CH.marksSave, projectId, marks),
    setReviewed: (projectId, lineIds, reviewed) => ipcRenderer.invoke(CH.marksSetReviewed, projectId, lineIds, reviewed),
    loadLyricSync: (projectId) => ipcRenderer.invoke(CH.marksLoadLyricSync, projectId),
    searchLrclib: (query) => ipcRenderer.invoke(CH.marksSearchLrclib, query),
    distribute: (projectId) => ipcRenderer.invoke(CH.marksDistribute, projectId),
  },
  storyMarks: {
    save: (projectId, marks) => ipcRenderer.invoke(CH.storyMarksSave, projectId, marks),
    distribute: (projectId) => ipcRenderer.invoke(CH.storyMarksDistribute, projectId),
  },
  downloader: {
    status: () => ipcRenderer.invoke(CH.downloadStatus),
    setOptions: (patch) => ipcRenderer.invoke(CH.downloadSetOptions, patch),
    setSpotifySecret: (secret) => ipcRenderer.invoke(CH.downloadSetSpotifySecret, secret),
    chooseFolder: () => ipcRenderer.invoke(CH.downloadChooseFolder),
    chooseCookieFile: () => ipcRenderer.invoke(CH.downloadChooseCookies),
    run: (links) => ipcRenderer.invoke(CH.downloadRun, links),
    toProject: (projectId, link) => ipcRenderer.invoke(CH.downloadToProject, projectId, link),
    cancel: () => ipcRenderer.invoke(CH.downloadCancel),
    showFile: (file) => ipcRenderer.invoke(CH.downloadShowFile, file),
    openFolder: () => ipcRenderer.invoke(CH.downloadOpenFolder),
    checkUpdate: () => ipcRenderer.invoke(CH.downloadCheckUpdate),
    update: () => ipcRenderer.invoke(CH.downloadUpdate),
    resetEngine: () => ipcRenderer.invoke(CH.downloadResetEngine),
    onProgress: (callback) => {
      const listener = (_event: unknown, payload: unknown): void => callback(payload as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.downloadProgress, listener);
      return () => ipcRenderer.removeListener(CH.downloadProgress, listener);
    },
  },
  autoSync: {
    status: () => ipcRenderer.invoke(CH.autoSyncStatus),
    downloadModel: (modelId) => ipcRenderer.invoke(CH.autoSyncDownload, modelId),
    deleteModel: (modelId) => ipcRenderer.invoke(CH.autoSyncDelete, modelId),
    run: (projectId, input) => ipcRenderer.invoke(CH.autoSyncRun, projectId, input),
    downloadSeparator: () => ipcRenderer.invoke(CH.autoSyncSeparatorDownload),
    deleteSeparator: () => ipcRenderer.invoke(CH.autoSyncSeparatorDelete),
    separate: (projectId, input) => ipcRenderer.invoke(CH.autoSyncSeparate, projectId, input),
    cancel: () => ipcRenderer.invoke(CH.autoSyncCancel),
    onProgress: (callback) => {
      const listener = (_event: unknown, payload: unknown): void => callback(payload as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.autoSyncProgress, listener);
      return () => ipcRenderer.removeListener(CH.autoSyncProgress, listener);
    },
  },
  tts: {
    status: () => ipcRenderer.invoke(CH.ttsStatus),
    setModel: (model) => ipcRenderer.invoke(CH.ttsSetModel, model),
    plan: (projectId, target) => ipcRenderer.invoke(CH.ttsPlan, projectId, target),
    generate: (projectId, input) => ipcRenderer.invoke(CH.ttsGenerate, projectId, input),
    cancel: () => ipcRenderer.invoke(CH.ttsCancel),
    voiceSample: (voice) => ipcRenderer.invoke(CH.ttsVoiceSample, voice),
    convertWav: (projectId, kind) => ipcRenderer.invoke(CH.ttsConvertWav, projectId, kind),
    onProgress: (callback) => {
      const listener = (_event: unknown, payload: unknown): void => callback(payload as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.ttsProgress, listener);
      return () => ipcRenderer.removeListener(CH.ttsProgress, listener);
    },
  },
  keys: {
    status: (kind) => ipcRenderer.invoke(CH.keysStatus, kind),
    add: (kind, keys) => ipcRenderer.invoke(CH.keysAdd, kind, keys),
    remove: (kind, slot) => ipcRenderer.invoke(CH.keysRemove, kind, slot),
    reset: (kind, slot) => ipcRenderer.invoke(CH.keysReset, kind, slot),
    test: (kind, slot) => ipcRenderer.invoke(CH.keysTest, kind, slot),
    testAll: (kind) => ipcRenderer.invoke(CH.keysTestAll, kind),
  },
  image: {
    status: () => ipcRenderer.invoke(CH.imageStatus),
    setOptions: (options) => ipcRenderer.invoke(CH.imageSetOptions, options),
    plan: (projectId) => ipcRenderer.invoke(CH.imagePlan, projectId),
    writeScene: (projectId) => ipcRenderer.invoke(CH.imageWriteScene, projectId),
    saveScene: (projectId, scene) => ipcRenderer.invoke(CH.imageSaveScene, projectId, scene),
    generate: (projectId, input) => ipcRenderer.invoke(CH.imageGenerate, projectId, input),
    apply: (projectId, token) => ipcRenderer.invoke(CH.imageApply, projectId, token),
    cancel: () => ipcRenderer.invoke(CH.imageCancel),
    onProgress: (callback) => {
      const listener = (_event: unknown, payload: unknown): void => callback(payload as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.imageProgress, listener);
      return () => ipcRenderer.removeListener(CH.imageProgress, listener);
    },
  },
  review: {
    approve: (projectId, input) => ipcRenderer.invoke(CH.reviewApprove, projectId, input),
    revoke: (projectId) => ipcRenderer.invoke(CH.reviewRevoke, projectId),
  },
  exports: {
    preflight: (projectId) => ipcRenderer.invoke(CH.exportPreflight, projectId),
    quick: (projectId, input) => ipcRenderer.invoke(CH.exportQuick, projectId, input ?? {}),
    run: (projectId, options) => ipcRenderer.invoke(CH.exportRun, projectId, options),
    verify: (exportId) => ipcRenderer.invoke(CH.exportVerify, exportId),
    stage: (exportId) => ipcRenderer.invoke(CH.exportStage, exportId),
    publish: (exportId, manifestUrl) => ipcRenderer.invoke(CH.exportPublish, exportId, manifestUrl),
    openFolder: (exportId) => ipcRenderer.invoke(CH.exportOpenFolder, exportId),
  },
  stats: {
    get: (scope) => ipcRenderer.invoke(CH.statsGet, scope),
    save: (scope, format) => ipcRenderer.invoke(CH.statsSave, scope, format),
  },
  reels: {
    load: (projectId) => ipcRenderer.invoke(CH.reelsLoad, projectId),
    save: (projectId, doc) => ipcRenderer.invoke(CH.reelsSave, projectId, doc),
    importMedia: (kind, files) => ipcRenderer.invoke(CH.reelsImport, kind, files ? files.map((file) => droppedPath(file)) : undefined),
    describe: (assets) => ipcRenderer.invoke(CH.reelsDescribe, assets),
    saveOutput: (input) => ipcRenderer.invoke(CH.reelsSaveOutput, input),
  },
  songClass: {
    state: (projectId) => ipcRenderer.invoke(CH.classState, projectId),
    importAudio: (projectId, track, file) => ipcRenderer.invoke(CH.classImportAudio, projectId, track, file ? droppedPath(file) : undefined),
    removeAudio: (projectId, track) => ipcRenderer.invoke(CH.classRemoveAudio, projectId, track),
    saveTimings: (projectId, track, entries, overwrite) => ipcRenderer.invoke(CH.classSaveTimings, projectId, track, entries, overwrite === true),
    clearTimings: (projectId, track, segmentIds) => ipcRenderer.invoke(CH.classClearTimings, projectId, track, segmentIds),
    setVoices: (projectId, voices) => ipcRenderer.invoke(CH.classSetVoices, projectId, voices),
    ttsPlan: (projectId, track) => ipcRenderer.invoke(CH.classTtsPlan, projectId, track),
    ttsGenerate: (projectId, input) => ipcRenderer.invoke(CH.classTtsGenerate, projectId, input),
  },
  voices: {
    state: (projectId) => ipcRenderer.invoke(CH.voicesState, projectId),
    importBox: (projectId, boxId, file) => ipcRenderer.invoke(CH.voicesImportBox, projectId, boxId, file ? droppedPath(file) : undefined),
    removeBox: (projectId, boxId) => ipcRenderer.invoke(CH.voicesRemoveBox, projectId, boxId),
    importSource: (projectId, file) => ipcRenderer.invoke(CH.voicesImportSource, projectId, file ? droppedPath(file) : undefined),
    removeSource: (projectId) => ipcRenderer.invoke(CH.voicesRemoveSource, projectId),
    saveBounds: (projectId, entries, overwrite) => ipcRenderer.invoke(CH.voicesSaveBounds, projectId, entries, overwrite === true),
    cut: (projectId, input) => ipcRenderer.invoke(CH.voicesCut, projectId, input),
    record: (projectId, input) => ipcRenderer.invoke(CH.voicesRecord, projectId, input),
    setVoice: (projectId, voice) => ipcRenderer.invoke(CH.voicesSetVoice, projectId, voice),
    ttsPlan: (projectId, voice) => ipcRenderer.invoke(CH.voicesTtsPlan, projectId, voice ?? null),
    ttsGenerate: (projectId, input) => ipcRenderer.invoke(CH.voicesTtsGenerate, projectId, input),
    saveSheet: (projectId) => ipcRenderer.invoke(CH.voicesSaveSheet, projectId),
  },
  reeview: {
    list: () => ipcRenderer.invoke(CH.reeviewList),
    state: (projectId) => ipcRenderer.invoke(CH.reeviewState, projectId),
    importDraft: (file) => ipcRenderer.invoke(CH.reeviewImport, file ? droppedPath(file) : undefined),
    remove: (projectId) => ipcRenderer.invoke(CH.reeviewDelete, projectId),
    saveDraft: (projectId, draft, renamed, timing) => ipcRenderer.invoke(CH.reeviewSaveDraft, projectId, draft, renamed ?? null, timing ?? null),
    timing: (projectId, input) => ipcRenderer.invoke(CH.reeviewTiming, projectId, input),
    restore: (projectId, input) => ipcRenderer.invoke(CH.reeviewRestore, projectId, input),
    linkVideo: (projectId, file) => ipcRenderer.invoke(CH.reeviewLinkVideo, projectId, file ? droppedPath(file) : undefined),
    videoProbe: (projectId, probe) => ipcRenderer.invoke(CH.reeviewVideoProbe, projectId, probe),
    storeClip: (projectId, cardId, bytes, meta) => ipcRenderer.invoke(CH.reeviewStoreClip, projectId, cardId, bytes, meta),
    saveJson: (projectId) => ipcRenderer.invoke(CH.reeviewSaveJson, projectId),
    exportPack: (projectId, access) => ipcRenderer.invoke(CH.reeviewExport, projectId, access),
    setAccess: (projectId, tier) => ipcRenderer.invoke(CH.reeviewSetAccess, projectId, tier),
    useFfmpeg: (projectId) => ipcRenderer.invoke(CH.reeviewUseFfmpeg, projectId),
    buildPreview: (projectId) => ipcRenderer.invoke(CH.reeviewPreview, projectId),
    cutWithFfmpeg: (projectId, cardIds, size) => ipcRenderer.invoke(CH.reeviewCutFfmpeg, projectId, cardIds, size),
    syncSubtitle: (projectId, action, file) => ipcRenderer.invoke(CH.reeviewSyncSubtitle, projectId, action, file ? droppedPath(file) : undefined),
    autoSync: (projectId) => ipcRenderer.invoke(CH.reeviewAutoSync, projectId),
    cancelFfmpeg: () => ipcRenderer.invoke(CH.reeviewCancelFfmpeg),
    loadReels: (projectId) => ipcRenderer.invoke(CH.reeviewReelsLoad, projectId),
    saveReels: (projectId, doc) => ipcRenderer.invoke(CH.reeviewReelsSave, projectId, doc),
    onProgress: (callback) => {
      const listener = (_event: unknown, payload: unknown): void => callback(payload as Parameters<typeof callback>[0]);
      ipcRenderer.on(CH.reeviewProgress, listener);
      return () => ipcRenderer.removeListener(CH.reeviewProgress, listener);
    },
  },
};

contextBridge.exposeInMainWorld("reedance", api);
