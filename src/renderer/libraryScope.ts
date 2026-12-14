import { IS_OPERATOR } from "@shared/edition";
import { LANGUAGE_META, SUPPORTED_LANGUAGES, type ContentKind, type ProjectSummary, type TargetLanguage } from "@shared/types";

/**
 * What the library shows: the dashboard (`kind: "all"`), one package type, or
 * one package type in one language. The sidebar and the library page share it.
 */
export interface LibraryScope {
  kind: ContentKind | "all";
  language: TargetLanguage | "all";
}

export const HOME_SCOPE: LibraryScope = { kind: "all", language: "all" };

const ALL_PACKAGE_GROUPS: { kind: ContentKind; fa: string; en: string; itemFa: string; itemEn: string }[] = [
  { kind: "song", fa: "پکیج آهنگ‌ها", en: "Song packs", itemFa: "آهنگ", itemEn: "song" },
  { kind: "reetalk", fa: "پکیج ری‌تاک", en: "ReeTalk packs", itemFa: "ری‌تاک", itemEn: "ReeTalk" },
];

/** Reedance Operator (1.0.55) works on songs only. */
export const PACKAGE_GROUPS = IS_OPERATOR ? ALL_PACKAGE_GROUPS.filter((group) => group.kind === "song") : ALL_PACKAGE_GROUPS;

export function groupOf(kind: ContentKind): (typeof PACKAGE_GROUPS)[number] {
  return PACKAGE_GROUPS.find((group) => group.kind === kind) ?? PACKAGE_GROUPS[0];
}

export function inScope(project: Pick<ProjectSummary, "kind" | "targetLanguage">, scope: LibraryScope): boolean {
  if (scope.kind !== "all" && project.kind !== scope.kind) return false;
  if (scope.language !== "all" && project.targetLanguage !== scope.language) return false;
  return true;
}

export function sameScope(a: LibraryScope, b: LibraryScope): boolean {
  return a.kind === b.kind && a.language === b.language;
}

/** Projects per package type and language (every supported language is present, possibly 0). */
export function countByKindAndLanguage(projects: readonly Pick<ProjectSummary, "kind" | "targetLanguage">[]): Record<ContentKind, Record<TargetLanguage, number> & { total: number }> {
  const empty = (): Record<TargetLanguage, number> & { total: number } =>
    ({ ...Object.fromEntries(SUPPORTED_LANGUAGES.map((language) => [language, 0])), total: 0 }) as Record<TargetLanguage, number> & { total: number };
  const counts = { song: empty(), reetalk: empty() };
  for (const project of projects) {
    const bucket = counts[project.kind] ?? counts.song;
    if (project.targetLanguage in bucket) bucket[project.targetLanguage] += 1;
    bucket.total += 1;
  }
  return counts;
}

export function languageLabel(language: TargetLanguage, lang: "fa" | "en"): string {
  return lang === "fa" ? LANGUAGE_META[language].fa : LANGUAGE_META[language].en;
}

export function scopeTitle(scope: LibraryScope, lang: "fa" | "en"): string {
  if (scope.kind === "all") return lang === "fa" ? "داشبورد" : "Dashboard";
  const group = groupOf(scope.kind);
  const base = lang === "fa" ? group.fa : group.en;
  return scope.language === "all" ? base : `${base} · ${languageLabel(scope.language, lang)}`;
}

/* ------------------------------------------------------------------------ */
/* Second-level filter (1.0.36): artist for songs, season for ReeTalk        */
/* ------------------------------------------------------------------------ */

/** `""` = everything; otherwise an artist key (songs) or a season code such as `t01` (ReeTalk). */
export type FacetValue = string;

export interface FacetOption {
  value: FacetValue;
  /** Display text: the artist as written, or the season number. */
  label: string;
  count: number;
  /** ReeTalk: the categories of the dialogues in this season (hint). */
  hint?: string;
}

const DIALOGUE_ID_RE = /^[a-z]{2}-t([0-9]{2})-s[0-9]{2}$/;

/** `t01` for `en-t01-s03`; null for ids outside the ReeTalk pattern. */
export function seasonOf(project: Pick<ProjectSummary, "songId">): string | null {
  const match = DIALOGUE_ID_RE.exec(project.songId);
  return match ? `t${match[1]}` : null;
}

/** Artists group case- and space-insensitively ("Billie  Eilish" = "billie eilish"). */
export function artistKey(artist: string): string {
  return artist.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

/** Facet key of one project: artist key for songs, season for ReeTalk (`?` when unknown). */
export function facetOf(project: Pick<ProjectSummary, "kind" | "songId" | "artist">): FacetValue {
  if (project.kind === "reetalk") return seasonOf(project) ?? "?";
  return artistKey(project.artist) || "?";
}

/** Options for the second filter row, most used first for artists, in order for seasons. */
export function facetOptions(
  projects: readonly Pick<ProjectSummary, "kind" | "songId" | "artist" | "categoryId">[],
  kind: ContentKind,
): FacetOption[] {
  const byValue = new Map<FacetValue, { labels: Map<string, number>; count: number; hints: Set<string> }>();
  for (const project of projects) {
    if (project.kind !== kind) continue;
    const value = facetOf(project);
    const entry = byValue.get(value) ?? { labels: new Map(), count: 0, hints: new Set<string>() };
    entry.count += 1;
    const label = kind === "song" ? project.artist.trim().replace(/\s+/g, " ") : value;
    entry.labels.set(label, (entry.labels.get(label) ?? 0) + 1);
    if (project.categoryId) entry.hints.add(project.categoryId);
    byValue.set(value, entry);
  }
  const options: FacetOption[] = [...byValue.entries()].map(([value, entry]) => {
    // The spelling used most often wins as the label.
    const label = [...entry.labels.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? value;
    return {
      value,
      label: value === "?" ? "?" : label,
      count: entry.count,
      ...(entry.hints.size ? { hint: [...entry.hints].sort().join(" · ") } : {}),
    };
  });
  if (kind === "reetalk") return options.sort((a, b) => (a.value === "?" ? 1 : b.value === "?" ? -1 : a.value.localeCompare(b.value)));
  return options.sort((a, b) => (a.value === "?" ? 1 : b.value === "?" ? -1 : b.count - a.count || a.label.localeCompare(b.label)));
}

/** "فصل ۱" / "Season 1" for `t01`. */
export function seasonLabel(season: string, lang: "fa" | "en"): string {
  if (season === "?") return lang === "fa" ? "بدون فصل" : "No season";
  const number = Number(season.slice(1));
  return lang === "fa" ? `فصل ${number.toLocaleString("fa-IR")}` : `Season ${number}`;
}
