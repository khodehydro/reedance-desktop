import fs from "node:fs";
import type { Settings } from "../shared/types";
import { getSetting, setSetting } from "./db";
import { defaultArchiveDir } from "./paths";
import { cleanOperatorName } from "../shared/work";

const DEFAULT_SETTINGS: Settings = {
  archiveDir: "",
  lang: "fa",
  theme: "dark",
  reducedMotion: false,
  allowTestKeys: false,
  publishClass: false,
  publishVoices: false,
  publishAccess: false,
  publishPractice: false,
  operatorName: "",
  defaultManifestBaseUrl: "",
  complianceAckAt: undefined,
  lastProjectId: undefined,
};

/**
 * Publishing switches retired in 1.0.31: highlights, the version inside a
 * song's lesson.json and the song words in the story are always published.
 */
const RETIRED_KEYS = ["publishHighlights", "embedReleaseInLesson", "publishStoryWordLinks"] as const;

function stripRetired(settings: Settings): void {
  for (const key of RETIRED_KEYS) delete (settings as unknown as Record<string, unknown>)[key];
}

export function getSettings(): Settings {
  const raw = getSetting("studio.settings");
  const parsed = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
  const merged: Settings = { ...DEFAULT_SETTINGS, ...parsed };
  stripRetired(merged);
  if (!merged.archiveDir) merged.archiveDir = defaultArchiveDir();
  return merged;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const current = getSettings();
  const next: Settings = { ...current, ...patch };
  if (next.archiveDir) {
    fs.mkdirSync(next.archiveDir, { recursive: true });
  }
  if (next.lang !== "fa" && next.lang !== "en") next.lang = "fa";
  stripRetired(next);
  next.publishClass = next.publishClass === true;
  next.publishVoices = next.publishVoices === true;
  next.publishAccess = next.publishAccess === true;
  next.publishPractice = next.publishPractice === true;
  next.operatorName = cleanOperatorName(next.operatorName);
  if (typeof next.workDir !== "string" || !next.workDir) delete next.workDir;
  if (next.theme !== "dark" && next.theme !== "light" && next.theme !== "system") next.theme = "dark";
  setSetting("studio.settings", JSON.stringify(next));
  return next;
}

export { DEFAULT_SETTINGS };
