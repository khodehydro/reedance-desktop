import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from "electron";
import { searchLrclib } from "./lrclib";
import type { AppInfo, DraftContent, MarkPatch, MediaFileRef, MediaOutcome, ProjectContent, RightsChecklist, Settings, StatsScope, TargetLanguage } from "../shared/types";
import { SUPPORTED_LANGUAGES, isReeTalkContent, isTargetLanguage } from "../shared/types";
import { CH, STUDIO_ONLY_CHANNELS } from "../shared/ipc";
import { IS_OPERATOR } from "../shared/edition";
import { studioOnlyError } from "./operator/studioOnly";
import { WORK_EXTENSION, WORK_ID_EXTENSION, workFileName, type WorkImportConfirm } from "../shared/work";
import { importWorkPackage, previewWorkFile, ticketPath, workOrigin, writeWorkPackage } from "./workPack";
import { buildIdentityCard, identityInfo, parseIdentityCard, resetOperatorIdentity } from "./workIdentity";
import { findOperator, listOperators, rememberOperator, removeOperator, setOperatorStatus } from "./workTrust";
import type { WorkReader } from "./workSeal";
import { all, audit, flushNow, getSetting, setSetting } from "./db";
import { removeCoverKept, removeStoryAudioKept, restoreMedia } from "./mediaRestore";
import {
  AUDIO_EXTENSIONS,
  DRAFT_EXTENSIONS,
  WORK_EXTENSIONS,
  WORK_ID_EXTENSIONS,
  IMAGE_EXTENSIONS,
  droppedFile,
  lastDialogDir,
  rememberDialogPath,
  saveDefaultPath,
  type DialogScope,
} from "./fileInputs";
import { rescanArchive, stageExport } from "./archive";
import { runExport, runQuickExport, verifyExportReport } from "./exporter";
import { createEmptyDraft, importDraftFile, loadLyricSyncFor, replaceDraftFile } from "./import";
import { ensureStudioKeys } from "./keys";
import { COVER_LIMITS, importCover, importStoryAudio, reconcileDecodedDuration } from "./media";
import { applyEmbeddedCover, importSongAudio } from "./songCover";
import {
  cancelDownload,
  checkEngineUpdate,
  downloadFolder,
  downloaderStatus,
  resetEngine,
  runDownload,
  setDownloaderOptions,
  setSpotifySecret,
  updateEngine,
} from "./songDownload";
import { parseDownloadLink, parseDownloadLinks, type DownloadProgress } from "../shared/songDownload";
import { publishExport } from "./publication";
import {
  approveProject,
  getProjectDetail,
  listLibrary,
  loadProject,
  readProjectContent,
  readMarks,
  readMedia,
  projectPackageDir,
  removeProject,
  revokeApproval,
  saveContent,
  distributeMarks,
  saveMarks,
  saveRights,
  saveMedia,
  setReviewed,
  saveStoryMarks,
  distributeStoryMarks,
} from "./projects";
import { getSettings, updateSettings } from "./settings";
import {
  autoSyncCancel,
  autoSyncDelete,
  autoSyncDownload,
  autoSyncRun,
  autoSyncSeparate,
  autoSyncSeparatorDelete,
  autoSyncSeparatorDownload,
  autoSyncStatus,
} from "./autoSync";
import { isSeparatorQuality } from "../shared/vocalSeparator";
import { autoSyncModel, type AutoSyncModelId } from "../shared/autoSync";
import { computeStats, statsJson, statsToCsv } from "./stats";
import {
  KeyRing,
  classPlanForProject,
  convertProjectWavToMp3,
  generateClassForProject,
  generateVoicesForProject,
  voicesPlanForProject,
  dbKeyStateStore,
  dbKeyStateStoreFor,
  generateForProject,
  keyListStatus,
  keyStatus,
  nodeTransport,
  planForProject,
  setTtsModel,
  testConnection,
  ttsModel,
  voiceSample,
} from "./tts";
import { keyList, loadApiKey, loadApiKeys, storedKeyInfo } from "./apiKeys";
import {
  KEY_SLOT_MAX,
  isApiKeyKind,
  isTtsModel,
  isTtsVoice,
  type ApiKeyKind,
  type KeyAddResult,
  type KeyListStatus,
  type TtsStatus,
  type TtsTestResult,
  type TtsVoiceName,
  type ClassVoiceSlot,
} from "../shared/tts";
import { SCENE_MAX_CHARS, isImageModel, isImageSize, type ImageStatus } from "../shared/image";
import { applyCover, generateCover, imageModel, imageSize, planCover, saveScene, setImageOptions, writeScene } from "./image";
import { ensureDirs, readFileLimited } from "./paths";
import { setHostFileName } from "./hostCopy";
import { setContentAccess } from "./contentAccess";
import { cleanAccessTier, type ContentAccessTier } from "../shared/access";
import {
  classState,
  clearClassTimings,
  importClassAudio,
  readClassStore,
  removeClassStore,
  removeClassTrack,
  saveClassTimings,
  setClassVoices,
} from "./classStore";
import {
  importVoiceBoxFile,
  importVoiceSource,
  removeVoiceBoxFile,
  removeVoiceSource,
  removeVoicesStore,
  saveVoiceBounds,
  setVoicesVoice,
  voicesState,
} from "./voicesStore";
import { storeVoiceCuts, storeVoiceRecording } from "./voices";
import {
  deleteReeviewProject,
  importReeviewBytes,
  importReeviewDraft,
  linkReeviewVideo,
  inspectReeviewVideo,
  buildReeviewPreview,
  cutReeviewClipsWithFfmpeg,
  cancelReeviewFfmpeg,
  listReeviewProjects,
  looksLikeReeview,
  readReeviewDoc,
  reeviewState,
  REEVIEW_DRAFT_MAX_BYTES,
  REEVIEW_VIDEO_EXTENSIONS,
  readSyncSubtitle,
  setSyncSubtitle,
  autoSyncReeview,
  SUBTITLE_EXTENSIONS,
  exportReeviewPack,
  setReeviewAccess,
  saveReeviewDraft,
  saveReeviewVideoProbe,
  setReeviewTiming,
  restoreReeview,
  storeReeviewClip,
} from "./reeview";
import { recordingSheet } from "../shared/songVoices";
import {
  describeReelAsset,
  followRvReels,
  importReelAsset,
  readReelsDoc,
  readRvReelsDoc,
  REEL_OUTPUT_MAX_BYTES,
  removeReelsDoc,
  removeRvReelsDoc,
  writeReelsDoc,
  writeRvReelsDoc,
} from "./reels";
import { REEL_IMAGE_EXTENSIONS, REEL_VIDEO_EXTENSIONS } from "../shared/reels";
import type { ReeviewProjectDoc, ReeviewState } from "../shared/reeview";

const DRAFT_MAX = 4 * 1024 * 1024;

function str(value: unknown, name: string, max = 4000): string {
  if (typeof value !== "string") throw new Error(`${name} must be a string`);
  if (value.length > max) throw new Error(`${name} is too long`);
  return value;
}

function id(value: unknown, name = "id"): string {
  const text = str(value, name, 200);
  if (!/^[A-Za-z0-9._-]+$/.test(text)) throw new Error(`${name} has invalid characters`);
  return text;
}

function num(value: unknown, name: string, min = -1, max = 86_400_000): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} is out of range`);
  }
  return value;
}

function bool(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean`);
  return value;
}

/** Access tier from the renderer (1.0.59): "free" | "premium"; undefined / null = not given. */
function accessArg(value: unknown, optional: boolean): ContentAccessTier | undefined {
  if (value === undefined || value === null) {
    if (optional || value === null) return undefined;
  }
  const tier = cleanAccessTier(value);
  if (!tier) throw new Error('access must be "free" or "premium"');
  return tier;
}

function obj(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${name} must be an object`);
  return value as Record<string, unknown>;
}

/** `renamed` of a ReeView save or restore: card and line id changes. */
function reeviewRestored(projectId: string, renamed: Record<string, string>, doc: ReeviewProjectDoc): ReeviewState {
  followRvReels(projectId, renamed, doc.draft.cards);
  return reeviewState(projectId, doc);
}

function reeviewRenamed(value: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  if (value !== undefined && value !== null) for (const [from, to] of Object.entries(obj(value, "renamed"))) map[str(from, "renamed id", 16)] = str(to, "renamed id", 16);
  return map;
}

/** ReeView timing lists and map (1.0.53); a missing field keeps the stored one. */
function reeviewTimingInput(input: unknown): { pinned?: string[]; needsFix?: string[]; map?: { rate: number; offsetMs: number; points?: [number, number][] } } {
  const value = obj(input, "timing");
  const ids = (list: unknown, name: string): string[] | undefined =>
    list === undefined ? undefined : Array.isArray(list) ? list.slice(0, 100).map((item) => str(item, name, 8)) : [];
  const pinned = ids(value.pinned, "cardId");
  const needsFix = ids(value.needsFix, "cardId");
  const map =
    value.map === undefined ? undefined : { rate: num(obj(value.map, "map").rate, "rate", 0.9, 1.1), offsetMs: num(obj(value.map, "map").offsetMs, "offsetMs", -3_600_000, 3_600_000) };
  // 1.0.58: a piecewise map; the main process checks the points (order, spacing, never backwards).
  const points = value.map === undefined ? undefined : obj(value.map, "map").points;
  if (points !== undefined && points !== null && (!Array.isArray(points) || points.length > 400)) throw new Error("map.points must be a list of at most 400 points");
  const withPoints = map && Array.isArray(points) ? { ...map, points: points as [number, number][] } : map;
  return { ...(pinned ? { pinned } : {}), ...(needsFix ? { needsFix } : {}), ...(withPoints ? { map: withPoints } : {}) };
}

function notifyChanged(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(CH.appLibraryChanged);
  }
}

function mainWindow(): BrowserWindow | null {
  return BrowserWindow.getAllWindows()[0] ?? null;
}

/**
 * Speak `text` with the OS voice through Chromium's speech synthesis, which
 * is available as a global in the Electron main process. The voice list is
 * loaded asynchronously, so an exact language match is tried first and the
 * default voice is used as a fallback.
 */
function speak(text: string, lang: string): boolean {
  try {
    speechSynthesis.cancel();
    const wanted = lang.toLowerCase();
    const voices = speechSynthesis.getVoices();
    const match =
      voices.find((voice) => voice.lang.toLowerCase().startsWith(wanted)) ?? voices.find((voice) => wanted.startsWith(voice.lang.toLowerCase())) ?? null;
    const utterance = new SpeechSynthesisUtterance(text);
    if (match) utterance.voice = match;
    utterance.lang = lang;
    speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/** The project's audio from a file (picked, dropped or downloaded, 1.0.64), then the library is told. */
function importSongAudioFile(project: string, file: string, extra: Record<string, unknown> = {}): MediaOutcome {
  const outcome = importSongAudio(project, file, extra);
  notifyChanged();
  return outcome;
}

/** Settings-table store for the remembered dialog folders. */
const dialogStore = { get: getSetting, set: setSetting };

/**
 * Open dialog that starts in the folder this kind of file was last picked
 * (or dropped) from, and remembers the new folder.
 */
async function pickFile(filters: Electron.FileFilter[], title: string, scope: DialogScope): Promise<string | null> {
  const parent = mainWindow();
  const options: Electron.OpenDialogOptions = { title, filters, properties: ["openFile"], defaultPath: lastDialogDir(dialogStore, scope) };
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;
  rememberDialogPath(dialogStore, scope, result.filePaths[0]);
  return result.filePaths[0];
}

/** Open dialog for several files (reels images), remembering the folder. */
async function pickFiles(filters: Electron.FileFilter[], title: string, scope: DialogScope, multiple: boolean): Promise<string[]> {
  const parent = mainWindow();
  const properties: Electron.OpenDialogOptions["properties"] = multiple ? ["openFile", "multiSelections"] : ["openFile"];
  const options: Electron.OpenDialogOptions = { title, filters, properties, defaultPath: lastDialogDir(dialogStore, scope) };
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return [];
  rememberDialogPath(dialogStore, scope, result.filePaths[0]);
  return result.filePaths;
}

/** A dropped file (validated for this zone) or, without one, the open dialog. */
async function fileFromDropOrDialog(
  dropped: unknown,
  extensions: readonly string[],
  scope: DialogScope,
  filters: Electron.FileFilter[],
  title: string,
): Promise<string | null> {
  if (dropped === undefined || dropped === null) return pickFile(filters, title, scope);
  const file = droppedFile(dropped, extensions, "dropped file");
  rememberDialogPath(dialogStore, scope, file);
  return file;
}

async function pickFolder(title: string): Promise<string | null> {
  const parent = mainWindow();
  const options: Electron.OpenDialogOptions = {
    title,
    properties: ["openDirectory", "createDirectory"],
    defaultPath: lastDialogDir(dialogStore, "folder"),
  };
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
  if (result.canceled || result.filePaths.length === 0) return null;
  rememberDialogPath(dialogStore, "folder", result.filePaths[0], true);
  return result.filePaths[0];
}

async function saveTextFile(options: { defaultName: string; contents: string; filters?: Electron.FileFilter[] }): Promise<string | null> {
  const parent = mainWindow();
  const dialogOptions: Electron.SaveDialogOptions = { defaultPath: saveDefaultPath(dialogStore, options.defaultName), filters: options.filters };
  const result = parent ? await dialog.showSaveDialog(parent, dialogOptions) : await dialog.showSaveDialog(dialogOptions);
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, options.contents, "utf8");
  rememberDialogPath(dialogStore, "save", result.filePath);
  return result.filePath;
}

/**
 * `ipcMain.handle`, except that the operator app (1.0.55) refuses every
 * studio-only channel (STUDIO_ONLY_CHANNELS) instead of running it.
 */
function handle(channel: string, listener: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown): void {
  if (IS_OPERATOR && STUDIO_ONLY_CHANNELS.has(channel)) {
    ipcMain.handle(channel, () => {
      throw studioOnlyError(channel);
    });
    return;
  }
  ipcMain.handle(channel, listener);
}

export function registerIpc(): void {
  ensureDirs();

  handle(CH.appInfo, (): AppInfo => {
    const settings = getSettings();
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: `${process.platform} ${os.release()}`,
      dataDir: app.getPath("userData"),
      archiveDir: settings.archiveDir,
      safeStorage: safeStorage.isEncryptionAvailable(),
    };
  });

  handle(CH.appRescan, (): ReturnType<typeof rescanArchive> => {
    const report = rescanArchive(getSettings().archiveDir);
    notifyChanged();
    return report;
  });

  handle(CH.appOpenExternal, async (_event, url: unknown) => {
    const target = str(url, "url", 2000);
    if (!/^https?:\/\//.test(target)) throw new Error("only http(s) links can be opened externally");
    await shell.openExternal(target);
  });

  handle(CH.appShowItem, (_event, target: unknown) => {
    const file = str(target, "path", 4000);
    if (fs.existsSync(file)) shell.showItemInFolder(file);
    else shell.openPath(path.dirname(file));
  });

  handle(CH.appSaveText, (_event, options: unknown) => {
    const value = obj(options, "options");
    return saveTextFile({
      defaultName: str(value.defaultName, "defaultName", 300),
      contents: str(value.contents, "contents", 20 * 1024 * 1024),
      filters: Array.isArray(value.filters) ? (value.filters as Electron.FileFilter[]) : undefined,
    });
  });

  handle(CH.settingsGet, (): Settings => getSettings());
  handle(CH.settingsSet, (_event, patch: unknown): Settings => {
    const next = updateSettings(obj(patch, "settings") as Partial<Settings>);
    notifyChanged();
    return next;
  });

  handle(CH.settingsPickFolder, async (_event, title: unknown) => pickFolder(str(title, "title", 200)));

  handle(CH.libraryList, () => {
    const settings = getSettings();
    return listLibrary(settings.archiveDir, app.getPath("userData"));
  });

  handle(CH.workExport, async (_event, projectId: unknown, note: unknown, recipients: unknown) => {
    const project = id(projectId, "projectId");
    const settings = getSettings();
    if (!settings.operatorName.trim()) throw new Error("enter your name in Settings first: it goes into every work package / اول نام خود را در تنظیمات بنویسید");
    const content = readProjectContent(loadProject(project));
    if (isReeTalkContent(content)) throw new Error("only songs travel in a work package / فقط آهنگ در بستهٔ کار می‌رود");
    // 1.0.57: the studio seals a package to the operators it names; an operator package always goes to the studio.
    const readers: WorkReader[] = [];
    if (!IS_OPERATOR) {
      const wanted = Array.isArray(recipients) ? recipients.slice(0, 6).map((item) => str(item, "recipient", 64)) : [];
      if (wanted.length === 0) throw new Error("choose the operator this package goes to / اپراتور گیرنده را انتخاب کنید");
      for (const fingerprint of wanted) {
        const known = findOperator(fingerprint);
        if (!known || known.status !== "trusted") throw new Error("the chosen operator is not trusted in Settings / اپراتور انتخاب‌شده در تنظیمات مورد اعتماد نیست");
        readers.push({ fingerprint: known.fingerprint, boxPub: Buffer.from(known.boxPub, "base64") });
      }
    }
    const name = workFileName(content.songId, content.targetLanguage, new Date());
    const dir = settings.workDir && fs.existsSync(settings.workDir) ? settings.workDir : lastDialogDir(dialogStore, "work");
    const parent = mainWindow();
    const options: Electron.SaveDialogOptions = {
      title: "Save the work package / ذخیرهٔ بستهٔ کار",
      defaultPath: dir ? path.join(dir, name) : name,
      filters: [{ name: "Reedance work package", extensions: [WORK_EXTENSION] }],
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    const target = result.filePath.toLowerCase().endsWith(`.${WORK_EXTENSION}`) ? result.filePath : `${result.filePath}.${WORK_EXTENSION}`;
    rememberDialogPath(dialogStore, "work", target);
    const outcome = writeWorkPackage(project, target, {
      operatorName: settings.operatorName,
      note: note === undefined || note === null ? "" : str(note, "note", 4000),
      appVersion: app.getVersion(),
      readers,
    });
    updateSettings({ workDir: path.dirname(target) });
    notifyChanged();
    return outcome;
  });

  handle(CH.workPreview, async (_event, dropped: unknown) => {
    const file = await fileFromDropOrDialog(dropped, WORK_EXTENSIONS, "work", [{ name: "Reedance work package", extensions: [...WORK_EXTENSIONS] }], "Open a work package (*.rdwork)");
    if (!file) return null;
    return previewWorkFile(file);
  });

  handle(CH.workImport, (_event, ticket: unknown, confirm: unknown) => {
    const raw = confirm && typeof confirm === "object" ? (confirm as Record<string, unknown>) : {};
    const accepted: WorkImportConfirm = { trustNew: raw.trustNew === true, acceptLegacy: raw.acceptLegacy === true };
    const outcome = importWorkPackage(ticketPath(str(ticket, "ticket", 64)), accepted);
    notifyChanged();
    return outcome;
  });

  handle(CH.workOrigin, (_event, projectId: unknown) => workOrigin(id(projectId, "projectId")));

  // Work-package identity and the studio's operator list (1.0.57).
  handle(CH.workIdentity, () => identityInfo());
  handle(CH.workResetIdentity, () => resetOperatorIdentity());
  handle(CH.workSaveIdentityCard, async () => {
    const settings = getSettings();
    const card = buildIdentityCard(settings.operatorName);
    const slug = card.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "operator";
    return saveTextFile({
      defaultName: `${slug}.${WORK_ID_EXTENSION}`,
      contents: `${JSON.stringify(card, null, 2)}\n`,
      filters: [{ name: "Reedance identity card", extensions: [WORK_ID_EXTENSION] }],
    });
  });
  handle(CH.workOperators, () => listOperators());
  handle(CH.workAddOperatorCard, async (_event, dropped: unknown) => {
    const file = await fileFromDropOrDialog(dropped, WORK_ID_EXTENSIONS, "work", [{ name: "Reedance identity card", extensions: [...WORK_ID_EXTENSIONS] }], "Add an operator (*.rdid)");
    if (!file) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileLimited(file, 64 * 1024).toString("utf8"));
    } catch {
      throw new Error("not a Reedance identity card / این فایل کارت هویت نیست");
    }
    const card = parseIdentityCard(parsed);
    const known = findOperator(card.fingerprint);
    if (known?.status === "blocked") throw new Error("this operator is blocked; unblock it in the list first / این اپراتور مسدود است");
    return rememberOperator({ fingerprint: card.fingerprint, name: card.name, signPub: card.signPub, boxPub: card.boxPub, source: "card" });
  });
  handle(CH.workSetOperatorStatus, (_event, fingerprint: unknown, status: unknown) => {
    if (status !== "trusted" && status !== "blocked") throw new Error("status must be trusted or blocked");
    return setOperatorStatus(str(fingerprint, "fingerprint", 64), status);
  });
  handle(CH.workRemoveOperator, (_event, fingerprint: unknown) => removeOperator(str(fingerprint, "fingerprint", 64)));

  handle(CH.projectImport, (_event, dropped: unknown) => {
    return (async () => {
      const file = await fileFromDropOrDialog(dropped, DRAFT_EXTENSIONS, "draft", [{ name: "Reedance draft", extensions: ["json"] }], "Import *.rddraft.json");
      if (!file) return null;
      // A ReeView film JSON (1.0.50) goes to the ReeView section, whatever its name.
      if (fs.statSync(file).size <= REEVIEW_DRAFT_MAX_BYTES && looksLikeReeview(fs.readFileSync(file))) {
        if (IS_OPERATOR) throw new Error("this is a ReeView film JSON; ReeView is only in Reedance Studio / این JSON فیلم ری‌ویو است و فقط در استودیو باز می‌شود");
        const outcome = importReeviewDraft(file);
        notifyChanged();
        return { projectId: outcome.projectId, songId: outcome.projectId, title: outcome.title, issues: [], warnings: [], kind: "reeview" as const };
      }
      const stat = fs.statSync(file);
      if (stat.size > DRAFT_MAX) throw new Error("draft is larger than 4 MiB");
      const outcome = importDraftFile(file);
      notifyChanged();
      return outcome;
    })();
  });

  handle(CH.projectCreate, (_event, input: unknown) => {
    const value = obj(input, "input");
    const language = str(value.targetLanguage, "targetLanguage", 2);
    if (!isTargetLanguage(language)) throw new Error(`targetLanguage must be one of: ${SUPPORTED_LANGUAGES.join(", ")}`);
    if (!["A1", "A2", "B1", "B2", "C1", "C2"].includes(str(value.level, "level", 2))) {
      throw new Error("level must be A1..C2");
    }
    const outcome = createEmptyDraft({
      songId: str(value.songId, "songId", 80),
      title: str(value.title, "title", 300),
      artist: str(value.artist, "artist", 300),
      targetLanguage: language as TargetLanguage,
      locale: str(value.locale, "locale", 32),
      level: str(value.level, "level", 2) as "A1" | "A2" | "B1" | "B2" | "C1" | "C2",
    });
    notifyChanged();
    return outcome;
  });

  handle(CH.projectGet, (_event, projectId: unknown) => getProjectDetail(id(projectId, "projectId")));

  handle(CH.projectSaveContent, (_event, projectId: unknown, content: unknown) => {
    const detail = saveContent(id(projectId, "projectId"), obj(content, "content") as unknown as ProjectContent);
    notifyChanged();
    return detail;
  });

  handle(CH.projectReplaceDraft, async (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    const file = await pickFile(
      [{ name: "Reedance / ReeTalk draft", extensions: ["json"] }],
      "Replace the project JSON (same id) — audio, cover and timings are kept",
      "draft",
    );
    if (!file) return null;
    if (fs.statSync(file).size > DRAFT_MAX) throw new Error("draft is larger than 4 MiB");
    const outcome = replaceDraftFile(project, file);
    notifyChanged();
    return outcome;
  });

  handle(CH.projectSaveRights, (_event, projectId: unknown, rights: unknown) => {
    const detail = saveRights(id(projectId, "projectId"), obj(rights, "rights") as unknown as RightsChecklist);
    notifyChanged();
    return detail;
  });

  handle(CH.projectSetHostFileName, (_event, projectId: unknown, fileName: unknown) => {
    const project = id(projectId, "projectId");
    const value = fileName === null || fileName === undefined ? null : str(fileName, "fileName", 80);
    setHostFileName(getProjectDetail(project).summary.songId, value);
    notifyChanged();
    return getProjectDetail(project);
  });

  handle(CH.projectSetAccess, (_event, projectId: unknown, tier: unknown) => {
    const project = id(projectId, "projectId");
    setContentAccess(getProjectDetail(project).summary.songId, accessArg(tier, false) ?? null, project);
    notifyChanged();
    return getProjectDetail(project);
  });

  // Library card "folder" button: the package folder, created when nothing was exported yet.
  handle(CH.projectOpenFolder, async (_event, projectId: unknown) => {
    const dir = projectPackageDir(id(projectId, "projectId"), getSettings().archiveDir);
    fs.mkdirSync(dir, { recursive: true });
    const failure = await shell.openPath(dir);
    if (failure) throw new Error(failure);
    return dir;
  });

  handle(CH.projectRemove, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    removeProject(project);
    try {
      removeReelsDoc(project);
    } catch {
      /* reels specs are promotion extras; a leftover file is harmless */
    }
    try {
      removeClassStore(project);
    } catch {
      /* class timings are rebuilt from the audio; a leftover file is harmless */
    }
    try {
      removeVoicesStore(project);
    } catch {
      /* the voices store only holds recordings; a leftover file is harmless */
    }
    notifyChanged();
  });

  handle(CH.mediaSelectAudio, async (_event, projectId: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const file = await fileFromDropOrDialog(
      dropped,
      AUDIO_EXTENSIONS,
      "media",
      [{ name: "Audio", extensions: [...AUDIO_EXTENSIONS] }],
      "Select the song audio from this computer",
    );
    if (!file) return null;
    return importSongAudioFile(project, file);
  });

  handle(CH.mediaCoverFromAudio, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    if (isReeTalkContent(readProjectContent(loadProject(project)))) throw new Error("only a song's audio carries a cover / فقط فایل آهنگ کاور دارد");
    const media = readMedia(project)?.media;
    if (!media) throw new Error("select the song audio first / اول فایل آهنگ را انتخاب کنید");
    const { media: updated, report } = applyEmbeddedCover(project, media, { force: true });
    if (report.status === "none") throw new Error("this song file has no cover in its metadata / این فایل آهنگ در متادیتایش کاور ندارد");
    if (report.status === "unusable") throw new Error(report.reason ?? "the picture in the song file cannot be used");
    if (report.status === "applied") {
      saveMedia(project, updated, false);
      audit(project, "cover-from-audio", "operator", { bytes: report.bytes, extension: report.extension });
      flushNow();
      notifyChanged();
    }
    return { media: updated, warnings: [], durationSource: "container" as const, cover: report };
  });

  /* ---- «دانلود آهنگ از لینک» (1.0.64): spotDL finds, yt-dlp downloads (1.0.65), in both apps ---- */

  const downloadProgress = (event: Electron.IpcMainInvokeEvent) => (payload: DownloadProgress): void => {
    if (!event.sender.isDestroyed()) event.sender.send(CH.downloadProgress, payload);
  };

  handle(CH.downloadStatus, () => downloaderStatus());

  handle(CH.downloadSetOptions, (_event, patch: unknown) => {
    setDownloaderOptions(obj(patch, "options"));
    return downloaderStatus();
  });

  handle(CH.downloadSetSpotifySecret, (_event, secret: unknown) => {
    setSpotifySecret(secret === null ? null : str(secret, "secret", 200));
    return downloaderStatus();
  });

  handle(CH.downloadChooseFolder, async () => {
    const folder = await pickFolder("Where should downloaded songs be saved?");
    if (!folder) return null;
    setDownloaderOptions({ folder });
    return downloaderStatus();
  });

  handle(CH.downloadChooseCookies, async () => {
    const parent = mainWindow();
    const options: Electron.OpenDialogOptions = { title: "YouTube cookies.txt (Netscape format)", filters: [{ name: "cookies.txt", extensions: ["txt"] }], properties: ["openFile"] };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return null;
    const head = readFileLimited(result.filePaths[0], 8 * 1024 * 1024).subarray(0, 4096).toString("utf8");
    if (!/Netscape HTTP Cookie File|^\.?[a-z0-9.-]+\t(TRUE|FALSE)\t/im.test(head)) {
      throw new Error("this is not a Netscape cookies.txt (export it with a «Get cookies.txt» browser extension) / این فایل cookies.txt با قالب Netscape نیست");
    }
    setDownloaderOptions({ cookieFile: result.filePaths[0] });
    return downloaderStatus();
  });

  handle(CH.downloadRun, async (event, text: unknown) => {
    const links = parseDownloadLinks(str(text, "links", 60_000));
    return runDownload(links, { onProgress: downloadProgress(event) });
  });

  handle(CH.downloadToProject, async (event, projectId: unknown, query: unknown) => {
    const project = id(projectId, "projectId");
    if (isReeTalkContent(readProjectContent(loadProject(project)))) throw new Error("only a song is downloaded from a link / فقط آهنگ از لینک دانلود می‌شود");
    const link = parseDownloadLink(str(query, "link", 1000));
    if (!link.single && link.kind !== "spotify-short") {
      throw new Error("a project takes one song: give the link of the track, not of an album or playlist / پروژه یک آهنگ می‌گیرد؛ لینک خود آهنگ را بدهید، نه آلبوم یا پلی‌لیست");
    }
    const result = await runDownload([link], { onProgress: downloadProgress(event) });
    if (result.cancelled || result.files.length === 0) return { result };
    if (result.files.length > 1) {
      result.failures.push({
        code: "bad-link",
        messageFa: `این لینک ${result.files.length} آهنگ داشت؛ همه در پوشهٔ دانلود ذخیره شدند. آهنگ درست را با «انتخاب فایل آهنگ» بدهید.`,
        messageEn: `The link had ${result.files.length} songs; all were saved in the download folder. Give the right one with "Select audio file".`,
        detail: result.files.map((file) => file.name).join("\n"),
      });
      return { result };
    }
    const file = result.files[0];
    const outcome = importSongAudioFile(project, file.path, { downloadedFrom: link.kind === "search" ? "search" : link.query });
    return { result, file, outcome };
  });

  handle(CH.downloadCancel, () => cancelDownload());

  handle(CH.downloadShowFile, (_event, file: unknown) => {
    const target = path.resolve(str(file, "file", 4000));
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error("the file is no longer there / فایل دیگر آنجا نیست");
    shell.showItemInFolder(target);
  });

  handle(CH.downloadOpenFolder, async () => {
    const folder = downloadFolder();
    fs.mkdirSync(folder, { recursive: true });
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
    return folder;
  });

  handle(CH.downloadCheckUpdate, () => checkEngineUpdate());

  handle(CH.downloadUpdate, async (event) => {
    await updateEngine(downloadProgress(event));
    return downloaderStatus();
  });

  handle(CH.downloadResetEngine, () => {
    resetEngine();
    return downloaderStatus();
  });

  handle(CH.mediaSelectCover, async (_event, projectId: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const file = await fileFromDropOrDialog(
      dropped,
      IMAGE_EXTENSIONS,
      "media",
      [{ name: "Cover image", extensions: [...IMAGE_EXTENSIONS] }],
      "Select the cover art from this computer",
    );
    if (!file) return null;
    const media = readMedia(project)?.media;
    if (!media) throw new Error("select the audio before the cover");
    // The original file is copied byte-for-byte (no resize, no re-encode);
    // only Android's pixel limits for this content kind are enforced.
    const limits = isReeTalkContent(readProjectContent(loadProject(project))) ? COVER_LIMITS.reetalk : COVER_LIMITS.song;
    const updated = importCover(project, file, media, limits);
    saveMedia(project, updated, false);
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "container" as const };
  });

  handle(CH.mediaSelectStoryAudio, async (_event, projectId: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const media = readMedia(project)?.media;
    if (!media) throw new Error("select the song audio before the story audio");
    const file = await fileFromDropOrDialog(
      dropped,
      AUDIO_EXTENSIONS,
      "media",
      [{ name: "Story audio", extensions: [...AUDIO_EXTENSIONS] }],
      "Select the story narration audio from this computer",
    );
    if (!file) return null;
    loadProject(project);
    const updated = importStoryAudio(project, file, media);
    saveMedia(project, updated, false);
    audit(project, "story-audio-import", "operator", { file: path.basename(file) });
    flushNow();
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "container" as const };
  });

  handle(CH.mediaRemoveCover, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    // Kept in media-history first: the removal can be undone.
    const updated = removeCoverKept(project);
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "container" as const };
  });

  handle(CH.mediaRemoveStoryAudio, (_event, projectId: unknown) => {
    // Kept in media-history first: the removal (and the story timings) can be undone.
    const updated = removeStoryAudioKept(id(projectId, "projectId"));
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "container" as const };
  });

  // Undo / redo of a media change (1.0.39).
  handle(CH.mediaRestore, (_event, projectId: unknown, slot: unknown, target: unknown) => {
    const project = id(projectId, "projectId");
    if (slot !== "audio" && slot !== "cover" && slot !== "story") throw new Error("slot must be audio, cover or story");
    let ref: MediaFileRef | null = null;
    if (target !== null && target !== undefined) {
      const value = obj(target, "target");
      ref = { sha256: str(value.sha256, "sha256", 64), extension: str(value.extension, "extension", 8) };
    }
    const updated = restoreMedia(project, slot, ref, getSettings().archiveDir);
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "container" as const };
  });

  handle(CH.mediaReportDuration, (_event, projectId: unknown, durationMs: unknown, kind: unknown) => {
    const project = id(projectId, "projectId");
    const media = readMedia(project)?.media;
    if (!media) throw new Error("no audio selected");
    const which = kind === "story-audio" ? "story-audio" : "audio";
    // The decoder measurement wins over a wrong container header (see
    // reconcileDecodedDuration); within tolerance nothing changes.
    const updated = reconcileDecodedDuration(media, num(durationMs, "durationMs", 1), which);
    if (!updated) return { media, warnings: [], durationSource: "container" as const };
    saveMedia(project, updated, false);
    notifyChanged();
    return { media: updated, warnings: [], durationSource: "decoder" as const };
  });

  handle(CH.mediaPlayUrl, (_event, projectId: unknown, kind: unknown) => {
    const project = id(projectId, "projectId");
    const media = readMedia(project)?.media;
    if (!media) return null;
    if (kind === "cover") return media.coverPath ? `rdmedia://media/cover/${project}` : null;
    if (kind === "story-audio") return media.storyAudioPath ? `rdmedia://media/story-audio/${project}` : null;
    return `rdmedia://media/audio/${project}`;
  });

  handle(CH.mediaBytes, (_event, projectId: unknown, kind: unknown) => {
    const project = id(projectId, "projectId");
    const media = readMedia(project)?.media;
    if (!media) return null;
    if (kind === "cover") {
      if (!media.coverPath || !fs.existsSync(media.coverPath)) return null;
      const cover = fs.readFileSync(media.coverPath);
      return cover.buffer.slice(cover.byteOffset, cover.byteOffset + cover.byteLength);
    }
    if (kind === "story-audio") {
      if (!media.storyAudioPath || !fs.existsSync(media.storyAudioPath)) return null;
      const story = fs.readFileSync(media.storyAudioPath);
      return story.buffer.slice(story.byteOffset, story.byteOffset + story.byteLength);
    }
    const file = media.audioPath;
    if (!file || !fs.existsSync(file)) return null;
    const stat = fs.statSync(file);
    if (stat.size > 256 * 1024 * 1024) throw new Error("media file is too large for waveform analysis");
    const bytes = fs.readFileSync(file);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  });

  handle(CH.mediaSpeak, (_event, input: unknown): boolean => {
    const value = obj(input, "input");
    const text = str(value.text, "text", 20_000);
    const lang = str(value.lang, "lang", 32);
    if (!text.trim()) return false;
    return speak(text, lang);
  });

  handle(CH.marksSave, (_event, projectId: unknown, marks: unknown) => {
    const project = id(projectId, "projectId");
    if (!Array.isArray(marks)) throw new Error("marks must be an array");
    if (marks.length > 500) throw new Error("too many marks in one call");
    const patch = marks.map((raw) => {
      const value = obj(raw, "mark");
      const startMs = value.startMs === null ? null : num(value.startMs, "startMs", 0);
      const endMs = value.endMs === null || value.endMs === undefined ? null : num(value.endMs, "endMs", 0);
      // 1.0.40: where the timing came from (absent = the operator's own).
      const source = value.source === undefined || value.source === null ? undefined : str(value.source, "source", 16);
      if (source !== undefined && source !== "manual" && source !== "imported" && source !== "whisper")
        throw new Error("source must be manual, imported or whisper");
      const confidence = value.confidence === undefined || value.confidence === null ? null : num(value.confidence, "confidence", 0);
      if (confidence !== null && confidence > 1) throw new Error("confidence must be between 0 and 1");
      return { lineId: id(value.lineId, "lineId"), startMs, endMs, source, confidence } as MarkPatch;
    });
    const content = readProjectContent(loadProject(project));
    saveMarks(project, patch, readMedia(project)?.media ?? null, content);
    notifyChanged();
    return getProjectDetail(project);
  });

  handle(CH.marksLoadLyricSync, async (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    const file = await pickFile(
      [{ name: "Synced Reedance draft (*.rddraft.json)", extensions: ["json"] }],
      "Take the timings from a synced draft (lyrics[].sync)",
      "draft",
    );
    if (!file) return null;
    return loadLyricSyncFor(project, file);
  });

  handle(CH.marksSearchLrclib, async (_event, query: unknown) => {
    const value = obj(query, "query") as Record<string, unknown>;
    return searchLrclib(
      {
        trackName: typeof value.trackName === "string" ? value.trackName : "",
        artistName: typeof value.artistName === "string" ? value.artistName : "",
        albumName: typeof value.albumName === "string" ? value.albumName : "",
        durationSec: typeof value.durationSec === "number" ? value.durationSec : null,
      },
      { version: app.getVersion() },
    );
  });

  handle(CH.marksDistribute, (_event, projectId: unknown) => {
    const detail = distributeMarks(id(projectId, "projectId"));
    notifyChanged();
    return detail;
  });

  handle(CH.storyMarksSave, (_event, projectId: unknown, marks: unknown) => {
    const project = id(projectId, "projectId");
    if (!Array.isArray(marks)) throw new Error("marks must be an array");
    if (marks.length > 1500) throw new Error("too many marks in one call");
    const patch = marks.map((raw) => {
      const value = obj(raw, "mark");
      const startMs = value.startMs === null ? null : num(value.startMs, "startMs", 0);
      const endMs = value.endMs === null || value.endMs === undefined ? null : num(value.endMs, "endMs", 0);
      return { lineId: id(value.lineId, "lineId"), startMs, endMs };
    });
    saveStoryMarks(project, patch);
    notifyChanged();
    return getProjectDetail(project);
  });

  handle(CH.storyMarksDistribute, (_event, projectId: unknown) => {
    const detail = distributeStoryMarks(id(projectId, "projectId"));
    notifyChanged();
    return detail;
  });

  /* ---- Automatic story sync (1.0.16) ---- */
  const modelId = (value: unknown): AutoSyncModelId => {
    const text = str(value, "modelId", 40);
    if (!autoSyncModel(text)) throw new Error(`unknown model ${text}`);
    return text as AutoSyncModelId;
  };

  handle(CH.autoSyncStatus, () => autoSyncStatus());

  handle(CH.autoSyncDownload, (event, model: unknown) =>
    autoSyncDownload(modelId(model), (payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.autoSyncProgress, payload);
    }),
  );

  handle(CH.autoSyncDelete, (_event, model: unknown) => autoSyncDelete(modelId(model)));

  handle(CH.autoSyncCancel, () => autoSyncCancel());

  handle(CH.autoSyncRun, (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "input");
    const raw = value.pcm;
    if (!(raw instanceof Uint8Array)) throw new Error("pcm must be bytes");
    const sampleRate = num(value.sampleRate, "sampleRate", 8000, 48000);
    if (raw.byteLength % 2 !== 0 || raw.byteLength < sampleRate * 2) throw new Error("pcm is too short or not 16-bit");
    if (raw.byteLength > sampleRate * 2 * 60 * 30) throw new Error("the recording is longer than 30 minutes");
    const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const fresh = value.fresh === undefined ? false : bool(value.fresh, "fresh");
    if (value.target !== undefined && !["story", "lyrics", "class-teacher", "class-model", "voices"].includes(value.target as string)) {
      throw new Error("target must be story, lyrics, class-teacher, class-model or voices");
    }
    const target = value.target as "story" | "lyrics" | "class-teacher" | "class-model" | "voices" | undefined;
    const vocals = value.vocals === undefined ? false : bool(value.vocals, "vocals");
    let vocalSource: string | undefined;
    if (value.vocalSource !== undefined) {
      vocalSource = str(value.vocalSource, "vocalSource", 40);
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(vocalSource)) throw new Error("invalid vocalSource");
    }
    return autoSyncRun(project, { pcm, sampleRate, modelId: modelId(value.modelId), fresh, target, vocals, vocalSource }, (payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.autoSyncProgress, payload);
    });
  });

  /* ---- Neural vocal separator for the lyric sync (1.0.37) ---- */
  handle(CH.autoSyncSeparatorDownload, (event) =>
    autoSyncSeparatorDownload((payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.autoSyncProgress, payload);
    }),
  );

  handle(CH.autoSyncSeparatorDelete, () => autoSyncSeparatorDelete());

  handle(CH.autoSyncSeparate, (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "input");
    const raw = value.pcm;
    if (!(raw instanceof Uint8Array)) throw new Error("pcm must be bytes");
    const sampleRate = num(value.sampleRate, "sampleRate", 8000, 96000);
    const channels = num(value.channels, "channels", 1, 2) as 1 | 2;
    if (!Number.isInteger(sampleRate) || !Number.isInteger(channels)) throw new Error("sampleRate and channels must be integers");
    const frameBytes = 2 * channels;
    if (raw.byteLength % frameBytes !== 0 || raw.byteLength < sampleRate * frameBytes) throw new Error("pcm is too short or not 16-bit");
    if (raw.byteLength > sampleRate * frameBytes * 60 * 15) throw new Error("the song is longer than 15 minutes");
    if (!isSeparatorQuality(value.quality)) throw new Error("quality must be fast or full");
    const fresh = value.fresh === undefined ? false : bool(value.fresh, "fresh");
    const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    return autoSyncSeparate(project, { pcm, sampleRate, channels, quality: value.quality, fresh }, (payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.autoSyncProgress, payload);
    });
  });

  /* ---- Google AI Studio keys: any number of speech and image keys (1.0.22) ---- */
  const kindOf = (value: unknown): ApiKeyKind => {
    if (!isApiKeyKind(value)) throw new Error("key kind must be tts or image");
    return value;
  };
  const slot = (value: unknown): number => num(value, "slot", 0, KEY_SLOT_MAX);
  const listStatus = (kind: ApiKeyKind): KeyListStatus => keyListStatus(kind, storedKeyInfo(kind));
  const ttsStatus = (): TtsStatus => keyStatus(storedKeyInfo("tts"), ttsModel());
  /** Model a key test checks: the selected TTS model or image model. */
  const testedModel = (kind: ApiKeyKind): { model: string; family: RegExp } =>
    kind === "image" ? { model: imageModel(), family: /image|banana/i } : { model: ttsModel(), family: /tts/i };
  const testKey = async (kind: ApiKeyKind, index: number): Promise<TtsTestResult> => {
    const key = loadApiKey(kind, index);
    const { model, family } = testedModel(kind);
    const result = { ...(await testConnection(nodeTransport, key.key, model, family)), slot: index };
    if (result.ok) KeyRing.clearInvalid(dbKeyStateStoreFor(kind), key.fp);
    if (result.ok && kind === "image") {
      result.message +=
        " — listing the model does not prove billing is on; image models have no free tier / فهرست شدن مدل یعنی دسترسی، نه لزوماً فعال بودن پرداخت؛ مدل‌های تصویر سطح رایگان ندارند.";
    }
    return result;
  };

  handle(CH.keysStatus, (_event, kind: unknown) => listStatus(kindOf(kind)));
  handle(CH.keysAdd, (_event, kind: unknown, keys: unknown): KeyAddResult => {
    const which = kindOf(kind);
    const outcome = keyList(which).add(str(keys, "keys", 200_000));
    return { status: listStatus(which), added: outcome.added, duplicates: outcome.duplicates, invalid: outcome.invalid };
  });
  handle(CH.keysRemove, (_event, kind: unknown, index: unknown) => {
    const which = kindOf(kind);
    keyList(which).remove(slot(index));
    return listStatus(which);
  });
  handle(CH.keysReset, (_event, kind: unknown, index: unknown) => {
    const which = kindOf(kind);
    const entry = storedKeyInfo(which).find((key) => key.slot === slot(index));
    if (entry) KeyRing.reset(dbKeyStateStoreFor(which), entry.fp);
    return listStatus(which);
  });
  handle(CH.keysTest, (_event, kind: unknown, index: unknown) => testKey(kindOf(kind), slot(index)));
  handle(CH.keysTestAll, async (_event, kind: unknown) => {
    const which = kindOf(kind);
    const results: TtsTestResult[] = [];
    for (const entry of storedKeyInfo(which)) {
      try {
        results.push(await testKey(which, entry.slot));
      } catch (error) {
        results.push({
          slot: entry.slot,
          ok: false,
          status: 0,
          model: testedModel(which).model,
          modelAvailable: false,
          models: [],
          latencyMs: 0,
          message: (error as Error).message,
        });
      }
    }
    return results;
  });

  /* ---- Gemini speech generation (1.0.20) ---- */
  let ttsAbort: AbortController | null = null;

  handle(CH.ttsStatus, () => ttsStatus());
  handle(CH.ttsSetModel, (_event, model: unknown) => {
    if (!isTtsModel(model)) throw new Error("unknown TTS model");
    setTtsModel(model);
    return ttsStatus();
  });
  handle(CH.ttsPlan, (_event, projectId: unknown, target: unknown) => {
    if (target !== "dialogue" && target !== "story") throw new Error("target must be dialogue or story");
    return planForProject(id(projectId, "projectId"), target);
  });
  handle(CH.ttsGenerate, async (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "input");
    const target = value.target;
    const mode = value.mode;
    const pace = value.pace ?? "natural";
    if (target !== "dialogue" && target !== "story") throw new Error("target must be dialogue or story");
    if (mode !== "together" && mode !== "per-line") throw new Error("mode must be together or per-line");
    if (pace !== "natural" && pace !== "slow") throw new Error("pace must be natural or slow");
    const rawVoices = obj(value.voices ?? {}, "voices");
    const voices: Record<string, TtsVoiceName> = {};
    for (const [speaker, voice] of Object.entries(rawVoices)) {
      if (!isTtsVoice(voice)) throw new Error(`unknown voice ${String(voice)}`);
      voices[id(speaker, "speaker")] = voice;
    }
    if (ttsAbort) throw new Error("a speech generation is already running / یک ساخت صدا در حال اجراست");
    const ring = new KeyRing(loadApiKeys("tts"), dbKeyStateStore);
    ttsAbort = new AbortController();
    try {
      const result = await generateForProject(
        project,
        { target, mode, pace, voices },
        ring,
        nodeTransport,
        (payload) => {
          if (!event.sender.isDestroyed()) event.sender.send(CH.ttsProgress, payload);
        },
        ttsAbort.signal,
      );
      notifyChanged();
      return result;
    } finally {
      ttsAbort = null;
    }
  });
  handle(CH.ttsCancel, () => {
    ttsAbort?.abort();
  });
  handle(CH.ttsVoiceSample, async (_event, voice: unknown) => {
    if (!isTtsVoice(voice)) throw new Error("unknown voice");
    const mp3 = await voiceSample(voice, new KeyRing(loadApiKeys("tts"), dbKeyStateStore), ttsModel(), nodeTransport);
    return mp3.buffer.slice(mp3.byteOffset, mp3.byteOffset + mp3.byteLength);
  });
  handle(CH.ttsConvertWav, (_event, projectId: unknown, kind: unknown) => {
    if (kind !== "audio" && kind !== "story-audio") throw new Error("kind must be audio or story-audio");
    const result = convertProjectWavToMp3(id(projectId, "projectId"), kind);
    notifyChanged();
    return result;
  });

  /* ---- Gemini cover illustrations for ReeTalk (1.0.22) ---- */
  let imageAbort: AbortController | null = null;
  const imageStatus = (): ImageStatus => ({
    keys: storedKeyInfo("image").length,
    ttsKeys: storedKeyInfo("tts").length,
    model: imageModel(),
    size: imageSize(),
  });
  const imageRing = (): KeyRing => new KeyRing(loadApiKeys("image"), dbKeyStateStoreFor("image"));
  const runImage = async <T>(work: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (imageAbort) throw new Error("an image request is already running / یک درخواست تصویر در حال اجراست");
    imageAbort = new AbortController();
    try {
      return await work(imageAbort.signal);
    } finally {
      imageAbort = null;
    }
  };

  handle(CH.imageStatus, () => imageStatus());
  handle(CH.imageSetOptions, (_event, input: unknown) => {
    const value = obj(input, "options");
    if (value.model !== undefined && !isImageModel(value.model)) throw new Error("unknown image model");
    if (value.size !== undefined && !isImageSize(value.size)) throw new Error("size must be 1K or 2K");
    setImageOptions({ model: isImageModel(value.model) ? value.model : undefined, size: isImageSize(value.size) ? value.size : undefined });
    return imageStatus();
  });
  handle(CH.imagePlan, (_event, projectId: unknown) => planCover(id(projectId, "projectId")));
  handle(CH.imageSaveScene, (_event, projectId: unknown, scene: unknown) => {
    const project = id(projectId, "projectId");
    loadProject(project);
    saveScene(project, str(scene, "scene", SCENE_MAX_CHARS * 2));
  });
  handle(CH.imageWriteScene, (event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    const content = readProjectContent(loadProject(project));
    if (!isReeTalkContent(content)) throw new Error("cover images are made for ReeTalk dialogues");
    const rings: KeyRing[] = [];
    if (storedKeyInfo("image").length > 0) rings.push(imageRing());
    if (storedKeyInfo("tts").length > 0) rings.push(new KeyRing(loadApiKeys("tts"), dbKeyStateStore));
    if (rings.length === 0) throw new Error("add an API key in Settings first / اول در تنظیمات کلید API وارد کنید");
    return runImage((signal) =>
      writeScene(
        content,
        rings,
        nodeTransport,
        {
          onWait: (seconds) => {
            if (!event.sender.isDestroyed()) event.sender.send(CH.imageProgress, { phase: "wait", waitSeconds: seconds });
          },
        },
        signal,
      ),
    );
  });
  handle(CH.imageGenerate, (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "input");
    const scene = str(value.scene, "scene", SCENE_MAX_CHARS * 2);
    const prompt = value.prompt === undefined ? undefined : str(value.prompt, "prompt", 12_000);
    const ring = imageRing();
    return runImage((signal) =>
      generateCover(
        project,
        { scene, prompt },
        ring,
        nodeTransport,
        { model: imageModel(), size: imageSize() },
        (payload) => {
          if (!event.sender.isDestroyed()) event.sender.send(CH.imageProgress, payload);
        },
        signal,
      ),
    );
  });
  handle(CH.imageApply, (_event, projectId: unknown, token: unknown) => {
    const project = id(projectId, "projectId");
    const media = applyCover(project, str(token, "token", 64));
    notifyChanged();
    return { media, warnings: [], durationSource: "container" as const };
  });
  handle(CH.imageCancel, () => {
    imageAbort?.abort();
  });

  handle(CH.marksSetReviewed, (_event, projectId: unknown, lineIds: unknown, reviewed: unknown) => {
    const project = id(projectId, "projectId");
    if (!Array.isArray(lineIds) || lineIds.length > 500) throw new Error("lineIds must be an array");
    const detail = setReviewed(
      project,
      lineIds.map((value) => id(value, "lineId")),
      bool(reviewed, "reviewed"),
    );
    notifyChanged();
    return detail;
  });

  handle(CH.reviewApprove, (_event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "approval");
    const detail = approveProject(project, str(value.approver, "approver", 120), str(value.note, "note", 2000));
    notifyChanged();
    return detail;
  });

  handle(CH.reviewRevoke, (_event, projectId: unknown) => {
    const detail = revokeApproval(id(projectId, "projectId"), "operator");
    notifyChanged();
    return detail;
  });

  handle(CH.exportPreflight, (_event, projectId: unknown) => {
    return getProjectDetail(id(projectId, "projectId")).preflight;
  });

  handle(CH.exportQuick, (_event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const raw = input === undefined || input === null ? {} : obj(input, "input");
    const outcome = runQuickExport(
      project,
      {
        displayVersion: raw.displayVersion === undefined ? undefined : str(raw.displayVersion, "displayVersion", 32),
        manifestBaseUrl: raw.manifestBaseUrl === undefined ? undefined : str(raw.manifestBaseUrl, "manifestBaseUrl", 300),
        access: accessArg(raw.access, true),
      },
      { archiveRoot: getSettings().archiveDir },
    );
    notifyChanged();
    return outcome;
  });

  handle(CH.exportRun, (_event, projectId: unknown, options: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(options, "options");
    const outcome = runExport(
      project,
      {
        encryptionKeyId: str(value.encryptionKeyId, "encryptionKeyId", 32),
        signatureKeyId: str(value.signatureKeyId, "signatureKeyId", 32),
        displayVersion: str(value.displayVersion, "displayVersion", 32),
        manifestBaseUrl: str(value.manifestBaseUrl, "manifestBaseUrl", 300),
        access: accessArg(value.access, true),
      },
      { archiveRoot: getSettings().archiveDir },
    );
    notifyChanged();
    return outcome;
  });

  handle(CH.exportVerify, (_event, exportId: unknown) => verifyExportReport(id(exportId, "exportId")));

  handle(CH.exportStage, async (_event, exportId: unknown) => {
    const target = await pickFolder("Choose a folder that will host the pack");
    if (!target) return null;
    const bundle = stageExport(id(exportId, "exportId"), target);
    notifyChanged();
    return bundle;
  });

  handle(CH.exportPublish, async (_event, exportId: unknown, manifestUrl: unknown) => {
    const outcome = await publishExport(id(exportId, "exportId"), str(manifestUrl, "manifestUrl", 2000));
    notifyChanged();
    return outcome;
  });

  handle(CH.exportOpenFolder, (_event, exportId: unknown) => {
    const rows = all<{ pack_path: string }>("SELECT pack_path FROM exports WHERE export_id = ?", [id(exportId, "exportId")]);
    const packPath = rows[0]?.pack_path;
    if (!packPath) throw new Error("export not found");
    if (fs.existsSync(packPath)) shell.showItemInFolder(packPath);
    else shell.openPath(path.dirname(packPath));
  });

  handle(CH.statsGet, (_event, scope: unknown) => {
    const value = obj(scope, "scope");
    const allowed = ["latest-published", "latest-exported", "drafts", "all-versions"];
    if (!allowed.includes(str(value.scope, "scope", 32))) throw new Error("unknown stats scope");
    const language = value.targetLanguage;
    const requestedLanguage = language === undefined ? "all" : str(language, "targetLanguage", 3);
    if (requestedLanguage !== "all" && !isTargetLanguage(requestedLanguage)) {
      throw new Error("unknown target language");
    }
    return computeStats({
      scope: str(value.scope, "scope", 32) as StatsScope["scope"],
      targetLanguage: requestedLanguage as StatsScope["targetLanguage"],
    });
  });

  handle(CH.statsSave, async (_event, scope: unknown, format: unknown) => {
    const value = obj(scope, "scope");
    const report = computeStats({
      scope: str(value.scope, "scope", 32) as StatsScope["scope"],
      targetLanguage: (value.targetLanguage as StatsScope["targetLanguage"]) ?? "all",
    });
    const kind = str(format, "format", 4);
    if (kind !== "csv" && kind !== "json") throw new Error("format must be csv or json");
    return saveTextFile({
      defaultName: `reedance-stats-${report.scope}-${report.generatedAt.slice(0, 10)}.${kind}`,
      contents: kind === "csv" ? statsToCsv(report) : statsJson(report),
      filters: [{ name: kind.toUpperCase(), extensions: [kind] }],
    });
  });

  /* Song class (1.0.46): recordings, segment timings and voices live in the class store. */
  const songContent = (project: string): DraftContent => {
    const content = readProjectContent(loadProject(project));
    if (isReeTalkContent(content)) throw new Error("a ReeTalk dialogue has no class");
    return content;
  };
  const classTrack = (value: unknown): "teacher" | "model" => {
    if (value !== "teacher" && value !== "model") throw new Error("track must be teacher or model");
    return value;
  };
  const classVoicePatch = (value: unknown): Partial<Record<ClassVoiceSlot, TtsVoiceName>> => {
    const raw = obj(value ?? {}, "voices");
    const out: Partial<Record<ClassVoiceSlot, TtsVoiceName>> = {};
    for (const slot of ["teacher", "modelA", "modelB"] as const) {
      if (raw[slot] === undefined || raw[slot] === null) continue;
      if (!isTtsVoice(raw[slot])) throw new Error(`unknown voice ${String(raw[slot])}`);
      out[slot] = raw[slot] as TtsVoiceName;
    }
    return out;
  };
  handle(CH.classState, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    return classState(project, songContent(project));
  });
  handle(CH.classImportAudio, async (_event, projectId: unknown, track: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const which = classTrack(track);
    const content = songContent(project);
    const file = await fileFromDropOrDialog(
      dropped,
      AUDIO_EXTENSIONS,
      "media",
      [{ name: "Class audio", extensions: [...AUDIO_EXTENSIONS] }],
      which === "teacher" ? "Select the class teacher recording" : "Select the class model-voice recording",
    );
    if (!file) return null;
    importClassAudio(project, which, file);
    audit(project, `class-audio-import-${which}`, "operator", { file: path.basename(file) });
    flushNow();
    notifyChanged();
    return classState(project, content);
  });
  handle(CH.classRemoveAudio, (_event, projectId: unknown, track: unknown) => {
    const project = id(projectId, "projectId");
    const which = classTrack(track);
    removeClassTrack(project, which);
    audit(project, `class-audio-remove-${which}`, "operator", {});
    notifyChanged();
    return classState(project, songContent(project));
  });
  handle(CH.classSaveTimings, (_event, projectId: unknown, track: unknown, entries: unknown, overwrite: unknown) => {
    const project = id(projectId, "projectId");
    const which = classTrack(track);
    if (!Array.isArray(entries) || entries.length > 2000) throw new Error("entries must be a list of at most 2000 timings");
    const list = entries.map((raw) => {
      const value = obj(raw, "timing");
      const source = value.source;
      if (source !== "whisper" && source !== "manual" && source !== "tts") throw new Error("source must be whisper, manual or tts");
      return {
        segmentId: str(value.segmentId, "segmentId", 16),
        startMs: num(value.startMs, "startMs", 0, 86_400_000),
        endMs: num(value.endMs, "endMs", 1, 86_400_000),
        source: source as "whisper" | "manual" | "tts",
        ...(value.confidence !== undefined ? { confidence: num(value.confidence, "confidence", 0, 1) } : {}),
        ...(value.confirmed !== undefined ? { confirmed: bool(value.confirmed, "confirmed") } : {}),
      };
    });
    const content = songContent(project);
    const result = saveClassTimings(project, content, which, list, overwrite === true);
    return { ...result, state: classState(project, content) };
  });
  handle(CH.classClearTimings, (_event, projectId: unknown, track: unknown, segmentIds: unknown) => {
    const project = id(projectId, "projectId");
    const which = classTrack(track);
    const ids =
      segmentIds === null || segmentIds === undefined ? null : Array.isArray(segmentIds) ? segmentIds.map((value) => str(value, "segmentId", 16)) : null;
    const content = songContent(project);
    clearClassTimings(project, content, which, ids);
    return classState(project, content);
  });
  handle(CH.classSetVoices, (_event, projectId: unknown, voices: unknown) => {
    const project = id(projectId, "projectId");
    setClassVoices(project, classVoicePatch(voices));
    return classState(project, songContent(project));
  });
  handle(CH.classTtsPlan, (_event, projectId: unknown, track: unknown) => {
    const project = id(projectId, "projectId");
    const which = classTrack(track);
    const doc = readClassStore(project);
    const plan = classPlanForProject(project, which, doc.voices);
    return { ...plan, replaces: !!doc.tracks[which] };
  });
  handle(CH.classTtsGenerate, async (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input, "input");
    const track = classTrack(value.track);
    const voices = classVoicePatch(value.voices);
    if (ttsAbort) throw new Error("a speech generation is already running / یک ساخت صدا در حال اجراست");
    const ring = new KeyRing(loadApiKeys("tts"), dbKeyStateStore);
    ttsAbort = new AbortController();
    try {
      const result = await generateClassForProject(
        project,
        { track, voices },
        ring,
        nodeTransport,
        (payload) => {
          if (!event.sender.isDestroyed()) event.sender.send(CH.ttsProgress, payload);
        },
        ttsAbort.signal,
      );
      notifyChanged();
      return result;
    } finally {
      ttsAbort = null;
    }
  });

  /* Teacher voices (1.0.48): box recordings, the single recording and its bounds live in the voices store. */
  const boxIdOf = (value: unknown): string => {
    const box = str(value, "boxId", 8);
    if (!/^v-[1-6]$/.test(box)) throw new Error("boxId must be v-1 … v-6");
    return box;
  };
  const voicesContent = (project: string): DraftContent => {
    const content = songContent(project);
    if (!content.voices) throw new Error("this project has no voices / این پروژه ویس ندارد");
    return content;
  };
  handle(CH.voicesState, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    return voicesState(project, songContent(project));
  });
  handle(CH.voicesImportBox, async (_event, projectId: unknown, box: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const which = boxIdOf(box);
    const content = voicesContent(project);
    const file = await fileFromDropOrDialog(
      dropped,
      AUDIO_EXTENSIONS,
      "media",
      [{ name: "Voice", extensions: [...AUDIO_EXTENSIONS] }],
      `Select the voice of ${which}`,
    );
    if (!file) return null;
    importVoiceBoxFile(project, which, file);
    audit(project, "voices-import-box", "operator", { box: which, file: path.basename(file) });
    flushNow();
    notifyChanged();
    return voicesState(project, content);
  });
  handle(CH.voicesRemoveBox, (_event, projectId: unknown, box: unknown) => {
    const project = id(projectId, "projectId");
    const which = boxIdOf(box);
    removeVoiceBoxFile(project, which);
    audit(project, "voices-remove-box", "operator", { box: which });
    return voicesState(project, songContent(project));
  });
  handle(CH.voicesImportSource, async (_event, projectId: unknown, dropped: unknown) => {
    const project = id(projectId, "projectId");
    const content = voicesContent(project);
    const file = await fileFromDropOrDialog(
      dropped,
      AUDIO_EXTENSIONS,
      "media",
      [{ name: "Recording", extensions: [...AUDIO_EXTENSIONS] }],
      "Select the single recording of all boxes",
    );
    if (!file) return null;
    importVoiceSource(project, file);
    audit(project, "voices-import-source", "operator", { file: path.basename(file) });
    flushNow();
    notifyChanged();
    return voicesState(project, content);
  });
  handle(CH.voicesRemoveSource, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    removeVoiceSource(project);
    audit(project, "voices-remove-source", "operator", {});
    return voicesState(project, songContent(project));
  });
  handle(CH.voicesSaveBounds, (_event, projectId: unknown, entries: unknown, overwrite: unknown) => {
    const project = id(projectId, "projectId");
    const content = voicesContent(project);
    if (!Array.isArray(entries) || entries.length > 6) throw new Error("entries must be a list of at most 6 bounds");
    const sources = ["tts", "silence", "whisper", "manual"] as const;
    const parsed = entries.map((entry) => {
      const value = obj(entry, "bound");
      const source = value.source;
      if (!sources.includes(source as (typeof sources)[number])) throw new Error("source must be tts, silence, whisper or manual");
      return {
        boxId: boxIdOf(value.boxId),
        startMs: num(value.startMs, "startMs", 0, 86_400_000),
        endMs: num(value.endMs, "endMs", 1, 86_400_000),
        source: source as (typeof sources)[number],
        ...(value.confidence !== undefined ? { confidence: num(value.confidence, "confidence", 0, 1) } : {}),
        ...(value.confirmed === true ? { confirmed: true } : {}),
      };
    });
    const result = saveVoiceBounds(project, parsed, overwrite === true);
    return { applied: result.applied, kept: result.kept, state: voicesState(project, content) };
  });
  handle(CH.voicesCut, (_event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const content = voicesContent(project);
    const value = obj(input, "input");
    const sampleRate = num(value.sampleRate, "sampleRate", 8000, 48000);
    if (!Number.isInteger(sampleRate)) throw new Error("sampleRate must be an integer");
    if (!Array.isArray(value.slices) || value.slices.length === 0 || value.slices.length > 6) throw new Error("slices must be a list of 1-6 boxes");
    const slices = value.slices.map((entry) => {
      const slice = obj(entry, "slice");
      const raw = slice.pcm;
      if (!(raw instanceof Uint8Array) || raw.byteLength % 2 !== 0 || raw.byteLength === 0) throw new Error("pcm must be 16-bit bytes");
      return { boxId: boxIdOf(slice.boxId), pcm: new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) };
    });
    storeVoiceCuts(project, sampleRate, slices);
    flushNow();
    notifyChanged();
    return voicesState(project, content);
  });
  handle(CH.voicesRecord, (_event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const content = voicesContent(project);
    const value = obj(input, "input");
    const sampleRate = num(value.sampleRate, "sampleRate", 8000, 48000);
    if (!Number.isInteger(sampleRate)) throw new Error("sampleRate must be an integer");
    const raw = value.pcm;
    if (!(raw instanceof Uint8Array) || raw.byteLength % 2 !== 0 || raw.byteLength === 0) throw new Error("pcm must be 16-bit bytes");
    const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const target = value.target === "source" ? ({ kind: "source" } as const) : ({ kind: "box", boxId: boxIdOf(value.target) } as const);
    storeVoiceRecording(project, content.voices!, target, sampleRate, pcm);
    flushNow();
    notifyChanged();
    return voicesState(project, content);
  });
  /* ReeView (1.0.50): films and animations, kept apart from the song/ReeTalk projects. */
  const reeviewId = (value: unknown): string => {
    const text = id(value, "projectId");
    if (!/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text)) throw new Error("invalid ReeView project id");
    return text;
  };
  handle(CH.reeviewList, () => listReeviewProjects());
  handle(CH.reeviewState, (_event, projectId: unknown) => reeviewState(reeviewId(projectId)));
  handle(CH.reeviewImport, (_event, dropped: unknown) => {
    return (async () => {
      const file = await fileFromDropOrDialog(dropped, DRAFT_EXTENSIONS, "draft", [{ name: "ReeView JSON", extensions: ["json"] }], "Import a ReeView film JSON");
      if (!file) return null;
      if (fs.statSync(file).size > REEVIEW_DRAFT_MAX_BYTES) throw new Error("the ReeView JSON is larger than 20 MB");
      const bytes = fs.readFileSync(file);
      if (!looksLikeReeview(bytes)) throw new Error('this is not a ReeView JSON (contentType "reeview") / این جیسون ReeView نیست');
      const outcome = importReeviewBytes(bytes, path.basename(file));
      notifyChanged();
      return outcome;
    })();
  });
  handle(CH.reeviewDelete, (_event, projectId: unknown) => {
    deleteReeviewProject(reeviewId(projectId));
    removeRvReelsDoc(reeviewId(projectId));
    notifyChanged();
  });
  handle(CH.reeviewSaveDraft, (_event, projectId: unknown, draft: unknown, renamed: unknown, timing: unknown) => {
    const project = reeviewId(projectId);
    const map = reeviewRenamed(renamed);
    const doc = saveReeviewDraft(project, draft, map, timing === undefined || timing === null ? undefined : reeviewTimingInput(timing));
    followRvReels(project, map, doc.draft.cards);
    return reeviewState(project, doc);
  });
  handle(CH.reeviewTiming, (_event, projectId: unknown, input: unknown) => {
    const project = reeviewId(projectId);
    return reeviewState(project, setReeviewTiming(project, reeviewTimingInput(input)));
  });
  handle(CH.reeviewRestore, (_event, projectId: unknown, input: unknown) => {
    const project = reeviewId(projectId);
    const value = obj(input, "input");
    const timing = reeviewTimingInput(value);
    const original = obj(value.original, "original");
    return reeviewRestored(
      project,
      reeviewRenamed(value.renamed),
      restoreReeview(project, {
        draft: value.draft,
        original: { cards: obj(original.cards, "original.cards") as never, lines: obj(original.lines, "original.lines") as never },
        clips: obj(value.clips ?? {}, "clips") as never,
        renamed: reeviewRenamed(value.renamed),
        pinned: timing.pinned ?? [],
        needsFix: timing.needsFix ?? [],
        map: timing.map ?? { rate: 1, offsetMs: 0 },
      }),
    );
  });
  handle(CH.reeviewLinkVideo, (_event, projectId: unknown, dropped: unknown) => {
    return (async () => {
      const project = reeviewId(projectId);
      const file = await fileFromDropOrDialog(dropped, REEVIEW_VIDEO_EXTENSIONS, "media", [{ name: "Video", extensions: [...REEVIEW_VIDEO_EXTENSIONS] }], "Select the film video");
      if (!file) return null;
      linkReeviewVideo(project, file);
      // 1.0.52: ffmpeg decides whether the renderer can read the film or ffmpeg must.
      return reeviewState(project, await inspectReeviewVideo(project));
    })();
  });
  handle(CH.reeviewVideoProbe, (_event, projectId: unknown, probe: unknown) => {
    const project = reeviewId(projectId);
    return reeviewState(project, saveReeviewVideoProbe(project, obj(probe, "probe")));
  });
  handle(CH.reeviewStoreClip, (_event, projectId: unknown, cardId: unknown, bytes: unknown, meta: unknown) => {
    const project = reeviewId(projectId);
    const card = str(cardId, "cardId", 8);
    if (!(bytes instanceof Uint8Array)) throw new Error("bytes must be a Uint8Array");
    const value = obj(meta, "meta");
    const doc = storeReeviewClip(project, card, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), {
      startMs: num(value.startMs, "startMs", 0),
      endMs: num(value.endMs, "endMs", 0),
      videoKey: str(value.videoKey, "videoKey", 64),
      durationMs: num(value.durationMs, "durationMs", 0, 600_000),
      width: num(value.width, "width", 1, 8192),
      height: num(value.height, "height", 1, 8192),
      ...(typeof value.videoCodec === "string" ? { videoCodec: value.videoCodec } : {}),
      ...(typeof value.audioCodec === "string" ? { audioCodec: value.audioCodec } : {}),
      ...(typeof value.censorKey === "string" ? { censorKey: str(value.censorKey, "censorKey", 4000) } : {}),
    });
    notifyChanged();
    return reeviewState(project, doc);
  });
  handle(CH.reeviewExport, (_event, projectId: unknown, access: unknown) => {
    const tier = accessArg(access, true);
    const outcome = exportReeviewPack(reeviewId(projectId), getSettings().archiveDir, tier ? { access: tier } : {});
    notifyChanged();
    return outcome;
  });
  handle(CH.reeviewSetAccess, (_event, projectId: unknown, access: unknown) => {
    const project = reeviewId(projectId);
    return reeviewState(project, setReeviewAccess(project, accessArg(access, false) ?? null));
  });
  handle(CH.reeviewUseFfmpeg, async (_event, projectId: unknown) => {
    const project = reeviewId(projectId);
    return reeviewState(project, await inspectReeviewVideo(project, true));
  });
  handle(CH.reeviewPreview, async (event, projectId: unknown) => {
    const project = reeviewId(projectId);
    const doc = await buildReeviewPreview(project, (payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.reeviewProgress, payload);
    });
    return reeviewState(project, doc);
  });
  handle(CH.reeviewCutFfmpeg, async (event, projectId: unknown, cardIds: unknown, size: unknown) => {
    const project = reeviewId(projectId);
    if (!Array.isArray(cardIds) || cardIds.length > 64) throw new Error("cardIds must be a list");
    const cards = cardIds.map((item) => str(item, "cardId", 8));
    if (size !== "720" && size !== "540") throw new Error("size must be 720 or 540");
    const outcome = await cutReeviewClipsWithFfmpeg(project, cards, size, (payload) => {
      if (payload.stored) notifyChanged();
      if (!event.sender.isDestroyed()) event.sender.send(CH.reeviewProgress, payload);
    });
    notifyChanged();
    return { made: outcome.made, errors: outcome.errors, cancelled: outcome.cancelled, state: reeviewState(project, outcome.doc) };
  });
  handle(CH.reeviewCancelFfmpeg, () => cancelReeviewFfmpeg());
  handle(CH.reeviewSyncSubtitle, async (_event, projectId: unknown, action: unknown, dropped: unknown) => {
    const project = reeviewId(projectId);
    if (action === "forget") return reeviewState(project, setSyncSubtitle(project, null));
    if (action !== "pick") throw new Error("action must be pick or forget");
    const file = await fileFromDropOrDialog(dropped, SUBTITLE_EXTENSIONS, "draft", [{ name: "Subtitle", extensions: [...SUBTITLE_EXTENSIONS] }], "Select the subtitle the film JSON was made from");
    if (!file) return null;
    return reeviewState(project, setSyncSubtitle(project, readSyncSubtitle(project, file)));
  });
  handle(CH.reeviewAutoSync, async (event, projectId: unknown) => {
    const project = reeviewId(projectId);
    return autoSyncReeview(project, (payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(CH.reeviewProgress, payload);
    });
  });
  handle(CH.reeviewReelsLoad, (_event, projectId: unknown) => readRvReelsDoc(reeviewId(projectId)));
  handle(CH.reeviewReelsSave, (_event, projectId: unknown, doc: unknown) => writeRvReelsDoc(reeviewId(projectId), obj(doc, "doc")));
  handle(CH.reeviewSaveJson, (_event, projectId: unknown) => {
    const doc = readReeviewDoc(reeviewId(projectId));
    return saveTextFile({ defaultName: `${doc.id}.reeview.json`, contents: `${JSON.stringify(doc.draft, null, 2)}\n`, filters: [{ name: "ReeView JSON", extensions: ["json"] }] });
  });
  handle(CH.voicesSetVoice, (_event, projectId: unknown, voice: unknown) => {
    const project = id(projectId, "projectId");
    if (voice !== null && voice !== undefined && !isTtsVoice(voice)) throw new Error(`unknown voice ${String(voice)}`);
    setVoicesVoice(project, (voice as TtsVoiceName | null | undefined) ?? null);
    return voicesState(project, songContent(project));
  });
  handle(CH.voicesTtsPlan, (_event, projectId: unknown, voice: unknown) => {
    const project = id(projectId, "projectId");
    if (voice !== null && voice !== undefined && !isTtsVoice(voice)) throw new Error(`unknown voice ${String(voice)}`);
    return voicesPlanForProject(project, (voice as TtsVoiceName | null | undefined) ?? undefined);
  });
  handle(CH.voicesTtsGenerate, async (event, projectId: unknown, input: unknown) => {
    const project = id(projectId, "projectId");
    const value = obj(input ?? {}, "input");
    if (value.voice !== undefined && value.voice !== null && !isTtsVoice(value.voice)) throw new Error(`unknown voice ${String(value.voice)}`);
    if (ttsAbort) throw new Error("a speech generation is already running / یک ساخت صدا در حال اجراست");
    const ring = new KeyRing(loadApiKeys("tts"), dbKeyStateStore);
    ttsAbort = new AbortController();
    try {
      const result = await generateVoicesForProject(
        project,
        { ...(value.voice ? { voice: value.voice as TtsVoiceName } : {}) },
        ring,
        nodeTransport,
        (payload) => {
          if (!event.sender.isDestroyed()) event.sender.send(CH.ttsProgress, payload);
        },
        ttsAbort.signal,
      );
      notifyChanged();
      return result;
    } finally {
      ttsAbort = null;
    }
  });
  handle(CH.voicesSaveSheet, (_event, projectId: unknown) => {
    const project = id(projectId, "projectId");
    const content = voicesContent(project);
    return saveTextFile({
      defaultName: `${content.songId}-voices-script.txt`,
      contents: recordingSheet(content),
      filters: [{ name: "Text", extensions: ["txt"] }],
    });
  });

  /* Reels / social content (1.0.45): specs and copied media live outside the project content. */
  handle(CH.reelsLoad, (_event, projectId: unknown) => readReelsDoc(id(projectId, "projectId")));

  handle(CH.reelsSave, (_event, projectId: unknown, doc: unknown) => writeReelsDoc(id(projectId, "projectId"), obj(doc, "doc")));

  handle(CH.reelsImport, async (_event, kind: unknown, dropped: unknown) => {
    if (kind !== "video" && kind !== "image") throw new Error("kind must be video or image");
    const extensions: readonly string[] = kind === "video" ? REEL_VIDEO_EXTENSIONS : REEL_IMAGE_EXTENSIONS;
    let files: string[];
    if (dropped === undefined || dropped === null) {
      files = await pickFiles(
        [{ name: kind === "video" ? "Video" : "Images", extensions: [...extensions] }],
        kind === "video" ? "Background video" : "Background images",
        "reels",
        kind === "image",
      );
    } else {
      if (!Array.isArray(dropped) || dropped.length === 0 || dropped.length > 30) throw new Error("dropped files must be a list of 1-30 files");
      files = dropped.map((entry) => droppedFile(entry, extensions, "dropped file"));
      rememberDialogPath(dialogStore, "reels", files[0]);
    }
    if (kind === "video" && files.length > 1) files = files.slice(0, 1);
    return files.map((file) => importReelAsset(file, kind));
  });

  handle(CH.reelsDescribe, (_event, assets: unknown) => {
    if (!Array.isArray(assets) || assets.length > 200) throw new Error("assets must be a list");
    return assets
      .map((entry) => {
        const value = obj(entry, "asset");
        return describeReelAsset(str(value.assetId, "assetId", 64), str(value.name ?? "", "name", 200) || undefined);
      })
      .filter((entry) => entry !== null);
  });

  handle(CH.reelsSaveOutput, async (_event, input: unknown) => {
    const value = obj(input, "input");
    const kind = value.kind;
    if (kind !== "mp4" && kind !== "png") throw new Error("kind must be mp4 or png");
    const bytes = value.bytes;
    if (!(bytes instanceof ArrayBuffer) && !ArrayBuffer.isView(bytes)) throw new Error("bytes must be binary");
    const buffer = bytes instanceof ArrayBuffer ? Buffer.from(bytes) : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (buffer.length === 0 || buffer.length > REEL_OUTPUT_MAX_BYTES) throw new Error("rendered file is empty or too large");
    const name = path.basename(str(value.defaultName, "defaultName", 200)).replace(/[\\/:*?"<>|]/g, "-") || `reel.${kind}`;
    const parent = mainWindow();
    const options: Electron.SaveDialogOptions = {
      defaultPath: saveDefaultPath(dialogStore, name.endsWith(`.${kind}`) ? name : `${name}.${kind}`),
      filters: [{ name: kind === "mp4" ? "MP4 video" : "PNG image", extensions: [kind] }],
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    fs.writeFileSync(result.filePath, buffer);
    rememberDialogPath(dialogStore, "save", result.filePath);
    return result.filePath;
  });
}
