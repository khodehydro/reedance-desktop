import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LANGUAGE_META,
  SUPPORTED_LANGUAGES,
  type AppInfo,
  type LibraryData,
  type Settings,
  type TargetLanguage,
  type ThemeMode,
} from "@shared/types";
import { api, isMock } from "./api";
import { LangContext, type Lang } from "./i18n";
import { Heart, Monitor, Moon, Sun } from "lucide-react";
import { LibraryPage } from "./components/LibraryPage";
import { SidebarNav } from "./components/Sidebar";
import { HOME_SCOPE, groupOf, scopeTitle, type LibraryScope } from "./libraryScope";
import { ProjectPage } from "./components/ProjectPage";
import { ReeviewHome } from "./reeview/ReeviewHome";
import { StatsPage } from "./components/StatsPage";
import { SettingsPage } from "./components/SettingsPage";
import { useFileDragHint } from "./components/DropZone";
import { lyricSyncMessage } from "./lyricSyncText";
import { WorkImportModal, workImportedMessage } from "./components/WorkPackage";
import { APP_NAME, APP_TAGLINE, IS_OPERATOR } from "@shared/edition";
import type { WorkPreview } from "@shared/work";
import {
  Badge,
  Button,
  Callout,
  Field,
  Modal,
  Select,
  Spinner,
  TextInput,
  ToastProvider,
  useToast,
} from "./components/ui";

type View =
  | ({ name: "library" } & LibraryScope)
  | { name: "project"; projectId: string }
  | { name: "stats" }
  | { name: "settings" }
  /** ReeView (1.0.50): the film list, or one film. */
  | { name: "reeview"; projectId?: string };

const EMPTY_LIBRARY: LibraryData = {
  projects: [],
  exports: [],
  archiveDir: "",
  dataDir: "",
  counts: { songs: 0, projects: 0, exports: 0, published: 0, missing: 0 },
};

const LOCALES: Record<TargetLanguage, string> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((language) => [language, LANGUAGE_META[language].locale]),
) as Record<TargetLanguage, string>;

/** Reedance Operator (1.0.55) shows songs only. */
function editionLibrary(data: LibraryData): LibraryData {
  return IS_OPERATOR ? { ...data, projects: data.projects.filter((project) => project.kind === "song") } : data;
}

/**
 * How long the brand splash stays on screen at least, counted from the moment the window is really visible
 * (public/boot-splash.js stores it in data-shown-at): its whole entrance (about 1.6 s) plus a short hold.
 */
const SPLASH_MIN_VISIBLE_MS = 2200;

/** The brand splash of index.html fades out (460 ms, the stage grows 5%) and is removed. */
function leaveBootSplash(): void {
  const splash = document.getElementById("boot-splash");
  if (!splash || splash.classList.contains("leaving")) return;
  splash.classList.add("leaving");
  window.setTimeout(() => splash.remove(), 500);
}

/**
 * Leaves the splash once it has been seen for SPLASH_MIN_VISIBLE_MS. While the window is still hidden there is no
 * shown-at yet, so this waits for boot-splash.js to report it. Without that script (tests) the page start counts.
 */
function leaveBootSplashWhenSeen(): () => void {
  const splash = document.getElementById("boot-splash");
  if (!splash) return () => undefined;
  let timer = 0;
  const schedule = (): boolean => {
    const armed = splash.hasAttribute("data-armed");
    const shownAt = armed ? Number(splash.getAttribute("data-shown-at") ?? NaN) : 0;
    if (!Number.isFinite(shownAt)) return false;
    timer = window.setTimeout(leaveBootSplash, Math.max(0, shownAt + SPLASH_MIN_VISIBLE_MS - performance.now()));
    return true;
  };
  const onShown = (): void => {
    if (schedule()) splash.removeEventListener("reedance-splash-shown", onShown);
  };
  if (!schedule()) splash.addEventListener("reedance-splash-shown", onShown);
  return () => {
    splash.removeEventListener("reedance-splash-shown", onShown);
    window.clearTimeout(timer);
  };
}

function AppInner(): React.ReactElement {
  useFileDragHint();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [library, setLibrary] = useState<LibraryData>(EMPTY_LIBRARY);
  const [view, setView] = useState<View>({ name: "library", ...HOME_SCOPE });
  /** Where "back" from a project returns: the library scope it was opened from. */
  const [lastScope, setLastScope] = useState<LibraryScope>(HOME_SCOPE);
  const [newProjectLanguage, setNewProjectLanguage] = useState<TargetLanguage | undefined>(undefined);
  const [booted, setBooted] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** A work package opened for import (1.0.55): shown before anything changes. */
  const [workPreview, setWorkPreview] = useState<WorkPreview | null>(null);
  const toast = useToast();

  const openScope = useCallback((scope: LibraryScope) => {
    setLastScope(scope);
    setView({ name: "library", ...scope });
  }, []);
  const backToLibrary = useCallback(() => setView({ name: "library", ...lastScope }), [lastScope]);

  const lang: Lang = settings?.lang ?? "fa";
  const theme: ThemeMode = settings?.theme ?? "dark";

  // Theme lives on <html data-theme>; CSS variables do the rest. "system"
  // follows the OS preference and re-evaluates when it changes.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = (): void => {
      const resolved = theme === "system" ? (media.matches ? "light" : "dark") : theme;
      document.documentElement.dataset.theme = resolved;
      document.body.dataset.theme = resolved;
    };
    apply();
    if (theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  const toggleTheme = useCallback(async () => {
    if (!settings) return;
    const next: ThemeMode =
      settings.theme === "light" ? "dark" : settings.theme === "dark" ? "system" : "light";
    const saved = await api.settings.set({ theme: next });
    setSettings(saved);
  }, [settings]);

  const refreshLibrary = useCallback(async () => {
    try {
      const data = await api.library.list();
      setLibrary(editionLibrary(data));
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    }
  }, [toast]);

  const bootstrap = useCallback(async () => {
    try {
      const [nextInfo, nextSettings, nextLibrary] = await Promise.all([
        api.app.info(),
        api.settings.get(),
        api.library.list(),
      ]);
      setInfo(nextInfo);
      setSettings(nextSettings);
      setLibrary(editionLibrary(nextLibrary));
      setBooted(true);
    } catch (error) {
      setFatal(error instanceof Error ? error.message : String(error));
      setBooted(true);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // The brand splash (index.html) leaves once the library is loaded, and never before it has been seen long enough.
  useEffect(() => {
    if (!booted) return;
    return leaveBootSplashWhenSeen();
  }, [booted]);

  useEffect(() => {
    const offLibrary = api.app.onLibraryChanged(() => {
      void refreshLibrary();
    });
    return offLibrary;
  }, [refreshLibrary]);

  const runImport = useCallback(async (file?: File) => {
    setBusy("import");
    try {
      const outcome = await api.projects.importDraft(file);
      if (!outcome) return;
      if (outcome.kind === "reeview" && !IS_OPERATOR) {
        // A film JSON dropped on the general import opens in the ReeView section.
        setView({ name: "reeview", projectId: outcome.projectId });
        toast.push(lang === "fa" ? `فیلم «${outcome.title}» در بخش ReeView وارد شد. حالا فیلم را وصل کنید.` : `Film "${outcome.title}" imported into ReeView. Now link the video.`, "ok");
        return;
      }
      await refreshLibrary();
      setView({ name: "project", projectId: outcome.projectId });
      toast.push(
        lang === "fa"
          ? `پیش‌نویس «${outcome.title}» وارد شد. صوت را جداگانه انتخاب کنید.`
          : `Draft "${outcome.title}" imported. Select the audio separately.`,
        "ok",
      );
      if (outcome.warnings.length) {
        toast.push(
          lang === "fa"
            ? `${outcome.warnings.length} هشدار محتوایی ثبت شد.`
            : `${outcome.warnings.length} content warnings recorded.`,
          "warn",
        );
      }
      if (outcome.lyricSync) {
        const message = lyricSyncMessage(outcome.lyricSync, (fa, en) => (lang === "fa" ? fa : en));
        toast.push(`${message.title} — ${message.body}`, message.tone);
      }
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(null);
    }
  }, [lang, refreshLibrary, toast]);

  const openWork = useCallback(
    async (file?: File) => {
      try {
        const preview = await api.work.preview(file);
        if (preview) setWorkPreview(preview);
      } catch (error) {
        toast.push((error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ""), "bad");
      }
    },
    [toast],
  );

  const changeLang = useCallback(
    async (next: Lang) => {
      const updated = await api.settings.set({ lang: next });
      setSettings(updated);
    },
    [],
  );

  useEffect(() => {
    const off = api.app.onCommand((command) => {
      if (command === "import-draft") void runImport();
      else if (command === "import-work") void openWork();
      else if (command === "new-project") setNewProjectOpen(true);
      else if (command === "open-settings") setView({ name: "settings" });
      else if (command === "open-stats" && !IS_OPERATOR) setView({ name: "stats" });
    });
    return off;
  }, [runImport, openWork]);

  const ctxValue = useMemo(
    () => ({ lang, setLang: (next: Lang) => void changeLang(next), t: (fa: string, en: string) => (lang === "fa" ? fa : en) }),
    [lang, changeLang],
  );

  const t = ctxValue.t;

  const rescan = useCallback(async () => {
    setBusy("rescan");
    try {
      const report = await api.app.rescan();
      await refreshLibrary();
      toast.push(
        t(
          `اسکن مجدد: ${report.present}/${report.scanned} بسته موجود، ${report.orphans.length} فایل یتیم.`,
          `Rescan: ${report.present}/${report.scanned} packs present, ${report.orphans.length} orphan files.`,
        ),
        report.missing.length ? "warn" : "ok",
      );
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
    } finally {
      setBusy(null);
    }
  }, [refreshLibrary, t, toast]);

  const openProject = view.name === "project" ? library.projects.find((project) => project.projectId === view.projectId) ?? null : null;
  const currentScope: LibraryScope | null =
    view.name === "library"
      ? { kind: view.kind, language: view.language }
      : openProject
        ? { kind: openProject.kind, language: openProject.targetLanguage }
        : null;

  return (
    <LangContext.Provider value={ctxValue}>
      <div className="app" dir={lang === "fa" ? "rtl" : "ltr"}>
        <aside className="sidebar">
          <button className="brand" onClick={() => openScope(HOME_SCOPE)} title={APP_NAME}>
            <img src="./logo.png" alt="" />
            <span>
              <strong>reedance</strong>
              <small>{APP_TAGLINE}</small>
            </span>
          </button>
          <SidebarNav
            library={library}
            page={view.name}
            scope={currentScope}
            onScope={openScope}
            onStats={IS_OPERATOR ? undefined : () => setView({ name: "stats" })}
            onSettings={() => setView({ name: "settings" })}
            onReeview={IS_OPERATOR ? undefined : () => setView({ name: "reeview" })}
            onOpenWork={() => void openWork()}
          />

          <div className="sidebar-foot">
            {info ? (
              <div className="sidebar-meta">
                <Badge tone={info.safeStorage ? "info" : "warn"} title={info.dataDir}>
                  {info.safeStorage ? t("کلید محافظت‌شده", "protected keys") : t("کلید بدون محافظت", "unprotected keys")}
                </Badge>
                <span className="tiny">v{info.version}</span>
              </div>
            ) : null}
            <button
              className="hydro"
              onClick={() => setView({ name: "settings" })}
              title={t("دربارهٔ برنامه", "About the app")}
            >
              developed with <Heart size={11} fill="currentColor" aria-label="love" /> by <strong>HYDRO team</strong>
            </button>
          </div>
        </aside>

        <main className="workspace">
          <header className="topbar">
            <div className="crumbs">
              <span className="crumb-root">{t("ریدنس", "Reedance")}</span>
              <span className="crumb-sep">/</span>
              {view.name === "project" ? (
                <>
                  <button className="crumb-back" onClick={backToLibrary}>
                    {scopeTitle(lastScope, lang)}
                  </button>
                  <span className="crumb-sep">/</span>
                  <span className="crumb-current">
                    {openProject ? `${openProject.title || openProject.songId}` : t("ویرایش پروژه", "Project editor")}
                  </span>
                  {openProject ? (
                    <Badge tone="muted">
                      {t(groupOf(openProject.kind).itemFa, groupOf(openProject.kind).itemEn)} · {openProject.targetLanguage.toUpperCase()}
                    </Badge>
                  ) : null}
                </>
              ) : view.name === "library" ? (
                <span className="crumb-current">{scopeTitle(view, lang)}</span>
              ) : view.name === "reeview" && !IS_OPERATOR ? (
                <>
                  {view.projectId ? (
                    <button className="crumb-back" onClick={() => setView({ name: "reeview" })}>
                      ReeView
                    </button>
                  ) : (
                    <span className="crumb-current">ReeView · {t("فیلم و انیمیشن", "films & animation")}</span>
                  )}
                  {view.projectId ? (
                    <>
                      <span className="crumb-sep">/</span>
                      <span className="crumb-current mono">{view.projectId}</span>
                    </>
                  ) : null}
                </>
              ) : (
                <>
                  <span className="crumb-current">{view.name === "stats" ? t("آمار و گزارش", "Statistics") : t("تنظیمات", "Settings")}</span>
                </>
              )}
            </div>
            <div className="topbar-actions">
              {isMock ? (
                <span className="env-pill">
                  <i aria-hidden="true" />
                  {t("پیش‌نمایش مرورگر", "browser preview")}
                </span>
              ) : null}
              <button
                className="icon-button theme-toggle"
                onClick={() => void toggleTheme()}
                title={`${t("حالت رنگ", "Colour mode")}: ${theme === "light" ? t("روشن", "light") : theme === "system" ? t("سیستم", "system") : t("تیره", "dark")}`}
                aria-label={t("تغییر تیره/روشن", "Toggle light/dark")}
              >
                {theme === "light" ? <Sun size={18} aria-hidden="true" /> : theme === "system" ? <Monitor size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              </button>
              <div className="lang-switch" role="group" aria-label="language">
                <button className={lang === "fa" ? "active" : ""} onClick={() => void changeLang("fa")}>
                  فا
                </button>
                <button className={lang === "en" ? "active" : ""} onClick={() => void changeLang("en")}>
                  EN
                </button>
              </div>
            </div>
          </header>

          <div className="content">
            {fatal ? (
              <Callout tone="bad" title={t("خطای راه‌اندازی", "Startup error")}>
                {fatal}
              </Callout>
            ) : null}
            {!booted ? (
              <Spinner label={t("در حال آماده‌سازی استودیو…", "Preparing the studio…")} />
            ) : view.name === "library" ? (
              <LibraryPage
                library={library}
                info={info}
                busy={busy}
                scope={{ kind: view.kind, language: view.language }}
                onScope={openScope}
                onRefresh={refreshLibrary}
                onRescan={rescan}
                onImport={runImport}
                onNewProject={(language) => {
                  setNewProjectLanguage(language);
                  setNewProjectOpen(true);
                }}
                onOpenProject={(projectId) => setView({ name: "project", projectId })}
                onStats={() => setView({ name: "stats" })}
                onOpenWork={(file) => void openWork(file)}
              />
            ) : view.name === "project" ? (
              <ProjectPage
                key={view.projectId}
                projectId={view.projectId}
                onBack={backToLibrary}
                onRefreshLibrary={refreshLibrary}
                onOpenStats={() => setView({ name: "stats" })}
                onOpenSettings={() => setView({ name: "settings" })}
              />
            ) : view.name === "reeview" && !IS_OPERATOR ? (
              <ReeviewHome projectId={view.projectId} onOpen={(projectId) => setView({ name: "reeview", projectId })} />
            ) : view.name === "stats" && !IS_OPERATOR ? (
              <StatsPage />
            ) : (
              <SettingsPage
                info={info}
                settings={settings}
                onSettings={setSettings}
                onRefreshLibrary={refreshLibrary}
                onBootInfo={() => void api.app.info().then(setInfo)}
              />
            )}
          </div>
        </main>

        <WorkImportModal
          preview={workPreview}
          onClose={() => setWorkPreview(null)}
          onImported={async (outcome) => {
            setWorkPreview(null);
            await refreshLibrary();
            setView({ name: "project", projectId: outcome.projectId });
            toast.push(workImportedMessage(outcome, t), "ok");
            for (const warning of outcome.warnings.slice(0, 3)) toast.push(warning, "warn");
          }}
        />

        <NewProjectModal
          open={newProjectOpen}
          initialLanguage={newProjectLanguage}
          onClose={() => setNewProjectOpen(false)}
          onCreated={async (projectId) => {
            setNewProjectOpen(false);
            await refreshLibrary();
            setView({ name: "project", projectId });
          }}
        />
      </div>
    </LangContext.Provider>
  );
}

function NewProjectModal({
  open,
  initialLanguage,
  onClose,
  onCreated,
}: {
  open: boolean;
  /** Preset from the language being viewed in the library. */
  initialLanguage?: TargetLanguage;
  onClose: () => void;
  onCreated: (projectId: string) => Promise<void>;
}): React.ReactElement {
  const [songId, setSongId] = useState("");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [language, setLanguage] = useState<TargetLanguage>("en");
  const [level, setLevel] = useState<"A1" | "A2" | "B1" | "B2" | "C1" | "C2">("A1");
  const [locale, setLocale] = useState("en-GB");
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    setLocale(LOCALES[language]);
  }, [language]);

  useEffect(() => {
    if (open && initialLanguage) setLanguage(initialLanguage);
  }, [open, initialLanguage]);

  const submit = async (): Promise<void> => {
    setError(null);
    try {
      const outcome = await api.projects.createEmpty({
        songId: songId.trim(),
        title: title.trim(),
        artist: artist.trim(),
        targetLanguage: language,
        locale,
        level,
      });
      toast.push(`Project "${outcome.title}" created`, "ok");
      setSongId("");
      setTitle("");
      setArtist("");
      await onCreated(outcome.projectId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Modal
      open={open}
      title="New content project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={!songId.trim() || !title.trim()}>
            Create project
          </Button>
        </>
      }
    >
      <p className="muted">
        A blank project lets you author the lesson inside the studio. The song id is permanent; audio is selected from
        this computer afterwards.
      </p>
      <div className="form-grid">
        <Field label="songId (slug)" hint="lowercase letters, digits, dashes — immutable">
          <TextInput value={songId} onChange={setSongId} placeholder="quiet-step" mono />
        </Field>
        <Field label="Title">
          <TextInput value={title} onChange={setTitle} placeholder="Quiet Step" />
        </Field>
        <Field label="Artist / credits">
          <TextInput value={artist} onChange={setArtist} placeholder="Reedance Originals" />
        </Field>
        <Field label="Target language">
          <Select
            value={language}
            onChange={(value) => setLanguage(value)}
            options={SUPPORTED_LANGUAGES.map((item) => ({
              value: item,
              label: `${LANGUAGE_META[item].native} (${item})${LANGUAGE_META[item].experimental ? " · needs Android update" : ""}`,
            }))}
          />
        </Field>
        <Field label="Locale" hint="pronunciation/typography hint">
          <TextInput value={locale} onChange={setLocale} mono />
        </Field>
        <Field label="Level">
          <Select
            value={level}
            onChange={setLevel}
            options={(["A1", "A2", "B1", "B2", "C1", "C2"] as const).map((item) => ({ value: item, label: item }))}
          />
        </Field>
      </div>
      {error ? <Callout tone="bad" title="Could not create the project">{error}</Callout> : null}
    </Modal>
  );
}

export default function App(): React.ReactElement {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
