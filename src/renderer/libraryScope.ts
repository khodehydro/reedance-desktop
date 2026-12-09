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

export const PACKAGE_GROUPS: { kind: ContentKind; icon: string; fa: string; en: string; itemFa: string; itemEn: string }[] = [
  { kind: "song", icon: "♪", fa: "پکیج آهنگ‌ها", en: "Song packs", itemFa: "آهنگ", itemEn: "song" },
  { kind: "reetalk", icon: "❝", fa: "پکیج ری‌تاک", en: "ReeTalk packs", itemFa: "ری‌تاک", itemEn: "ReeTalk" },
];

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
