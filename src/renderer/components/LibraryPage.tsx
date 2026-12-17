import React, { useEffect, useMemo, useState } from "react";
import {
  LANGUAGE_META,
  SUPPORTED_LANGUAGES,
  type AppInfo,
  type ContentKind,
  type ExportSummary,
  type LibraryData,
  type ProjectSummary,
  type TargetLanguage,
} from "@shared/types";
import { Archive, BarChart3, CircleAlert, Clock3, Disc3, FileUp, FolderOpen, FolderSearch, History, Layers, MessagesSquare, Music, PackageCheck, PackageOpen, Plus, RefreshCw, ScanSearch, Search, Send, ShieldCheck, Sparkles, Trash2, Zap, type LucideIcon } from "lucide-react";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes, formatDate, formatSeconds, shortHash, versionLabel } from "../format";
import {
  PACKAGE_GROUPS,
  countByKindAndLanguage,
  facetOf,
  facetOptions,
  groupOf,
  inScope,
  scopeTitle,
  seasonLabel,
  type FacetValue,
  type LibraryScope,
} from "../libraryScope";
import { Badge, Button, Callout, Empty, Mono, Progress, Section, StatCard, useToast } from "./ui";
import { DropZone, extensionOf } from "./DropZone";
import { DeleteProjectDialog, type DeleteTarget } from "./DeleteProjectDialog";
import { IS_OPERATOR } from "@shared/edition";
import { KindIcon } from "./KindIcon";

const STATE_LABEL: Record<ProjectSummary["state"], { fa: string; en: string; tone: "muted" | "info" | "warn" | "ok" }> = {
  "raw-imported": { fa: "پیش‌نویس وارد‌شده", en: "raw imported", tone: "muted" },
  "audio-selected": { fa: "صوت انتخاب‌شده", en: "audio selected", tone: "info" },
  "sync-incomplete": { fa: "سینک ناتمام", en: "sync incomplete", tone: "warn" },
  "review-ready": { fa: "آمادهٔ خروجی", en: "ready to export", tone: "info" },
  approved: { fa: "آمادهٔ خروجی", en: "ready to export", tone: "ok" },
};

const isReady = (project: ProjectSummary): boolean => project.state === "approved" || project.state === "review-ready";

const RECENT_PROJECTS = 6;
const RECENT_EXPORTS = 8;

export function LibraryPage({
  library,
  info,
  busy,
  scope,
  onScope,
  onRefresh,
  onRescan,
  onImport,
  onNewProject,
  onOpenProject,
  onStats,
  onOpenWork,
}: {
  library: LibraryData;
  info: AppInfo | null;
  busy: string | null;
  /** Dashboard, one package type, or one package type in one language (chosen in the sidebar). */
  scope: LibraryScope;
  onScope: (scope: LibraryScope) => void;
  onRefresh: () => Promise<void>;
  onRescan: () => Promise<void>;
  /** Open dialog, or import a draft dropped onto the library page. */
  onImport: (file?: File) => Promise<void>;
  /** Blank song project, preset to the language being viewed. */
  onNewProject: (language?: TargetLanguage) => void;
  onOpenProject: (projectId: string) => void;
  onStats: () => void;
  /** Open dialog, or open a work package (.rdwork) dropped onto the library page (1.0.55). */
  onOpenWork: (file?: File) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [verifying, setVerifying] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  /** The project the delete dialog is open for (1.0.73). */
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  /** Second filter: an artist (songs) or a season (ReeTalk) inside the scope; "" = all. */
  const [facet, setFacet] = useState<FacetValue>("");

  // A new package type or language starts with every artist / season.
  useEffect(() => setFacet(""), [scope.kind, scope.language]);

  const needle = query.trim().toLowerCase();
  const kindById = useMemo(() => new Map(library.projects.map((project) => [project.projectId, project])), [library.projects]);
  const counts = useMemo(() => countByKindAndLanguage(library.projects), [library.projects]);

  const inKindScope = useMemo(() => library.projects.filter((project) => inScope(project, scope)), [library.projects, scope]);
  const facets = useMemo(() => (scope.kind === "all" ? [] : facetOptions(inKindScope, scope.kind)), [inKindScope, scope.kind]);
  const activeFacet = facet && facets.some((option) => option.value === facet) ? facet : "";
  const scoped = useMemo(
    () => (activeFacet ? inKindScope.filter((project) => facetOf(project) === activeFacet) : inKindScope),
    [inKindScope, activeFacet],
  );
  const scopedIds = useMemo(() => new Set(scoped.map((project) => project.projectId)), [scoped]);
  const projects = useMemo(
    () =>
      needle
        ? scoped.filter((project) => `${project.title} ${project.songId} ${project.artist}`.toLowerCase().includes(needle))
        : scoped,
    [scoped, needle],
  );

  const scopedExports = useMemo(
    () =>
      library.exports.filter((item) => {
        const project = kindById.get(item.projectId);
        const kind: ContentKind = project?.kind ?? "song";
        if (activeFacet && !scopedIds.has(item.projectId)) return false;
        return inScope({ kind, targetLanguage: item.targetLanguage }, scope);
      }),
    [library.exports, kindById, scope, activeFacet, scopedIds],
  );
  const exports = useMemo(
    () =>
      needle
        ? scopedExports.filter((item) => `${item.title} ${item.songId} ${item.displayVersion}`.toLowerCase().includes(needle))
        : scopedExports,
    [scopedExports, needle],
  );

  const stats = useMemo(() => {
    if (scope.kind === "all") return library.counts;
    return {
      songs: new Set(scoped.map((project) => project.songId)).size,
      projects: scoped.length,
      exports: scopedExports.length,
      published: scopedExports.filter((item) => item.publication).length,
      missing: scopedExports.filter((item) => item.fileState === "missing").length,
    };
  }, [scope.kind, library.counts, scoped, scopedExports]);

  const verifyExport = async (item: ExportSummary): Promise<void> => {
    setVerifying(item.exportId);
    try {
      const report = await api.exports.verify(item.exportId);
      if (report.verified) {
        toast.push(t(`بستهٔ ${versionLabel(item.versionCode)} سالم است.`, `Pack ${versionLabel(item.versionCode)} verified.`), "ok");
      } else {
        toast.push(`${t("بسته سالم نیست", "Pack verification failed")}: ${report.detail.join(" · ")}`, "bad");
      }
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setVerifying(null);
    }
  };

  /** One click from a library card: the same export as the project's export tab (1.0.36). */
  const quickExport = async (project: ProjectSummary): Promise<void> => {
    setExporting(project.projectId);
    try {
      const outcome = await api.exports.quick(project.projectId, {});
      const file = outcome.packPath.split(/[\\/]/).pop() ?? "";
      const host = outcome.hostCopy ? ` · ${outcome.hostCopy.fileName}` : "";
      // 1.0.72: unchanged content rebuilds the newest version (the same file); changed content becomes the next one.
      toast.push(
        outcome.placement === "same"
          ? t(
              `«${project.title}»: ${file} همان فایل قبلی است (چیزی تغییر نکرده، پس نسخهٔ تازه لازم نیست).`,
              `"${project.title}": ${file} is the same file as before (nothing changed, so no new version is needed).`,
            )
          : t(
              `خروجی «${project.title}» ساخته شد: ${versionLabel(outcome.versionCode)} · ${file}${host}`,
              `"${project.title}" exported: ${versionLabel(outcome.versionCode)} · ${file}${host}`,
            ),
        outcome.placement === "same" ? "info" : "ok",
      );
      if (outcome.hostCopyError) toast.push(`${t("نسخهٔ نام ساده نوشته نشد", "Simple-name copy not written")}: ${outcome.hostCopyError}`, "warn");
      await onRefresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.push(`${t(`خروجی «${project.title}» ساخته نشد`, `"${project.title}" was not exported`)}: ${message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")}`, "bad");
    } finally {
      setExporting(null);
    }
  };

  /** Delete dialog confirmed: the project, its export records and (if chosen) its package folder go. */
  const removeProject = async (project: ProjectSummary, deletePackages: boolean): Promise<void> => {
    try {
      const outcome = await api.projects.remove(project.projectId, { deletePackages });
      setDeleting(null);
      toast.push(
        outcome.packagesDeleted
          ? t(`«${project.title}» و پوشهٔ بسته‌هایش حذف شدند.`, `"${project.title}" and its package folder were deleted.`)
          : t(`«${project.title}» حذف شد.`, `"${project.title}" was deleted.`),
        "ok",
      );
      if (deletePackages && !outcome.packagesDeleted && outcome.sharedWith > 0) {
        toast.push(t("پوشهٔ بسته‌ها ماند: پروژهٔ دیگری همین شناسه را دارد.", "The package folder stayed: another project uses the same id."), "warn");
      }
      await onRefresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.push(`${t("حذف نشد", "Not deleted")}: ${message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")}`, "bad");
    }
  };

  const deleteTarget: DeleteTarget | null = deleting
    ? { kind: deleting.kind, title: deleting.title || deleting.songId, contentId: deleting.songId, language: deleting.targetLanguage, exportCount: deleting.exportCount }
    : null;

  /** Card button: the package folder (.rdpack versions, cover) in the file manager. */
  const openFolder = async (project: ProjectSummary): Promise<void> => {
    try {
      await api.projects.openFolder(project.projectId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.push(`${t("پوشه باز نشد", "Could not open the folder")}: ${message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")}`, "bad");
    }
  };

  const card = (project: ProjectSummary, showKind: boolean): React.ReactElement => (
    <ProjectCard
      key={project.projectId}
      project={project}
      showKind={showKind}
      onOpen={onOpenProject}
      exporting={exporting === project.projectId}
      exportLocked={exporting !== null && exporting !== project.projectId}
      onQuickExport={IS_OPERATOR ? undefined : (item) => void quickExport(item)}
      onOpenFolder={IS_OPERATOR ? undefined : (item) => void openFolder(item)}
      onDelete={setDeleting}
    />
  );

  const isHome = scope.kind === "all";
  const group = scope.kind === "all" ? null : groupOf(scope.kind);
  const unitFa = group ? group.itemFa : "پروژه";
  const unitEn = group ? group.itemEn : "project";

  const exportsTable = (rows: ExportSummary[]): React.ReactElement => (
    <ExportsTable
      rows={rows}
      projects={kindById}
      verifying={verifying}
      showKind={isHome}
      onVerify={(item) => void verifyExport(item)}
      onOpenProject={onOpenProject}
    />
  );

  return (
    <>
    <DeleteProjectDialog
      target={deleteTarget}
      allowPackages={!IS_OPERATOR}
      onCancel={() => setDeleting(null)}
      onConfirm={(deletePackages) => (deleting ? removeProject(deleting, deletePackages) : Promise.resolve())}
    />
    <DropZone
      kind="intake"
      disabled={busy === "import"}
      onFile={(file) => (extensionOf(file.name) === "rdwork" ? onOpenWork(file) : void onImport(file))}
      label={t("رها کنید: پیش‌نویس (.rddraft.json) یا بستهٔ کار (.rdwork)", "Drop a draft (.rddraft.json) or a work package (.rdwork)")}
      className="dropzone-page"
    >
      <div className="page">
        <div className="page-head">
          <div>
            {!isHome ? (
              <nav className="scope-crumbs" aria-label={t("مسیر", "Path")}>
                <button className="link" onClick={() => onScope({ kind: "all", language: "all" })}>
                  {t("داشبورد", "Dashboard")}
                </button>
                <span aria-hidden="true">›</span>
                {scope.language === "all" ? (
                  <span>{t(group!.fa, group!.en)}</span>
                ) : (
                  <>
                    <button className="link" onClick={() => onScope({ kind: scope.kind, language: "all" })}>
                      {t(group!.fa, group!.en)}
                    </button>
                    <span aria-hidden="true">›</span>
                    <span>{t(LANGUAGE_META[scope.language].fa, LANGUAGE_META[scope.language].en)}</span>
                  </>
                )}
              </nav>
            ) : null}
            {isHome ? (
              <div className="page-eyebrow">
                <Sparkles size={13} aria-hidden="true" />
                {t("مدیریت پکیج‌ها، ساده و یکپارچه", "Package management, simple and unified")}
              </div>
            ) : null}
            <div className="page-title-row">
              {group ? (
                <span className="scope-icon">
                  <KindIcon kind={group.kind} size={19} />
                </span>
              ) : null}
              <h1>{scopeTitle(scope, lang)}</h1>
            </div>
            <p className="muted">
              {IS_OPERATOR
                ? t(
                    "پیش‌نویس آهنگ را وارد کنید، صوت و کاور را بگذارید، لیریک و داستان را سینک کنید، ویس‌ها را ضبط کنید و در پایان «بستهٔ کار» را برای استودیو بفرستید.",
                    "Import the song draft, add the audio and cover, sync the lyrics and the story, record the voices, then send the work package to the studio.",
                  )
                : isHome
                ? t(
                    "خلاصهٔ پکیج‌های آهنگ و ری‌تاک به تفکیک زبان. از نوار کناری یک نوع پکیج یا یک زبان را باز کنید تا فقط همان‌ها را ببینید.",
                    "Song and ReeTalk packages by language. Open a package type or a language in the sidebar to see only those.",
                  )
                : scope.kind === "song"
                  ? t(
                      "پیش‌نویس آهنگ را وارد کنید، صوت را انتخاب کنید، لیریک را سینک کنید و بستهٔ آهنگ را بسازید.",
                      "Import a song draft, pick the audio, sync the lyrics and build the song pack.",
                    )
                  : t(
                      "پیش‌نویس گفت‌وگوی ری‌تاک را وارد کنید، صدای نوبت‌ها را بسازید یا انتخاب کنید، سینک کنید و بستهٔ ری‌تاک را بسازید.",
                      "Import a ReeTalk dialogue draft, generate or pick the turn audio, sync it and build the ReeTalk pack.",
                    )}
            </p>
          </div>
          <div className="page-actions">
            <Button variant="ghost" icon={RefreshCw} onClick={() => void onRefresh()}>
              {t("تازه‌سازی", "Refresh")}
            </Button>
            {scope.kind !== "reetalk" ? (
              <Button icon={Plus} onClick={() => onNewProject(scope.language === "all" ? undefined : scope.language)}>
                {t("آهنگ خالی", "Blank song")}
              </Button>
            ) : null}
            <Button icon={PackageOpen} onClick={() => onOpenWork()} disabled={busy === "import"}>
              {t("باز کردن بستهٔ کار", "Open work package")}
            </Button>
            <Button variant="primary" icon={FileUp} onClick={() => void onImport()} disabled={busy === "import"}>
              {busy === "import" ? "…" : t("ورود پیش‌نویس", "Import draft")}
            </Button>
          </div>
        </div>

        <div className="stat-strip">
          <StatCard
            icon={isHome ? Disc3 : scope.kind === "reetalk" ? KIND_STAT_ICON.reetalk : KIND_STAT_ICON.song}
            label={isHome ? t("آهنگ‌ها و گفت‌وگوها", "Songs & dialogues") : t(`${unitFa}\u200cهای یکتا`, `Unique ${unitEn}s`)}
            value={stats.songs}
          />
          <StatCard icon={Layers} label={t("پروژه‌ها", "Projects")} value={stats.projects} />
          {IS_OPERATOR ? null : (
            <>
              <StatCard icon={PackageCheck} label={t("نسخه‌های صادرشده", "Exported versions")} value={stats.exports} />
              <StatCard icon={Send} label={t("منتشرشده", "Published")} value={stats.published} tone={stats.published ? "ok" : "muted"} />
              <StatCard icon={CircleAlert} label={t("فایل گم‌شده", "Missing files")} value={stats.missing} tone={stats.missing ? "bad" : "muted"} />
            </>
          )}
        </div>

        <div className="toolbar">
          <label className="search-box">
            <Search size={15} aria-hidden="true" />
          <input
            className="input search"
            placeholder={
              isHome
                ? t("جست‌وجو در همهٔ پکیج‌ها: نام، شناسه یا هنرمند…", "Search all packages: title, id or artist…")
                : t(`جست‌وجو در ${scopeTitle(scope, "fa")}…`, `Search ${scopeTitle(scope, "en")}…`)
            }
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          </label>
          {group ? (
            <div className="filter-chips" role="group" aria-label={t("زبان", "Language")}>
              <button
                className={`chip${scope.language === "all" ? " chip-active" : ""}`}
                onClick={() => onScope({ kind: group.kind, language: "all" })}
              >
                {t("همهٔ زبان‌ها", "All languages")}
                <span className="chip-count">{counts[group.kind].total}</span>
              </button>
              {SUPPORTED_LANGUAGES.filter((language) => counts[group.kind][language] > 0 || scope.language === language).map((language) => (
                <button
                  key={language}
                  className={`chip${scope.language === language ? " chip-active" : ""}`}
                  onClick={() => onScope({ kind: group.kind, language })}
                >
                  <span className="chip-flag">{LANGUAGE_META[language].flag}</span>
                  {t(LANGUAGE_META[language].fa, LANGUAGE_META[language].en)}
                  <span className="chip-count">{counts[group.kind][language]}</span>
                </button>
              ))}
            </div>
          ) : null}
          {IS_OPERATOR ? null : <div className="toolbar-right">
            <span className="archive-path" title={library.archiveDir}>
              <Archive size={13} aria-hidden="true" />
              {t("پوشهٔ بایگانی", "Archive")}: <Mono>{library.archiveDir || "—"}</Mono>
            </span>
            <Button variant="ghost" size="sm" icon={ScanSearch} onClick={() => void onRescan()} disabled={busy === "rescan"}>
              {busy === "rescan" ? "…" : t("اسکن مجدد", "Rescan")}
            </Button>
            <Button variant="ghost" size="sm" icon={BarChart3} onClick={onStats}>
              {t("آمار", "Statistics")}
            </Button>
          </div>}
        </div>

        {group && facets.length > 1 ? (
          <div className="facet-row">
            <span className="facet-label">{group.kind === "song" ? t("خواننده", "Artist") : t("فصل", "Season")}</span>
            <div className="filter-chips" role="group" aria-label={group.kind === "song" ? t("فیلتر خواننده", "Artist filter") : t("فیلتر فصل", "Season filter")}>
              <button className={`chip${activeFacet === "" ? " chip-active" : ""}`} onClick={() => setFacet("")} aria-pressed={activeFacet === ""}>
                {group.kind === "song" ? t("همهٔ خواننده‌ها", "All artists") : t("همهٔ فصل‌ها", "All seasons")}
                <span className="chip-count">{inKindScope.length}</span>
              </button>
              {facets.map((option) => (
                <button
                  key={option.value}
                  className={`chip${activeFacet === option.value ? " chip-active" : ""}`}
                  onClick={() => setFacet(activeFacet === option.value ? "" : option.value)}
                  aria-pressed={activeFacet === option.value}
                  title={option.hint ? `${t("دسته", "Category")}: ${option.hint}` : undefined}
                >
                  {group.kind === "song"
                    ? option.value === "?"
                      ? t("بدون خواننده", "No artist")
                      : <bdi>{option.label}</bdi>
                    : seasonLabel(option.value, lang)}
                  {group.kind === "reetalk" && option.value !== "?" ? <span className="chip-code">{option.value}</span> : null}
                  <span className="chip-count">{option.count}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!info?.safeStorage ? (
          <Callout tone="warn" title={t("محافظت کلید در این سیستم‌عامل در دسترس نیست", "OS key protection is unavailable")}>
            {t(
              "کلیدها بدون رمزنگاری سیستمی ذخیره می‌شوند. پیش از انتشار، کلیدها را با گذرواژه پشتیبان‌گیری کنید.",
              "Keys are stored without OS-level encryption. Back them up with a passphrase before publishing.",
            )}
          </Callout>
        ) : null}

        {library.projects.length === 0 ? (
          <Empty
            title={t("هنوز پروژه‌ای نیست", "No projects yet")}
            body={IS_OPERATOR ? t(
              "فایل .rddraft.json آهنگ را وارد کنید (یا همین‌جا بکشید و رها کنید)، یک آهنگ خالی بسازید، یا بستهٔ کاری را که از استودیو گرفته‌اید باز کنید.",
              "Import the song's .rddraft.json (or drag & drop it here), start a blank song, or open a work package you received from the studio.",
            ) : t(
              "فایل .rddraft.json ساختهٔ ایجنت را وارد کنید (یا همین‌جا بکشید و رها کنید) یا یک آهنگ خالی بسازید. نوع پکیج (آهنگ یا ری‌تاک) خودکار تشخیص داده می‌شود. ورود پیش‌نویس مجوز انتشار نیست.",
              "Import the agent's .rddraft.json (or drag & drop it here) or start a blank song. The package type (song or ReeTalk) is detected automatically. Importing a draft is not a publishing licence.",
            )}
            action={
              <div className="row gap">
                <Button variant="primary" icon={FileUp} onClick={() => void onImport()}>
                  {t("ورود پیش‌نویس", "Import draft")}
                </Button>
                <Button icon={Plus} onClick={() => onNewProject()}>
                  {t("آهنگ خالی", "Blank song")}
                </Button>
              </div>
            }
          />
        ) : isHome && !needle ? (
          <>
            <div className="kind-panels">
              {PACKAGE_GROUPS.map((item) => (
                <KindPanel key={item.kind} kind={item.kind} projects={library.projects} onScope={onScope} />
              ))}
            </div>

            <Section
              icon={Clock3}
              title={t("آخرین پروژه‌های ویرایش‌شده", "Recently edited projects")}
              description={t("برای دیدن همهٔ پروژه‌ها، یک نوع پکیج یا زبان را از نوار کناری باز کنید.", "Open a package type or a language in the sidebar to see every project.")}
            >
              <div className="project-grid">
                {[...library.projects]
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .slice(0, RECENT_PROJECTS)
                  .map((project) => (
                    card(project, true)
                  ))}
              </div>
            </Section>

            {IS_OPERATOR ? null : <Section
              icon={History}
              title={t("آخرین خروجی‌ها", "Latest exports")}
              description={t(
                "فقط چند خروجی آخر. فهرست کامل هر نوع و هر زبان در صفحهٔ همان پکیج است.",
                "Only the most recent exports. The full list of each type and language is on that package's page.",
              )}
            >
              {library.exports.length === 0 ? (
                <p className="muted">{t("هنوز بسته‌ای ساخته نشده است.", "No pack has been built yet.")}</p>
              ) : (
                exportsTable(library.exports.slice(0, RECENT_EXPORTS))
              )}
            </Section>}
          </>
        ) : (
          <>
            {projects.length === 0 ? (
              <Empty
                icon={needle ? Search : group ? KIND_STAT_ICON[group.kind] : Layers}
                title={
                  needle
                    ? t("چیزی پیدا نشد", "Nothing found")
                    : activeFacet
                      ? t("با این فیلتر پروژه‌ای نیست", "No projects with this filter")
                      : t(`در ${scopeTitle(scope, "fa")} هنوز پروژه‌ای نیست`, `No projects in ${scopeTitle(scope, "en")} yet`)
                }
                body={
                  needle
                    ? t("عبارت جست‌وجو را عوض کنید.", "Try another search.")
                    : t(
                        "پیش‌نویس را وارد کنید (یا همین‌جا بکشید و رها کنید)؛ نوع و زبانش از خود فایل خوانده می‌شود.",
                        "Import a draft (or drag & drop it here); its type and language are read from the file.",
                      )
                }
              />
            ) : scope.language === "all" ? (
              SUPPORTED_LANGUAGES.filter((language) => projects.some((project) => project.targetLanguage === language)).map((language) => {
                const items = projects.filter((project) => project.targetLanguage === language);
                return (
                  <section key={language} className="lang-group">
                    <header className="lang-group-head">
                      <button
                        className="lang-group-title"
                        onClick={() => onScope({ kind: scope.kind, language })}
                        disabled={!group}
                        title={group ? t("فقط همین زبان", "Only this language") : undefined}
                      >
                        <span className="nav-flag">{LANGUAGE_META[language].flag}</span>
                        {t(LANGUAGE_META[language].fa, LANGUAGE_META[language].en)}
                      </button>
                      <Badge tone="muted">
                        {items.length} {t(unitFa, unitEn)}
                      </Badge>
                    </header>
                    <div className="project-grid">
                      {items.map((project) => (
                        card(project, isHome)
                      ))}
                    </div>
                  </section>
                );
              })
            ) : (
              <div className="project-grid">
                {projects.map((project) => (
                  card(project, isHome)
                ))}
              </div>
            )}

            {IS_OPERATOR ? null : <Section
              icon={PackageCheck}
              title={t(`نسخه‌ها و فایل‌های خروجی · ${scopeTitle(scope, "fa")}`, `Versions and output files · ${scopeTitle(scope, "en")}`)}
              description={t(
                "«آخرین نسخه» را با «همهٔ نسخه‌ها» اشتباه نگیرید؛ نسخه‌های قدیمی به‌عنوان منسوخ علامت می‌خورند.",
                "Do not confuse the latest version with all versions; older packs are marked superseded.",
              )}
              actions={
                <Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => void onRefresh()}>
                  {t("تازه‌سازی", "Refresh")}
                </Button>
              }
            >
              {exports.length === 0 ? (
                <p className="muted">
                  {t(
                    "در این بخش هنوز بسته‌ای ساخته نشده است. از تب «خروجی» پروژه با یک کلیک فایل را بسازید.",
                    "No pack has been built here yet. Open a project's export tab and press the button.",
                  )}
                </p>
              ) : (
                exportsTable(exports)
              )}
            </Section>}
          </>
        )}

        <p className="tiny foot-note">
          {t(
            `دادهٔ محلی: ${library.dataDir || "—"} · زبان رابط ${lang === "fa" ? "فارسی" : "English"}`,
            `Local data: ${library.dataDir || "—"} · interface ${lang === "fa" ? "Persian" : "English"}`,
          )}
        </p>
      </div>
    </DropZone>
    </>
  );
}

/** Dashboard panel of one package type: a tile per language that has projects. */
function KindPanel({
  kind,
  projects,
  onScope,
}: {
  kind: ContentKind;
  projects: ProjectSummary[];
  onScope: (scope: LibraryScope) => void;
}): React.ReactElement {
  const { t } = useLang();
  const group = groupOf(kind);
  const own = projects.filter((project) => project.kind === kind);
  const languages = SUPPORTED_LANGUAGES.filter((language) => own.some((project) => project.targetLanguage === language));
  return (
    <section className="kind-panel">
      <header className="kind-panel-head">
        <button className="kind-panel-title" onClick={() => onScope({ kind, language: "all" })}>
          <span className="scope-icon">
            <KindIcon kind={kind} size={17} />
          </span>
          {t(group.fa, group.en)}
        </button>
        <Badge tone={own.length ? "info" : "muted"}>
          {own.length} {t("پروژه", "projects")}
        </Badge>
      </header>
      {languages.length === 0 ? (
        <p className="muted tiny">
          {t(`هنوز ${group.itemFa}ی وارد نشده است.`, `No ${group.itemEn} imported yet.`)}
        </p>
      ) : (
        <div className="lang-tiles">
          {languages.map((language) => {
            const items = own.filter((project) => project.targetLanguage === language);
            const ready = items.filter(isReady).length;
            const exported = items.filter((project) => project.latestExportVersion).length;
            const errors = items.filter((project) => project.issueCount > 0).length;
            return (
              <button key={language} className="lang-tile" onClick={() => onScope({ kind, language })}>
                <span className="lang-tile-head">
                  <span className="nav-flag">{LANGUAGE_META[language].flag}</span>
                  <strong>{t(LANGUAGE_META[language].fa, LANGUAGE_META[language].en)}</strong>
                  <span className="lang-tile-count">{items.length}</span>
                </span>
                <Progress value={exported} max={items.length} tone="ok" />
                <span className="lang-tile-meta">
                  <span>{t(`${exported} خروجی‌گرفته`, `${exported} exported`)}</span>
                  <span>{t(`${ready} آماده`, `${ready} ready`)}</span>
                  {errors ? <span className="lang-tile-bad">{t(`${errors} با خطا`, `${errors} with errors`)}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Why the card's quick export is not available yet; null = ready. */
function quickExportBlocker(project: ProjectSummary, t: (fa: string, en: string) => string): string | null {
  if (!project.audio) return t("اول صوت را انتخاب کنید.", "Select the audio first.");
  if (project.lineCount === 0) return t("محتوایی برای خروجی نیست.", "There is nothing to export.");
  if (project.timedCount < project.lineCount)
    return t(`${project.lineCount - project.timedCount} مورد هنوز سینک نشده است.`, `${project.lineCount - project.timedCount} item(s) are not synced yet.`);
  if (project.issueCount > 0) return t(`${project.issueCount} خطای محتوایی را اول برطرف کنید.`, `Fix the ${project.issueCount} content error(s) first.`);
  return null;
}

function ProjectCard({
  project,
  showKind,
  onOpen,
  onQuickExport,
  onOpenFolder,
  onDelete,
  exporting = false,
  exportLocked = false,
}: {
  project: ProjectSummary;
  showKind: boolean;
  onOpen: (projectId: string) => void;
  onQuickExport?: (project: ProjectSummary) => void;
  onOpenFolder?: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
  /** This card's export is running. */
  exporting?: boolean;
  /** Another card's export is running. */
  exportLocked?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const talk = project.kind === "reetalk";
  const blocker = quickExportBlocker(project, t);
  return (
    <article className="project-card">
      <header>
        <div>
          <h3>{project.title || "(untitled)"}</h3>
          <div className="project-sub">
            {showKind ? (
              <>
                <span className="kind-tag">
                  <KindIcon kind={project.kind} size={11} />
                  {t(groupOf(project.kind).itemFa, groupOf(project.kind).itemEn)}
                </span>
                <span>·</span>
              </>
            ) : null}
            <Mono>{project.songId}</Mono>
            <span>·</span>
            <span>{project.targetLanguage.toUpperCase()}</span>
            <span>·</span>
            <span>{project.level || "—"}</span>
          </div>
        </div>
        <Badge tone={STATE_LABEL[project.state].tone}>{t(STATE_LABEL[project.state].fa, STATE_LABEL[project.state].en)}</Badge>
      </header>

      <div className="project-metrics">
        <div>
          <span className="metric-label">{t("صوت", "Audio")}</span>
          <span className="metric-value">
            {project.audio ? `${formatSeconds(project.audio.durationMs)} · ${formatBytes(project.audio.bytes)}` : t("انتخاب نشده", "not selected")}
          </span>
        </div>
        <div>
          <span className="metric-label">{talk ? t("سینک نوبت‌ها", "Timed turns") : t("سینک سطرها", "Timed lines")}</span>
          <span className="metric-value">
            {project.timedCount}/{project.lineCount}
          </span>
          <Progress value={project.timedCount} max={project.lineCount} tone="info" />
        </div>
        <div>
          <span className="metric-label">{t("بازبینی", "Reviewed")}</span>
          <span className="metric-value">
            {project.reviewedCount}/{project.lineCount}
          </span>
          <Progress value={project.reviewedCount} max={project.lineCount} tone="ok" />
        </div>
        <div>
          <span className="metric-label">{t("نسخه‌ها", "Versions")}</span>
          <span className="metric-value">{project.latestExportVersion ? versionLabel(project.latestExportVersion) : "—"}</span>
        </div>
      </div>

      {project.issueCount > 0 ? (
        <div className="inline-warn">{t(`${project.issueCount} خطای محتوایی`, `${project.issueCount} content errors`)}</div>
      ) : null}

      <footer>
        <div className="row gap-sm">
          <Button size="sm" variant="primary" icon={FolderOpen} onClick={() => onOpen(project.projectId)}>
            {t("باز کردن", "Open")}
          </Button>
          {onQuickExport ? (
            <Button
              size="sm"
              variant="ghost"
              icon={Zap}
              disabled={!!blocker || exporting || exportLocked}
              onClick={() => onQuickExport(project)}
              title={
                blocker ??
                t(
                  `خروجی سریع: بستهٔ ${project.latestExportVersion ? `نسخهٔ بعد از ${versionLabel(project.latestExportVersion)}` : "اول"} مستقیم در پوشهٔ آرشیو ساخته می‌شود (مثل دکمهٔ تب «خروجی»).`,
                  `Quick export: builds the ${project.latestExportVersion ? `version after ${versionLabel(project.latestExportVersion)}` : "first version"} straight into the archive folder (same as the export tab's button).`,
                )
              }
            >
              {exporting ? t("در حال ساخت…", "Exporting…") : t("خروجی سریع", "Quick export")}
            </Button>
          ) : null}
          {onOpenFolder ? (
            <Button
              size="sm"
              variant="ghost"
              icon={FolderSearch}
              onClick={() => onOpenFolder(project)}
              title={t(
                `پوشهٔ این ${talk ? "مکالمه" : "آهنگ"} را در ویندوز باز می‌کند: ${project.targetLanguage}\\${project.songId} داخل پوشهٔ خروجی (فایل‌های .rdpack و کاور).`,
                `Opens this ${talk ? "dialogue" : "song"}'s folder in Explorer: ${project.targetLanguage}\\${project.songId} inside the archive folder (.rdpack files and cover).`,
              )}
            >
              {t("پوشه", "Folder")}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            disabled={exporting}
            onClick={() => onDelete(project)}
            title={t(`حذف این ${talk ? "مکالمه" : "آهنگ"} از استودیو`, `Delete this ${talk ? "dialogue" : "song"} from the Studio`)}
          >
            {t("حذف", "Delete")}
          </Button>
        </div>
        <span className="tiny">{formatDate(project.updatedAt)}</span>
      </footer>
    </article>
  );
}

function ExportsTable({
  rows,
  projects,
  verifying,
  showKind,
  onVerify,
  onOpenProject,
}: {
  rows: ExportSummary[];
  projects: Map<string, ProjectSummary>;
  verifying: string | null;
  showKind: boolean;
  onVerify: (item: ExportSummary) => void;
  onOpenProject: (projectId: string) => void;
}): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{t("پروژه", "Project")}</th>
            <th>{t("نسخه", "Version")}</th>
            <th>{t("حجم / هش", "Size / hash")}</th>
            <th>{t("کلیدها", "Keys")}</th>
            <th>{t("وضعیت", "State")}</th>
            <th>{t("تاریخ", "Date")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            const kind = projects.get(item.projectId)?.kind ?? "song";
            return (
              <tr key={item.exportId}>
                <td>
                  <button className="link" onClick={() => onOpenProject(item.projectId)}>
                    {item.title}
                  </button>
                  <div className="tiny">
                    {showKind ? <span className="kind-tag">{t(groupOf(kind).itemFa, groupOf(kind).itemEn)}</span> : null}{" "}
                    <Mono>{item.songId}</Mono> · {item.targetLanguage.toUpperCase()}
                  </div>
                </td>
                <td>
                  <Mono>{versionLabel(item.versionCode)}</Mono>
                  <div className="tiny">{item.displayVersion}</div>
                </td>
                <td>
                  <div>{formatBytes(item.packSize)}</div>
                  <div className="tiny">
                    <Mono title={item.packSha256}>{shortHash(item.packSha256)}</Mono>
                  </div>
                </td>
                <td className="tiny">
                  <div>{item.encryptionKeyId}</div>
                </td>
                <td>
                  <div className="badge-stack">
                    {item.fileState === "missing" ? (
                      <Badge tone="bad">{t("فایل گم‌شده", "missing")}</Badge>
                    ) : item.superseded ? (
                      <Badge tone="muted">{t("منسوخ", "superseded")}</Badge>
                    ) : (
                      <Badge tone="info">{t("آخرین", "latest")}</Badge>
                    )}
                    {item.publication ? <Badge tone="ok">{t("منتشرشده", "published")}</Badge> : null}
                  </div>
                </td>
                <td className="tiny">{formatDate(item.exportedAt)}</td>
                <td>
                  <div className="row gap-sm">
                    <Button size="sm" variant="ghost" icon={ShieldCheck} disabled={item.fileState === "missing" || verifying === item.exportId} onClick={() => onVerify(item)}>
                      {verifying === item.exportId ? "…" : t("بررسی", "Verify")}
                    </Button>
                    <Button size="sm" variant="ghost" icon={FolderOpen} onClick={() => void api.exports.openFolder(item.exportId)}>
                      {t("پوشه", "Folder")}
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const KIND_STAT_ICON: Record<ContentKind, LucideIcon> = { song: Music, reetalk: MessagesSquare };

