/**
 * Builds contracts/fixtures/media-offload/index.json (1.0.60) from packs that
 * are already committed. Used by scripts/make-media-offload-fixtures.ts and
 * re-run by tests/media-offload.test.ts, so the committed file can never drift
 * from the reference code (src/shared/packMedia.ts, src/main/packCheck.ts).
 * Not part of the app bundle (nothing in the app imports it).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { decryptPack } from "./crypto/pack";
import { readZipStrict, ZIP_MAX_TOTAL, type ZipProfile } from "./crypto/zip";
import { getAesKey } from "./keys";
import { catalogAccessOf, type ContentAccessTier } from "../shared/access";
import { decideUpdate, type CatalogEntry, type InstalledState } from "./packCheck";
import {
  CONTENT_ENTRY,
  mediaGroupsOf,
  offlineFeatures,
  planMediaRestore,
  removableMedia,
  type MediaGroup,
  type OfflineFeatures,
  type PackMediaKind,
  type RestorePlan,
} from "../shared/packMedia";

const sha256 = (bytes: Buffer): string => crypto.createHash("sha256").update(bytes).digest("hex");

export interface OffloadPack {
  key: string;
  /** Relative to contracts/fixtures/. */
  file: string;
  kind: PackMediaKind;
  contentId: string;
  language: string;
  version: number;
  sha256: string;
  sizeBytes: number;
  contentEntry: string;
  /** sha256 of the content JSON entry bytes (equal for the same pack). */
  contentSha256: string;
  kept: { path: string; bytes: number }[];
  removable: { group: MediaGroup; path: string; sha256: string; bytes: number }[];
  groups: MediaGroup[];
  keptBytes: number;
  removableBytes: number;
}

export interface MediaOffloadIndex {
  description: string;
  generatedBy: string;
  rule: string;
  packs: OffloadPack[];
  lessons: { file: string; kind: PackMediaKind; groups: MediaGroup[]; removable: { group: MediaGroup; path: string; sha256: string }[] }[];
  update: { name: string; installed: (InstalledState & { pack: string }) | null; catalog: CatalogEntry; expect: string }[];
  restore: {
    name: string;
    installed: { pack: string; version: number; sha256: string; removed: MediaGroup[] };
    downloaded: string;
    expect: RestorePlan["action"];
    files: string[];
    reason?: string;
  }[];
  features: { name: string; source: string; kind: PackMediaKind; removed: MediaGroup[]; expect: OfflineFeatures }[];
}

/**
 * The six source packs: the valid v1 / v2 of the song, the dialogue and the film,
 * looked up in the fixture indexes (android-packs/index.json, android-packs/reeview/index.json)
 * so a regenerated fixture set never leaves a stale file name here.
 */
function offloadPacks(fixturesDir: string): { key: string; file: string; kind: PackMediaKind }[] {
  type Listed = { file: string; kind: string; version: number | null; installable: boolean };
  const list = (relative: string): Listed[] => (JSON.parse(fs.readFileSync(path.join(fixturesDir, relative), "utf8")) as { packs: Listed[] }).packs;
  const pick = (packs: Listed[], folder: string, kind: PackMediaKind, version: number): string => {
    const found = packs.find((item) => item.installable && item.kind === kind && item.version === version && item.file.startsWith(`${folder}/v`));
    if (!found) throw new Error(`no valid ${kind} v${version} in the fixture index`);
    return found.file;
  };
  const main = list("android-packs/index.json");
  const films = list("android-packs/reeview/index.json").map((item) => ({ ...item, file: `reeview/${item.file}` }));
  return [
    { key: "songV1", file: `android-packs/${pick(main, "song", "song", 1)}`, kind: "song" },
    { key: "songV2", file: `android-packs/${pick(main, "song", "song", 2)}`, kind: "song" },
    { key: "talkV1", file: `android-packs/${pick(main, "reetalk", "reetalk", 1)}`, kind: "reetalk" },
    { key: "talkV2", file: `android-packs/${pick(main, "reetalk", "reetalk", 2)}`, kind: "reetalk" },
    { key: "filmV1", file: `android-packs/${pick(films, "reeview", "reeview", 1)}`, kind: "reeview" },
    { key: "filmV2", file: `android-packs/${pick(films, "reeview", "reeview", 2)}`, kind: "reeview" },
  ];
}

const PROFILE: Record<PackMediaKind, ZipProfile> = { song: "lesson", reetalk: "reetalk", reeview: "reeview" };

export function openOffloadPack(fixturesDir: string, spec: { key: string; file: string; kind: PackMediaKind }): { pack: OffloadPack; content: unknown } {
  const bytes = fs.readFileSync(path.join(fixturesDir, spec.file));
  const zip = readZipStrict(decryptPack(bytes, getAesKey("enc-main")).plaintext, ZIP_MAX_TOTAL, PROFILE[spec.kind]);
  const contentEntry = CONTENT_ENTRY[spec.kind];
  const contentBytes = zip.files[contentEntry];
  if (!contentBytes) throw new Error(`${spec.file}: no ${contentEntry}`);
  const content = JSON.parse(contentBytes.toString("utf8")) as Record<string, unknown>;
  const removable = removableMedia(spec.kind, content).map((item) => {
    const data = zip.files[item.path];
    if (!data) throw new Error(`${spec.file}: ${item.path} is declared but not in the pack`);
    if (sha256(data) !== item.sha256) throw new Error(`${spec.file}: ${item.path} does not match its declared sha256`);
    return { ...item, bytes: data.length };
  });
  const removablePaths = new Set(removable.map((item) => item.path));
  const kept = Object.keys(zip.files)
    .filter((name) => !removablePaths.has(name))
    .sort()
    .map((name) => ({ path: name, bytes: zip.files[name].length }));
  for (const item of kept) {
    if (item.path !== contentEntry && !/^cover\.(jpg|png|webp)$/.test(item.path))
      throw new Error(`${spec.file}: ${item.path} is neither content, cover nor removable media`);
  }
  const release = content.release as { contentVersionCode?: number } | undefined;
  const version = spec.kind === "song" ? release?.contentVersionCode : (content.contentVersionCode as number | undefined);
  if (typeof version !== "number") throw new Error(`${spec.file}: no version`);
  const contentId = String(spec.kind === "song" ? content.songId : spec.kind === "reetalk" ? (content.id ?? content.dialogueId) : content.movieId);
  const language = String(spec.kind === "song" ? content.targetLanguage : (content.targetLanguage ?? content.language));
  return {
    content,
    pack: {
      key: spec.key,
      file: spec.file,
      kind: spec.kind,
      contentId,
      language,
      version,
      sha256: sha256(bytes),
      sizeBytes: bytes.length,
      contentEntry,
      contentSha256: sha256(contentBytes),
      kept,
      removable,
      groups: mediaGroupsOf(spec.kind, content),
      keptBytes: kept.reduce((sum, item) => sum + item.bytes, 0),
      removableBytes: removable.reduce((sum, item) => sum + item.bytes, 0),
    },
  };
}

export function buildMediaOffloadIndex(fixturesDir: string): MediaOffloadIndex {
  const specs = offloadPacks(fixturesDir);
  const opened = new Map(specs.map((spec) => [spec.key, openOffloadPack(fixturesDir, spec)]));
  const pack = (key: string): OffloadPack => opened.get(key)!.pack;
  const content = (key: string): unknown => opened.get(key)!.content;

  const catalogOf = (key: string, url?: string): CatalogEntry => {
    const item = pack(key);
    return {
      kind: item.kind,
      ...(item.kind === "song" ? { songId: item.contentId } : item.kind === "reetalk" ? { dialogueId: item.contentId } : { movieId: item.contentId }),
      language: item.language,
      packageVersion: item.version,
      packageSha256: item.sha256,
      packageSizeBytes: item.sizeBytes,
      packageUrl: url ?? `https://dl.reedance.ir/${item.kind}/${item.contentId}/${path.basename(item.file)}`,
      // The catalog says what the pack says (1.0.62).
      access: catalogAccessOf((content(key) as { access: { tier: ContentAccessTier } }).access.tier),
    };
  };
  const installedOf = (key: string, mediaRemoved: boolean): InstalledState & { pack: string } => ({
    pack: key,
    version: pack(key).version,
    sha256: pack(key).sha256,
    ...(mediaRemoved ? { mediaRemoved: true } : {}),
  });

  const updateSpecs: { name: string; installed: (InstalledState & { pack: string }) | null; catalog: CatalogEntry }[] = [
    { name: "song-same-pack-media-removed", installed: installedOf("songV1", true), catalog: catalogOf("songV1") },
    { name: "song-same-pack-complete", installed: installedOf("songV1", false), catalog: catalogOf("songV1") },
    { name: "song-newer-while-media-removed", installed: installedOf("songV1", true), catalog: catalogOf("songV2") },
    { name: "song-older-while-media-removed", installed: installedOf("songV2", true), catalog: catalogOf("songV1") },
    {
      name: "song-same-version-other-hash-media-removed",
      installed: { pack: "songV1", version: 1, sha256: "0".repeat(64), mediaRemoved: true },
      catalog: catalogOf("songV1"),
    },
    {
      name: "song-simple-name-media-removed",
      installed: installedOf("songV2", true),
      catalog: catalogOf("songV2", "https://dl.reedance.ir/songs/en/quiet-step/01.rdpack"),
    },
    { name: "reetalk-same-pack-media-removed", installed: installedOf("talkV2", true), catalog: catalogOf("talkV2") },
    { name: "reeview-same-pack-media-removed", installed: installedOf("filmV1", true), catalog: catalogOf("filmV1") },
    { name: "reeview-newer-while-media-removed", installed: installedOf("filmV1", true), catalog: catalogOf("filmV2") },
  ];
  const update = updateSpecs.map((item) => {
    const { pack: _pack, ...state } = item.installed ?? { pack: "" };
    void _pack;
    return { ...item, expect: decideUpdate(item.catalog, item.installed ? (state as InstalledState) : null).action };
  });

  const restoreSpecs: { name: string; installed: string; removed: MediaGroup[]; downloaded: string; sha?: string }[] = [
    { name: "song-restore-song-audio", installed: "songV1", removed: ["song"], downloaded: "songV1" },
    { name: "song-nothing-removed", installed: "songV1", removed: [], downloaded: "songV1" },
    { name: "song-newer-is-update", installed: "songV1", removed: ["song"], downloaded: "songV2" },
    { name: "song-older-refused", installed: "songV2", removed: ["song"], downloaded: "songV1" },
    { name: "song-other-hash-refused", installed: "songV1", removed: ["song"], downloaded: "songV1", sha: "0".repeat(64) },
    { name: "reetalk-restore-dialogue-audio", installed: "talkV2", removed: ["dialogue"], downloaded: "talkV2" },
    { name: "reeview-restore-all-clips", installed: "filmV1", removed: ["clips"], downloaded: "filmV1" },
    { name: "reeview-newer-is-update", installed: "filmV1", removed: ["clips"], downloaded: "filmV2" },
  ];
  const restore = restoreSpecs.map((item) => {
    const installed = { pack: item.installed, version: pack(item.installed).version, sha256: item.sha ?? pack(item.installed).sha256, removed: item.removed };
    const plan = planMediaRestore(pack(item.installed).kind, content(item.installed), installed, {
      version: pack(item.downloaded).version,
      sha256: pack(item.downloaded).sha256,
    });
    return {
      name: item.name,
      installed,
      downloaded: item.downloaded,
      expect: plan.action,
      files: plan.action === "restore-media" ? plan.files.map((file) => file.path) : [],
      ...(plan.action === "refuse" ? { reason: plan.reason } : {}),
    };
  });

  const lessonFiles: { file: string; kind: PackMediaKind }[] = [
    { file: "class.lesson.json", kind: "song" },
    { file: "voices.lesson.json", kind: "song" },
  ];
  const lessonContent = new Map(lessonFiles.map((item) => [item.file, JSON.parse(fs.readFileSync(path.join(fixturesDir, item.file), "utf8")) as unknown]));
  const lessons = lessonFiles.map((item) => ({
    file: item.file,
    kind: item.kind,
    groups: mediaGroupsOf(item.kind, lessonContent.get(item.file)),
    removable: removableMedia(item.kind, lessonContent.get(item.file)),
  }));

  const featureSpecs: { name: string; source: string; kind: PackMediaKind; removed: MediaGroup[] }[] = [
    { name: "song-complete", source: "songV1", kind: "song", removed: [] },
    { name: "song-audio-removed", source: "songV1", kind: "song", removed: ["song"] },
    { name: "class-lesson-song-removed", source: "class.lesson.json", kind: "song", removed: ["song"] },
    { name: "class-lesson-class-removed", source: "class.lesson.json", kind: "song", removed: ["class"] },
    { name: "voices-lesson-voices-removed", source: "voices.lesson.json", kind: "song", removed: ["voices"] },
    { name: "voices-lesson-song-removed", source: "voices.lesson.json", kind: "song", removed: ["song"] },
    { name: "reetalk-dialogue-removed", source: "talkV2", kind: "reetalk", removed: ["dialogue"] },
    { name: "reeview-clips-removed", source: "filmV1", kind: "reeview", removed: ["clips"] },
  ];
  const features = featureSpecs.map((item) => {
    const source = opened.has(item.source) ? content(item.source) : lessonContent.get(item.source);
    return { ...item, expect: offlineFeatures(item.kind, source, item.removed) };
  });

  return {
    description:
      "Removable media of installed packs (Studio 1.0.60, docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md): what the user can delete while the lesson stays, and how downloading the same pack again restores only the deleted files.",
    generatedBy: "npm run fixture:media (scripts/make-media-offload-fixtures.ts, src/main/mediaOffloadFixtures.ts)",
    rule: "same version + same sha256 + media removed = restore-media (only the removed files, each checked against the installed JSON); higher version = normal update; lower or other hash = refuse",
    packs: specs.map((spec) => pack(spec.key)),
    lessons,
    update,
    restore,
    features,
  };
}
