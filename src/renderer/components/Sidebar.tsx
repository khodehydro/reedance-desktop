import React, { useCallback, useEffect, useState } from "react";
import { LANGUAGE_META, SUPPORTED_LANGUAGES, type ContentKind, type LibraryData } from "@shared/types";
import { BarChart3, ChevronDown, Clapperboard, Download, LayoutDashboard, PackageOpen, Settings as SettingsIcon } from "lucide-react";
import { useLang } from "../i18n";
import { PACKAGE_GROUPS, countByKindAndLanguage, type LibraryScope } from "../libraryScope";
import { KindIcon } from "./KindIcon";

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
  onReeview,
  onOpenWork,
  onDownload,
}: {
  library: LibraryData;
  /** Which top-level page is shown. */
  page: "library" | "project" | "stats" | "settings" | "reeview" | "download";
  /** The library scope being shown, or the scope of the open project. */
  scope: LibraryScope | null;
  onScope: (scope: LibraryScope) => void;
  /** Absent in Reedance Operator (1.0.55). */
  onStats?: () => void;
  onSettings: () => void;
  /** Open a work package (.rdwork, 1.0.55). */
  onOpenWork?: () => void;
  /** ReeView (1.0.50): films and animations, outside the song/ReeTalk library. */
  onReeview?: () => void;
  /** «دانلود آهنگ» (1.0.64): songs from Spotify / YouTube links, in both apps. */
  onDownload: () => void;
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
      <div className="nav-section-label">{t("منوی اصلی", "Main menu")}</div>

      <button className={`nav-item${homeActive ? " nav-active" : ""}`} onClick={() => onScope({ kind: "all", language: "all" })} title={t("داشبورد", "Dashboard")}>
        <span className="nav-icon">
          <LayoutDashboard size={18} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="nav-label-text">{t("داشبورد", "Dashboard")}</span>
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
                <span className="nav-icon">
                  <KindIcon kind={group.kind} size={18} />
                </span>
                <span className="nav-label-text">{t(group.fa, group.en)}</span>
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
                <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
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

      {onReeview ? (
        <button className={`nav-item${page === "reeview" ? " nav-active" : ""}`} onClick={onReeview} title={t("ReeView: فیلم و انیمیشن", "ReeView: films and animation")}>
          <span className="nav-icon">
            <Clapperboard size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="nav-label-text">{t("ReeView (فیلم)", "ReeView (films)")}</span>
        </button>
      ) : null}

      <div className="nav-section-label">{t("ابزارها", "Tools")}</div>

      <button className={`nav-item${page === "download" ? " nav-active" : ""}`} onClick={onDownload} title={t("دانلود آهنگ از لینک اسپاتیفای / یوتیوب", "Download songs from Spotify / YouTube links")}>
        <span className="nav-icon">
          <Download size={18} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="nav-label-text">{t("دانلود آهنگ", "Song download")}</span>
      </button>

      {onOpenWork ? (
        <button className="nav-item" onClick={onOpenWork} title={t("باز کردن بستهٔ کار (.rdwork)", "Open a work package (.rdwork)")}>
          <span className="nav-icon">
            <PackageOpen size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="nav-label-text">{t("بستهٔ کار", "Work package")}</span>
        </button>
      ) : null}
      {onStats ? (
        <button className={`nav-item${page === "stats" ? " nav-active" : ""}`} onClick={onStats} title={t("آمار", "Statistics")}>
          <span className="nav-icon">
            <BarChart3 size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="nav-label-text">{t("آمار", "Statistics")}</span>
        </button>
      ) : null}
      <button className={`nav-item${page === "settings" ? " nav-active" : ""}`} onClick={onSettings} title={t("تنظیمات", "Settings")}>
        <span className="nav-icon">
          <SettingsIcon size={18} strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="nav-label-text">{t("تنظیمات", "Settings")}</span>
      </button>
    </nav>
  );
}
