import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CircleStop, Cookie, Download, ExternalLink, FolderOpen, Link, RefreshCw, Search, ShieldCheck, Undo2 } from "lucide-react";
import type { EmbeddedCoverReport, MediaOutcome } from "@shared/types";
import {
  parseDownloadLink,
  parseDownloadLinks,
  projectSearchQuery,
  type DownloadFailure,
  type DownloadFormat,
  type DownloadProgress,
  type DownloadResult,
  type DownloaderStatus,
  type DownloaderUpdateCheck,
  type EngineTool,
  type SongStage,
  type ToolInfo,
} from "@shared/songDownload";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes } from "../format";
import { Badge, Button, Callout, Field, Progress, Section, Select, TextArea, TextInput, useToast } from "./ui";

/**
 * «دانلود آهنگ از لینک» (1.0.64), in Reedance Studio and Reedance Operator:
 *  - `SongDownloadPage`: the sidebar page — many links (tracks, albums, playlists) to the download folder,
 *    and the downloader settings;
 *  - `ProjectSongDownload`: on a song's overview — one link (or the song's own name) → the project's
 *    audio, with the album cover from the file's metadata (1.0.63).
 */

type T = (fa: string, en: string) => string;

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

const STAGE_TEXT: Record<SongStage, [string, string]> = {
  searching: ["جستجو", "searching"],
  queued: ["در صف", "queued"],
  downloading: ["دانلود", "downloading"],
  converting: ["تبدیل", "converting"],
  embedding: ["نوشتن کاور و اطلاعات", "writing cover & tags"],
  done: ["تمام", "done"],
  error: ["خطا", "error"],
};

function formatSpeed(bytesPerSecond: number): string {
  return bytesPerSecond >= 1024 * 1024 ? `${(bytesPerSecond / 1024 / 1024).toFixed(1)} MB/s` : `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
}

function stageTone(stage: SongStage): "ok" | "bad" | "info" | "muted" {
  return stage === "done" ? "ok" : stage === "error" ? "bad" : stage === "queued" ? "muted" : "info";
}

/** Live progress of the running job (or the engine update). */
function useDownloadProgress(): [DownloadProgress | null, (value: DownloadProgress | null) => void] {
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  useEffect(() => api.downloader.onProgress((next) => setProgress(next)), []);
  return [progress, setProgress];
}

function ProgressView({ progress, t }: { progress: DownloadProgress; t: T }): React.ReactElement {
  if (progress.phase === "engine") {
    return (
      <div className="dl-progress">
        <div className="row between tiny">
          <span>{t(`دریافت ${progress.message ?? "موتور"} تازه از گیت‌هاب…`, `Fetching the new ${progress.message ?? "engine"} from GitHub…`)}</span>
          <span>{progress.percent ?? 0}%</span>
        </div>
        <Progress value={progress.percent ?? 0} max={100} />
      </div>
    );
  }
  const total = progress.total ?? 0;
  const label =
    progress.phase === "starting"
      ? t("آماده‌سازی موتور…", "Starting the engine…")
      : progress.phase === "reading"
        ? t("پیدا کردن آهنگ‌ها…", "Finding the songs…")
        : progress.phase === "finishing"
          ? t("ذخیرهٔ فایل‌ها…", "Saving the files…")
          : total
            ? t(`${progress.completed} از ${total} آهنگ`, `${progress.completed} of ${total} songs`)
            : t("در حال دانلود…", "Downloading…");
  const speed = progress.songs.reduce((sum, song) => sum + (song.stage === "downloading" ? (song.speed ?? 0) : 0), 0);
  const average = progress.songs.length ? progress.songs.reduce((sum, song) => sum + song.percent, 0) / Math.max(total, progress.songs.length) : 0;
  return (
    <div className="dl-progress" aria-live="polite">
      <div className="row between tiny">
        <span dir="auto">
          {label}
          {progress.phase === "reading" && progress.message ? <span className="muted"> — {progress.message}</span> : null}
        </span>
        <span className="mono">
          {speed > 0 ? `${formatSpeed(speed)} · ` : ""}
          {total ? `${Math.round(average)}%` : ""}
        </span>
      </div>
      <Progress value={progress.phase === "finishing" ? 100 : average} max={100} />
      {progress.songs.length ? (
        <ul className="dl-songs">
          {progress.songs.map((song) => (
            <li key={song.name}>
              <span className="dl-song-name" dir="auto">
                {song.name}
              </span>
              {song.stage === "downloading" ? <span className="tiny mono muted">{song.percent}%</span> : null}
              <Badge tone={stageTone(song.stage)}>{t(...STAGE_TEXT[song.stage])}</Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FailureList({ failures, t }: { failures: DownloadFailure[]; t: T }): React.ReactElement | null {
  if (!failures.length) return null;
  return (
    <div className="stack gap-sm">
      {failures.map((failure, index) => (
        <Callout
          key={`${failure.code}-${index}`}
          tone="bad"
          title={failure.subject ? `${t("ناموفق", "Failed")}: ${failure.subject}` : t("دانلود انجام نشد", "Download failed")}
        >
          <p>{t(failure.messageFa, failure.messageEn)}</p>
          {failure.detail ? (
            <details className="dl-detail">
              <summary className="tiny">{t("جزئیات فنی", "Technical details")}</summary>
              <pre dir="ltr">{failure.detail}</pre>
            </details>
          ) : null}
        </Callout>
      ))}
    </div>
  );
}

function ResultFiles({ result, t }: { result: DownloadResult; t: T }): React.ReactElement | null {
  const toast = useToast();
  if (!result.files.length) return null;
  return (
    <ul className="dl-files">
      {result.files.map((file) => (
        <li key={file.path}>
          <span className="dl-song-name" dir="auto" title={file.path}>
            {file.name}
          </span>
          <span className="tiny muted">
            {file.extension.toUpperCase()} · {formatBytes(file.bytes)}
          </span>
          <Button
            size="sm"
            variant="ghost"
            icon={FolderOpen}
            onClick={() => void api.downloader.showFile(file.path).catch((error) => toast.push(errorText(error), "bad"))}
          >
            {t("نمایش در پوشه", "Show in folder")}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function coverLine(cover: EmbeddedCoverReport | undefined, t: T): string {
  if (!cover) return "";
  if (cover.status === "applied")
    return t(
      ` کاور آلبوم هم از فایل برداشته شد (${cover.width ?? "?"}×${cover.height ?? "?"}).`,
      ` The album cover was taken from the file too (${cover.width ?? "?"}×${cover.height ?? "?"}).`,
    );
  if (cover.status === "same") return t(" کاور همان کاور فعلی بود.", " The cover was already the current one.");
  if (cover.status === "kept")
    return t(
      " کاوری که خودتان گذاشته بودید ماند؛ برای کاور فایل، «کاور از فایل آهنگ» را بزنید.",
      " Your own cover stays; use “Cover from the song file” for the file's cover.",
    );
  if (cover.status === "none") return t(" فایل کاور نداشت.", " The file had no cover.");
  return t(` کاور فایل قابل استفاده نبود: ${cover.reason ?? ""}`, ` The file's cover could not be used: ${cover.reason ?? ""}`);
}

/* ---------------------------------------------------------------- */
/* On a song's overview                                              */
/* ---------------------------------------------------------------- */

export function ProjectSongDownload({
  projectId,
  title,
  artist,
  hasAudio,
  disabled,
  onImported,
}: {
  projectId: string;
  title?: string;
  artist?: string;
  hasAudio: boolean;
  disabled?: boolean;
  onImported: (outcome: MediaOutcome) => Promise<void>;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [link, setLink] = useState("");
  const [running, setRunning] = useState(false);
  const [failures, setFailures] = useState<DownloadFailure[]>([]);
  const [progress, setProgress] = useDownloadProgress();
  const search = projectSearchQuery(title, artist);

  const linkProblem = useMemo(() => {
    if (!link.trim()) return null;
    try {
      const parsed = parseDownloadLink(link);
      if (!parsed.single && parsed.kind !== "spotify-short")
        return t(
          "پروژه یک آهنگ می‌گیرد؛ لینک خود آهنگ را بدهید، نه آلبوم یا پلی‌لیست.",
          "A project takes one song: give the track's link, not an album or playlist.",
        );
      return null;
    } catch (error) {
      return errorText(error);
    }
  }, [link, t]);

  const start = useCallback(
    async (query: string) => {
      setRunning(true);
      setFailures([]);
      setProgress(null);
      try {
        const { result, file, outcome } = await api.downloader.toProject(projectId, query);
        setFailures(result.failures);
        if (result.cancelled) toast.push(t("دانلود متوقف شد.", "Download stopped."), "warn");
        else if (file && outcome) {
          setLink("");
          await onImported(outcome);
          toast.push(
            t(`«${file.name}» دانلود شد و صوت پروژه شد.`, `“${file.name}” was downloaded and is now the project's audio.`) + coverLine(outcome.cover, t),
            "ok",
          );
          for (const warning of outcome.warnings) toast.push(warning.message, "warn");
        }
      } catch (error) {
        toast.push(errorText(error), "bad");
      } finally {
        setRunning(false);
        setProgress(null);
      }
    },
    [onImported, projectId, setProgress, t, toast],
  );

  return (
    <div className="dl-project">
      <div className="dl-project-head">
        <Download size={16} aria-hidden="true" />
        <strong>{t("دانلود آهنگ از لینک", "Download the song from a link")}</strong>
        <span className="tiny muted">
          {t("اسپاتیفای، یوتیوب موزیک یا یوتیوب — با کاور و مشخصات", "Spotify, YouTube Music or YouTube — with cover and tags")}
        </span>
      </div>
      <div className="dl-project-row">
        <TextInput
          value={link}
          onChange={setLink}
          dir="ltr"
          placeholder="https://open.spotify.com/track/…"
          disabled={running || disabled}
          onKeyDown={(event) => {
            if (event.key === "Enter" && link.trim() && !linkProblem && !running) void start(link);
          }}
        />
        {running ? (
          <Button variant="danger" size="sm" icon={CircleStop} onClick={() => void api.downloader.cancel()}>
            {t("توقف", "Stop")}
          </Button>
        ) : (
          <Button variant="primary" size="sm" icon={Link} disabled={!link.trim() || !!linkProblem || disabled} onClick={() => void start(link)}>
            {hasAudio ? t("دانلود و جایگزینی", "Download & replace") : t("دانلود و افزودن", "Download & add")}
          </Button>
        )}
      </div>
      {linkProblem ? <p className="tiny dl-bad">{linkProblem}</p> : null}
      {!running && search && !link.trim() ? (
        <div className="row gap-sm wrap">
          <Button
            size="sm"
            variant="ghost"
            icon={Search}
            disabled={disabled}
            onClick={() => void start(search)}
            title={t("جستجو در اسپاتیفای با نام و خوانندهٔ همین پروژه", "Search Spotify with this project's title and artist")}
          >
            {t(`یا جستجو با نام: «${search}»`, `or search by name: “${search}”`)}
          </Button>
        </div>
      ) : null}
      {running && progress ? <ProgressView progress={progress} t={t} /> : null}
      <FailureList failures={failures} t={t} />
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* The sidebar page                                                  */
/* ---------------------------------------------------------------- */

export function SongDownloadPage(): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [status, setStatus] = useState<DownloaderStatus | null>(null);
  const [text, setText] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DownloadResult | null>(null);
  const [progress, setProgress] = useDownloadProgress();

  useEffect(() => {
    void api.downloader.status().then(setStatus, (error) => toast.push(errorText(error), "bad"));
  }, [toast]);

  const parsed = useMemo(() => {
    if (!text.trim()) return { links: [], problem: null as string | null };
    try {
      return { links: parseDownloadLinks(text), problem: null };
    } catch (error) {
      return { links: [], problem: errorText(error) };
    }
  }, [text]);

  const start = async (): Promise<void> => {
    setRunning(true);
    setResult(null);
    setProgress(null);
    try {
      const outcome = await api.downloader.run(text);
      setResult(outcome);
      if (outcome.cancelled)
        toast.push(
          t(`دانلود متوقف شد؛ ${outcome.files.length} فایل کامل ذخیره شد.`, `Download stopped; ${outcome.files.length} finished files were saved.`),
          "warn",
        );
      else if (outcome.files.length && !outcome.failures.length) {
        toast.push(t(`${outcome.files.length} آهنگ دانلود شد.`, `${outcome.files.length} songs downloaded.`), "ok");
        setText("");
      } else if (outcome.files.length)
        toast.push(
          t(
            `${outcome.files.length} آهنگ دانلود شد، ${outcome.failures.length} مورد ناموفق.`,
            `${outcome.files.length} downloaded, ${outcome.failures.length} failed.`,
          ),
          "warn",
        );
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setRunning(false);
      setProgress(null);
      void api.downloader.status().then(setStatus);
    }
  };

  const kinds = parsed.links.reduce(
    (count, link) => {
      if (link.single) count.songs += 1;
      else count.lists += 1;
      return count;
    },
    { songs: 0, lists: 0 },
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t("دانلود آهنگ", "Song download")}</h1>
          <p className="muted">
            {t(
              "با یک لینک و یک کلیک: آهنگ با کیفیت اصلی، کاور آلبوم و مشخصات کامل. موتورها: yt-dlp و spotDL (متن‌باز) همراه با ffmpeg و Deno، داخل همین نرم‌افزار.",
              "One link, one click: the song in its original quality with the album cover and full tags. Engines: yt-dlp and spotDL (open source) with ffmpeg and Deno, inside this app.",
            )}
          </p>
        </div>
      </div>
      <Section
        icon={Download}
        title={t("دانلود آهنگ از لینک", "Download songs from links")}
        description={t(
          "لینک آهنگ، آلبوم یا پلی‌لیست اسپاتیفای، یوتیوب موزیک یا یوتیوب را بچسبانید (هر خط یک لینک)، یا «خواننده - نام آهنگ» را بنویسید. فایل با کاور آلبوم و مشخصات کامل ذخیره می‌شود؛ با کشیدن روی پروژه، کاورش هم خودکار می‌نشیند.",
          "Paste Spotify, YouTube Music or YouTube links to songs, albums or playlists (one per line), or type “artist - title”. Each file is saved with its album cover and full tags; drop it on a project and the cover follows.",
        )}
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={FolderOpen}
            onClick={() => void api.downloader.openFolder().catch((error) => toast.push(errorText(error), "bad"))}
          >
            {t("باز کردن پوشه", "Open folder")}
          </Button>
        }
      >
        {status && !status.ready ? (
          <Callout tone="bad" title={t("موتور دانلود کامل نیست", "The download engine is incomplete")}>
            {status.problems.map((problem) => (
              <p key={problem.en}>{t(problem.fa, problem.en)}</p>
            ))}
          </Callout>
        ) : null}
        <TextArea
          value={text}
          onChange={setText}
          rows={5}
          dir="ltr"
          mono
          placeholder={"https://open.spotify.com/track/…\nhttps://open.spotify.com/playlist/…\nhttps://music.youtube.com/watch?v=…\nAdele - Hello"}
        />
        {parsed.problem ? <p className="tiny dl-bad">{parsed.problem}</p> : null}
        {parsed.links.length ? (
          <p className="tiny muted">
            {t(`${kinds.songs} آهنگ`, `${kinds.songs} songs`)}
            {kinds.lists ? t(` و ${kinds.lists} آلبوم/پلی‌لیست`, ` and ${kinds.lists} albums/playlists`) : ""}
          </p>
        ) : null}
        <div className="row between wrap gap-sm dl-actions">
          <span className="tiny muted" dir="auto" title={status?.folder}>
            {t("ذخیره در", "Saved to")}: <span className="mono">{status?.folder ?? "…"}</span> ·{" "}
            {status?.options.format === "mp3" ? "MP3 320k" : t("M4A اصلی", "original M4A")}
          </span>
          {running ? (
            <Button variant="danger" icon={CircleStop} onClick={() => void api.downloader.cancel()}>
              {t("توقف", "Stop")}
            </Button>
          ) : (
            <Button variant="primary" icon={Download} disabled={!parsed.links.length || !status?.ready} onClick={() => void start()}>
              {t("دانلود", "Download")}
            </Button>
          )}
        </div>
        {running && progress ? <ProgressView progress={progress} t={t} /> : null}
        {result ? (
          <div className="stack gap-sm">
            <ResultFiles result={result} t={t} />
            <FailureList failures={result.failures} t={t} />
          </div>
        ) : null}
      </Section>
      {status ? <DownloaderSettings status={status} onStatus={setStatus} busy={running} /> : null}
    </div>
  );
}

function DownloaderSettings({
  status,
  onStatus,
  busy,
}: {
  status: DownloaderStatus;
  onStatus: (status: DownloaderStatus) => void;
  busy: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [proxy, setProxy] = useState(status.options.proxy);
  const [clientId, setClientId] = useState(status.options.spotifyClientId);
  const [secret, setSecret] = useState("");
  const [update, setUpdate] = useState<DownloaderUpdateCheck | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [progress, setProgress] = useDownloadProgress();

  const act = async (name: string, work: () => Promise<DownloaderStatus | null | void>, done?: string): Promise<void> => {
    setWorking(name);
    try {
      const next = await work();
      if (next) onStatus(next);
      if (done) toast.push(done, "ok");
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setWorking(null);
      setProgress(null);
    }
  };

  const engine = status.engine;
  const sourceText = (source: ToolInfo["source"]): string =>
    source === "updated"
      ? t("به‌روزشده", "updated")
      : source === "bundled"
        ? t("همراه نصب", "bundled")
        : source === "override"
          ? "override"
          : t("نیست", "missing");
  const newer = update?.tools.filter((tool) => tool.newer) ?? [];
  const toolName = (tool: EngineTool): string => (tool === "ytdlp" ? "yt-dlp" : "spotDL");

  return (
    <Section
      icon={ShieldCheck}
      title={t("تنظیمات دانلود", "Download settings")}
      description={t("برای همهٔ دانلودها، در همین صفحه و در پروژه‌ها.", "For every download, here and in projects.")}
    >
      <div className="dl-settings">
        <Field label={t("پوشهٔ ذخیره", "Download folder")} hint={status.folder}>
          <div className="row gap-sm wrap">
            <Button size="sm" icon={FolderOpen} disabled={busy || working !== null} onClick={() => void act("folder", () => api.downloader.chooseFolder())}>
              {t("انتخاب پوشه", "Choose folder")}
            </Button>
            {status.options.folder ? (
              <Button
                size="sm"
                variant="ghost"
                icon={Undo2}
                disabled={busy || working !== null}
                onClick={() => void act("folder", () => api.downloader.setOptions({ folder: "" }))}
              >
                {t("پوشهٔ پیش‌فرض", "Default folder")}
              </Button>
            ) : null}
          </div>
        </Field>
        <Field
          label={t("قالب فایل", "File format")}
          hint={t(
            "M4A اصلی: همان صدای یوتیوب موزیک بدون تبدیل (بهترین کیفیت، حجم کمتر). MP3: برای پخش‌کننده‌هایی که فقط MP3 می‌خوانند.",
            "Original M4A: YouTube Music's audio, not re-encoded (best quality, smaller). MP3: for players that only read MP3.",
          )}
        >
          <Select<DownloadFormat>
            value={status.options.format}
            disabled={busy || working !== null}
            onChange={(format) => void act("format", () => api.downloader.setOptions({ format }))}
            options={[
              { value: "m4a", label: t("M4A اصلی (پیشنهادی)", "Original M4A (recommended)") },
              { value: "mp3", label: "MP3 320 kb/s" },
            ]}
          />
        </Field>
        <Field
          label={t("پروکسی (اختیاری)", "Proxy (optional)")}
          hint={t(
            "اگر فیلترشکن را به‌صورت پروکسی دارید، مثل http://127.0.0.1:10809 یا socks5://127.0.0.1:10808. با فیلترشکنِ سراسری خالی بگذارید.",
            "If your VPN runs as a proxy, e.g. http://127.0.0.1:10809 or socks5://127.0.0.1:10808. Leave empty with a system-wide VPN.",
          )}
        >
          <div className="row gap-sm">
            <TextInput value={proxy} onChange={setProxy} dir="ltr" mono placeholder="http://127.0.0.1:10809" disabled={busy} />
            <Button
              size="sm"
              disabled={busy || working !== null || proxy.trim() === status.options.proxy}
              onClick={() => void act("proxy", () => api.downloader.setOptions({ proxy }), t("پروکسی ذخیره شد.", "Proxy saved."))}
            >
              {t("ذخیره", "Save")}
            </Button>
          </div>
        </Field>
        <Field
          label={t("کوکی یوتیوب (اختیاری)", "YouTube cookies (optional)")}
          hint={t(
            "فقط اگر یوتیوب «ربات» تشخیص داد یا ویدیو محدودیت سنی داشت: با افزونهٔ «Get cookies.txt» از مرورگرِ واردشده به یوتیوب، فایل cookies.txt بگیرید.",
            "Only if YouTube says “bot” or a video is age-restricted: export cookies.txt with a “Get cookies.txt” extension from a browser signed in to YouTube.",
          )}
        >
          <div className="row gap-sm wrap">
            <Button size="sm" icon={Cookie} disabled={busy || working !== null} onClick={() => void act("cookies", () => api.downloader.chooseCookieFile())}>
              {status.options.cookieFile ? t("تعویض فایل", "Replace file") : t("انتخاب cookies.txt", "Choose cookies.txt")}
            </Button>
            {status.options.cookieFile ? (
              <>
                <span className="tiny mono" dir="ltr" title={status.options.cookieFile}>
                  {status.options.cookieFile.split(/[\\/]/).pop()}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || working !== null}
                  onClick={() => void act("cookies", () => api.downloader.setOptions({ cookieFile: "" }))}
                >
                  {t("حذف", "Remove")}
                </Button>
              </>
            ) : null}
          </div>
        </Field>
        <Field
          label={t("برنامهٔ اسپاتیفای خودتان (اختیاری)", "Your own Spotify app (optional)")}
          hint={t(
            "فقط اگر اسپاتیفای مدام «محدودیت درخواست» داد: در developer.spotify.com یک برنامه بسازید و Client ID و Client Secret را اینجا بدهید. رمز رمزنگاری‌شده ذخیره می‌شود.",
            "Only if Spotify keeps rate-limiting: create an app at developer.spotify.com and give its Client ID and Client Secret. The secret is stored encrypted.",
          )}
        >
          <div className="stack gap-sm">
            <TextInput value={clientId} onChange={setClientId} dir="ltr" mono placeholder="Client ID" disabled={busy} />
            <TextInput
              value={secret}
              onChange={setSecret}
              dir="ltr"
              mono
              type="password"
              placeholder={status.spotifySecretSet ? t("رمز ذخیره شده است (برای تعویض بنویسید)", "secret saved (type to replace)") : "Client Secret"}
              disabled={busy}
            />
            <div className="row gap-sm wrap">
              <Button
                size="sm"
                disabled={busy || working !== null || (clientId.trim() === status.options.spotifyClientId && !secret.trim())}
                onClick={() =>
                  void act(
                    "spotify",
                    async () => {
                      const next = await api.downloader.setOptions({ spotifyClientId: clientId });
                      if (secret.trim()) {
                        const saved = await api.downloader.setSpotifySecret(secret);
                        setSecret("");
                        return saved;
                      }
                      return next;
                    },
                    t("برنامهٔ اسپاتیفای ذخیره شد.", "Spotify app saved."),
                  )
                }
              >
                {t("ذخیره", "Save")}
              </Button>
              {status.options.spotifyClientId || status.spotifySecretSet ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || working !== null}
                  onClick={() =>
                    void act("spotify", async () => {
                      setClientId("");
                      await api.downloader.setOptions({ spotifyClientId: "" });
                      return api.downloader.setSpotifySecret(null);
                    })
                  }
                >
                  {t("برگشت به حالت پیش‌فرض", "Back to the default")}
                </Button>
              ) : null}
            </div>
          </div>
        </Field>
        <Field
          label={t("موتورهای دانلود", "Download engines")}
          hint={t(
            "yt-dlp آهنگ را دانلود می‌کند و spotDL آهنگِ لینک اسپاتیفای یا جستجو را پیدا می‌کند (هر دو متن‌باز). یوتیوب مرتب روشش را عوض می‌کند و yt-dlp ظرف چند روز خودش را با آن هماهنگ می‌کند؛ برنامه روزی یک‌بار نسخهٔ تازهٔ yt-dlp را خودکار می‌گیرد. هر فایل با هش SHA-256 گیت‌هاب بررسی می‌شود.",
            "yt-dlp downloads the songs; spotDL finds the song of a Spotify link or a search (both open source). YouTube changes often and yt-dlp follows within days; the app fetches the newest yt-dlp once a day by itself. Every file is checked against GitHub's SHA-256.",
          )}
        >
          <div className="stack gap-sm">
            <span className="tiny">
              yt-dlp <span className="mono">{engine.ytdlp.version ?? "?"}</span> ({sourceText(engine.ytdlp.source)}) · spotDL{" "}
              <span className="mono">{engine.spotdl.version ?? "?"}</span> ({sourceText(engine.spotdl.source)}) · Deno{" "}
              <span className="mono">{engine.denoVersion ?? "?"}</span> · ffmpeg {status.ffmpeg ? "✓" : "✗"}
            </span>
            <div className="row gap-sm wrap">
              <Button
                size="sm"
                icon={RefreshCw}
                disabled={busy || working !== null}
                onClick={() => void act("check", async () => setUpdate(await api.downloader.checkUpdate()))}
              >
                {t("بررسی نسخهٔ تازه", "Check for new versions")}
              </Button>
              {newer.length ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || working !== null}
                  onClick={() => void act("update", () => api.downloader.update(), t("موتورها به‌روز شدند.", "Engines updated."))}
                >
                  {t("نصب", "Install")} {newer.map((tool) => `${toolName(tool.tool)} ${tool.latest}`).join(" + ")} (
                  {formatBytes(newer.reduce((sum, tool) => sum + tool.bytes, 0))})
                </Button>
              ) : null}
              {engine.spotdl.source === "updated" || engine.ytdlp.source === "updated" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Undo2}
                  disabled={busy || working !== null}
                  onClick={() => void act("reset", () => api.downloader.resetEngine())}
                >
                  {t("برگشت به موتورهای همراه نصب", "Back to the bundled engines")}
                </Button>
              ) : null}
            </div>
            {update && !update.newer ? <span className="tiny muted">{t("نسخه‌های فعلی تازه‌ترین‌اند.", "These are the newest versions.")}</span> : null}
            {newer.map((tool) => (
              <a key={tool.tool} className="tiny" href={tool.notesUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={12} aria-hidden="true" />{" "}
                {t(`تغییرات ${toolName(tool.tool)} ${tool.latest}`, `What's new in ${toolName(tool.tool)} ${tool.latest}`)}
              </a>
            ))}
            {working === "update" && progress ? <ProgressView progress={progress} t={t} /> : null}
          </div>
        </Field>
      </div>
    </Section>
  );
}
