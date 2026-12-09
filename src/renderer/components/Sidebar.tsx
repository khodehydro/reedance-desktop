import React, { useCallback, useEffect, useState } from "react";
import { LANGUAGE_META, SUPPORTED_LANGUAGES, type ContentKind, type LibraryData } from "@shared/types";
import { useLang } from "../i18n";
import { PACKAGE_GROUPS, countByKindAndLanguage, type LibraryScope } from "../libraryScope";

const OPEN_KEY = "reedance.sidebar.open";

function readOpen(): Record<ContentKind, boolean> {
  try {
    const raw = window.localStorage.getItem(OPEN_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Record<ContentKind, boolean>>) : {};
    return { song: parsed.song ?? true, reetalk: parsed.reetalk ?? true };
  } catch {
    return { song: true, reetalk: true };
  }
}

/**
 * Library navigation: the dashboard, then one expandable group per package type
 * (songs, ReeTalk) listing every language with its project count, so a single
 * language of a single type is one click away.
 */
export function SidebarNav({
  library,
  page,
  scope,
  onScope,
  onStats,
  onSettings,
}: {
  library: LibraryData;
  /** Which top-level page is shown. */
  page: "library" | "project" | "stats" | "settings";
  /** The library scope being shown, or the scope of the open project. */
  scope: LibraryScope | null;
  onScope: (scope: LibraryScope) => void;
  onStats: () => void;
  onSettings: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const [open, setOpen] = useState<Record<ContentKind, boolean>>(readOpen);
  const counts = countByKindAndLanguage(library.projects);

  useEffect(() => {
    try {
      window.localStorage.setItem(OPEN_KEY, JSON.stringify(open));
    } catch {
      /* private mode: the state just does not persist */
    }
  }, [open]);

  // Opening a project or a language always reveals its group.
  useEffect(() => {
    const kind = scope?.kind;
    if (kind && kind !== "all") setOpen((current) => (current[kind] ? current : { ...current, [kind]: true }));
  }, [scope?.kind]);

  const toggle = useCallback((kind: ContentKind) => setOpen((current) => ({ ...current, [kind]: !current[kind] })), []);

  const inLibrary = page === "library" || page === "project";
  const homeActive = page === "library" && scope?.kind === "all";

  return (
    <nav className="nav" aria-label={t("پیمایش", "Navigation")}>
      <button className={`nav-item${homeActive ? " nav-active" : ""}`} onClick={() => onScope({ kind: "all", language: "all" })}>
        <span className="nav-icon">▤</span>
        <span>{t("داشبورد", "Dashboard")}</span>
        <span className="nav-count">{library.counts.projects}</span>
      </button>

      <div className="nav-section-label">{t("پکیج‌ها", "Packages")}</div>

      {PACKAGE_GROUPS.map((group) => {
        const isOpen = open[group.kind];
        const within = inLibrary && scope?.kind === group.kind;
        const headActive = page === "library" && within && scope?.language === "all";
        const total = counts[group.kind].total;
        const subId = `nav-sub-${group.kind}`;
        return (
          <div key={group.kind} className={`nav-group${isOpen ? " is-open" : ""}${within ? " is-within" : ""}`}>
            <div className="nav-group-head">
              <button
                className={`nav-item nav-group-title${headActive ? " nav-active" : ""}`}
                onClick={() => {
                  setOpen((current) => ({ ...current, [group.kind]: true }));
                  onScope({ kind: group.kind, language: "all" });
                }}
                title={t(group.fa, group.en)}
              >
                <span className="nav-icon">{group.icon}</span>
                <span>{t(group.fa, group.en)}</span>
                <span className="nav-count">{total}</span>
              </button>
              <button
                className="nav-caret"
                onClick={() => toggle(group.kind)}
                aria-expanded={isOpen}
                aria-controls={subId}
                aria-label={isOpen ? t("بستن فهرست زبان‌ها", "Collapse languages") : t("باز کردن فهرست زبان‌ها", "Expand languages")}
                title={isOpen ? t("بستن", "Collapse") : t("باز کردن", "Expand")}
              >
                <span aria-hidden="true">▾</span>
              </button>
            </div>
            {isOpen ? (
              <div className="nav-sub" id={subId} role="group" aria-label={t(group.fa, group.en)}>
                {SUPPORTED_LANGUAGES.map((language) => {
                  const count = counts[group.kind][language];
                  const active = within && scope?.language === language;
                  return (
                    <button
                      key={language}
                      className={`nav-sub-item${active ? " nav-active" : ""}${count === 0 ? " is-empty" : ""}`}
                      onClick={() => onScope({ kind: group.kind, language })}
                      title={`${t(group.fa, group.en)} · ${t(LANGUAGE_META[language].fa, LANGUAGE_META[language].en)}`}
                      aria-current={active ? "page" : undefined}
                    >
                      <span className="nav-flag">{LANGUAGE_META[language].flag}</span>
                      <span className="nav-sub-label">{t(LANGUAGE_META[language].fa, LANGUAGE_META[language].en)}</span>
                      <span className="nav-count">{count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}

      <div className="nav-section-label">{t("ابزارها", "Tools")}</div>

      <button className={`nav-item${page === "stats" ? " nav-active" : ""}`} onClick={onStats}>
        <span className="nav-icon">◔</span>
        <span>{t("آمار", "Statistics")}</span>
      </button>
      <button className={`nav-item${page === "settings" ? " nav-active" : ""}`} onClick={onSettings}>
        <span className="nav-icon">⚙</span>
        <span>{t("تنظیمات", "Settings")}</span>
      </button>
    </nav>
  );
}
