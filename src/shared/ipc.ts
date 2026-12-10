/** IPC channel names shared by main + preload. */
export const CH = {
  appInfo: "app:info",
  appRescan: "app:rescan",
  appOpenExternal: "app:open-external",
  appShowItem: "app:show-item",
  appSaveText: "app:save-text",
  appLibraryChanged: "app:library-changed",
  appCommand: "app:command",

  settingsGet: "settings:get",
  settingsSet: "settings:set",
  settingsPickFolder: "settings:pick-folder",

  libraryList: "library:list",

  projectImport: "project:import",
  projectCreate: "project:create",
  projectGet: "project:get",
  projectSaveContent: "project:save-content",
  projectReplaceDraft: "project:replace-draft",
  projectSaveRights: "project:save-rights",
  projectSetHostFileName: "project:set-host-file-name",
  projectRemove: "project:remove",
  projectOpenFolder: "project:open-folder",
  mediaRestore: "media:restore",

  mediaSelectAudio: "media:select-audio",
  mediaSelectCover: "media:select-cover",
  mediaRemoveCover: "media:remove-cover",
  mediaSelectStoryAudio: "media:select-story-audio",
  mediaRemoveStoryAudio: "media:remove-story-audio",
  mediaReportDuration: "media:report-duration",
  mediaPlayUrl: "media:play-url",
  mediaBytes: "media:bytes",
  mediaSpeak: "media:speak",

  marksSave: "marks:save",
  marksSetReviewed: "marks:set-reviewed",
  marksLoadLyricSync: "marks:load-lyric-sync",
  marksSearchLrclib: "marks:search-lrclib",
  marksDistribute: "marks:distribute",

  storyMarksSave: "story-marks:save",
  storyMarksDistribute: "story-marks:distribute",

  autoSyncStatus: "auto-sync:status",
  autoSyncDownload: "auto-sync:download",
  autoSyncDelete: "auto-sync:delete",
  autoSyncRun: "auto-sync:run",
  autoSyncCancel: "auto-sync:cancel",
  autoSyncProgress: "auto-sync:progress",
  autoSyncSeparatorDownload: "auto-sync:separator-download",
  autoSyncSeparatorDelete: "auto-sync:separator-delete",
  autoSyncSeparate: "auto-sync:separate",

  ttsStatus: "tts:status",
  ttsSetModel: "tts:set-model",
  ttsPlan: "tts:plan",
  ttsGenerate: "tts:generate",
  ttsCancel: "tts:cancel",
  ttsProgress: "tts:progress",
  ttsVoiceSample: "tts:voice-sample",
  ttsConvertWav: "tts:convert-wav",

  keysStatus: "keys:status",
  keysAdd: "keys:add",
  keysRemove: "keys:remove",
  keysReset: "keys:reset",
  keysTest: "keys:test",
  keysTestAll: "keys:test-all",

  imageStatus: "image:status",
  imageSetOptions: "image:set-options",
  imagePlan: "image:plan",
  imageWriteScene: "image:write-scene",
  imageSaveScene: "image:save-scene",
  imageGenerate: "image:generate",
  imageApply: "image:apply",
  imageCancel: "image:cancel",
  imageProgress: "image:progress",

  reviewApprove: "review:approve",
  reviewRevoke: "review:revoke",

  exportPreflight: "export:preflight",
  exportQuick: "export:quick",
  exportRun: "export:run",
  exportVerify: "export:verify",
  exportStage: "export:stage",
  exportPublish: "export:publish",
  exportOpenFolder: "export:open-folder",


  statsGet: "stats:get",
  statsSave: "stats:save",
} as const;

export type ChannelName = (typeof CH)[keyof typeof CH];
