import React, { useCallback, useEffect, useRef, useState } from "react";
import type { AutoSyncModelId, AutoSyncProgressEvent, AutoSyncReason, AutoSyncRunResult, AutoSyncStatus } from "@shared/types";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatMs } from "../format";
import { decodeForWhisper, decodeStereoForIsolation, WHISPER_SAMPLE_RATE } from "../autoSyncAudio";
import { isolateVocals, toInt16, wavFromPcm } from "@shared/vocalIsolation";
import { Badge, Button, Callout, Modal, Progress } from "./ui";
import { SparkleIcon } from "./AiSyncButton";

export function reasonLabel(reason: AutoSyncReason, t: (fa: string, en: string) => string): string {
  switch (reason) {
    case "unmatched":
      return t("در صدا پیدا نشد — زمان حدسی", "not found in the audio — guessed");
    case "low-match":
      return t("بخش زیادی از متن شنیده نشد", "much of the text was not heard");
    case "edge-guessed":
      return t("ابتدا یا انتهای سطر حدسی است", "start or end word guessed");
    case "no-pause":
      return t("مکث روشن قبل از سطر نبود", "no clear pause before the line");
    case "odd-duration":
      return t("مدت سطر غیرعادی است", "unusual line length");
    case "off-voice":
      return t("برش با کلمه‌های شنیده‌شده جور نیست", "cut does not contain the heard words");
    case "low-probability":
      return t("تشخیص گفتار مطمئن نبود", "recognition was unsure");
    default:
      return reason;
  }
}

function gb(bytes: number): string {
  // Left-to-right isolate: "3.10 GB" keeps its order inside Persian text.
  return `\u2066${(bytes / 1e9).toFixed(2)} GB\u2069`;
}

function speedText(bytesPerSecond: number | undefined): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return "";
  return `${(bytesPerSecond / 1e6).toFixed(1)} MB/s`;
}

function eta(event: AutoSyncProgressEvent | null): string {
  if (!event?.bytesPerSecond || !event.totalBytes || event.receivedBytes === undefined) return "";
  const seconds = (event.totalBytes - event.receivedBytes) / event.bytesPerSecond;
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${Math.round(seconds % 60)}s` : `${Math.round(seconds)}s`;
}

type Stage = "idle" | "downloading" | "decoding" | "isolating" | "running" | "done";

const ISOLATE_KEY = "reedance.autosync.isolate";

function readIsolate(): boolean {
  try {
    return window.localStorage.getItem(ISOLATE_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Automatic sync dialog (story narration or ReeTalk turns, see `mode`):
 * engine/model status, one-time model download
 * (resumable, verified), recognition + alignment with live progress, and a
 * summary of the proposal with the lines worth checking by ear. "Apply"
 * hands the proposal to the timeline as one undoable edit.
 */
export function AutoSyncDialog({
  open,
  projectId,
  lineCount,
  timedCount,
  lineNumber,
  lineText,
  onClose,
  onApply,
  mode = "story",
}: {
  open: boolean;
  projectId: string;
  /**
   * `story`: the story narration of a song project. `dialogue`: the recording
   * of a ReeTalk project. `lyrics`: the sung lyric lines of a song (1.0.36).
   */
  mode?: "story" | "dialogue" | "lyrics";
  lineCount: number;
  timedCount: number;
  lineNumber: (lineId: string) => number;
  lineText: (lineId: string) => string;
  onClose: () => void;
  onApply: (result: AutoSyncRunResult) => void;
}): React.ReactElement | null {
  const { t, lang } = useLang();
  const dialogue = mode === "dialogue";
  const lyrics = mode === "lyrics";
  const unitFa = dialogue ? "نوبت" : "سطر";
  /** Songs: isolate the vocal before whisper (remembered). */
  const [isolate, setIsolate] = useState<boolean>(readIsolate);
  const [isolatePercent, setIsolatePercent] = useState(0);
  const [vocalUrl, setVocalUrl] = useState<string | null>(null);
  const [centreShare, setCentreShare] = useState<number | null>(null);
  const [monoSource, setMonoSource] = useState(false);
  const cancelledRef = useRef(false);
  const vocalUrlRef = useRef<string | null>(null);
  const replaceVocalUrl = useCallback((next: string | null) => {
    if (vocalUrlRef.current) URL.revokeObjectURL(vocalUrlRef.current);
    vocalUrlRef.current = next;
    setVocalUrl(next);
  }, []);
  useEffect(() => () => replaceVocalUrl(null), [replaceVocalUrl]);
  const [status, setStatus] = useState<AutoSyncStatus | null>(null);
  const [modelId, setModelId] = useState<AutoSyncModelId>("large-v3");
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState<AutoSyncProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AutoSyncRunResult | null>(null);
  const startedRef = useRef(0);
  const [, setTick] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const next = await api.autoSync.status();
      setStatus(next);
      return next;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setError(null);
    setResult(null);
    setStage("idle");
    setProgress(null);
    replaceVocalUrl(null);
    setCentreShare(null);
    setMonoSource(false);
    void refresh().then((next) => {
      const remembered = window.localStorage.getItem("reedance.autosync.model") as AutoSyncModelId | null;
      if (remembered && next?.models.some((model) => model.id === remembered)) setModelId(remembered);
      else {
        const downloaded = next?.models.find((model) => model.downloaded);
        if (downloaded) setModelId(downloaded.id);
      }
    });
    const off = api.autoSync.onProgress((event) => setProgress(event));
    return off;
  }, [open, refresh, replaceVocalUrl]);

  // Elapsed-time ticker while working.
  useEffect(() => {
    if (stage !== "running" && stage !== "decoding" && stage !== "isolating") return undefined;
    const timer = window.setInterval(() => setTick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const model = status?.models.find((candidate) => candidate.id === modelId) ?? null;
  const busy = stage === "downloading" || stage === "decoding" || stage === "isolating" || stage === "running";

  const chooseModel = (id: AutoSyncModelId): void => {
    setModelId(id);
    window.localStorage.setItem("reedance.autosync.model", id);
  };

  const download = async (): Promise<void> => {
    setError(null);
    setStage("downloading");
    setProgress({ phase: "download", percent: 0, receivedBytes: model?.partialBytes ?? 0, totalBytes: model?.bytes });
    try {
      setStatus(await api.autoSync.downloadModel(modelId));
      setStage("idle");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(/cancelled/.test(message) ? t("دانلود متوقف شد؛ دفعهٔ بعد از همان‌جا ادامه می‌دهد.", "Download paused; next time it resumes where it stopped.") : message);
      setStage("idle");
      void refresh();
    }
  };

  const chooseIsolate = (value: boolean): void => {
    setIsolate(value);
    try {
      window.localStorage.setItem(ISOLATE_KEY, value ? "1" : "0");
    } catch {
      /* not persisted */
    }
  };

  const run = async (fresh: boolean): Promise<void> => {
    setError(null);
    setResult(null);
    setStage("decoding");
    cancelledRef.current = false;
    startedRef.current = Date.now();
    setProgress({ phase: "prepare", percent: 0 });
    const useVocals = lyrics && isolate;
    try {
      const bytes = await api.media.bytes(projectId, dialogue || lyrics ? "audio" : "story-audio");
      if (!bytes)
        throw new Error(
          dialogue
            ? t("صوت مکالمه پیدا نشد.", "The dialogue audio was not found.")
            : lyrics
              ? t("صوت آهنگ پیدا نشد.", "The song audio was not found.")
              : t("صوت داستان پیدا نشد.", "The story audio was not found."),
        );
      let pcm: Int16Array;
      if (useVocals) {
        const stereo = await decodeStereoForIsolation(bytes);
        setMonoSource(!stereo.stereo);
        setStage("isolating");
        setIsolatePercent(0);
        const isolated = await isolateVocals(stereo.left, stereo.right, WHISPER_SAMPLE_RATE, {
          onProgress: setIsolatePercent,
          yieldEvery: async () => {
            await new Promise((resolve) => window.setTimeout(resolve, 0));
            if (cancelledRef.current) throw new Error("cancelled");
          },
        });
        pcm = toInt16(isolated.vocals);
        setCentreShare(isolated.centreShare);
        const wav = wavFromPcm(pcm, WHISPER_SAMPLE_RATE);
        replaceVocalUrl(URL.createObjectURL(new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" })));
      } else {
        pcm = (await decodeForWhisper(bytes)).pcm;
      }
      if (cancelledRef.current) throw new Error("cancelled");
      setStage("running");
      const next = await api.autoSync.run(projectId, {
        pcm: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
        sampleRate: WHISPER_SAMPLE_RATE,
        modelId,
        fresh,
        ...(lyrics ? { target: "lyrics" as const, vocals: useVocals } : {}),
      });
      setResult(next);
      setStage("done");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(/cancelled/.test(message) ? t("متوقف شد.", "Stopped.") : message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
      setStage("idle");
    } finally {
      void refresh();
    }
  };

  const cancel = (): void => {
    cancelledRef.current = true;
    void api.autoSync.cancel();
  };

  const removeModel = async (): Promise<void> => {
    if (!model || !window.confirm(t(`مدل ${model.id} (${gb(model.bytes)}) از دیسک پاک شود؟`, `Delete model ${model.id} (${gb(model.bytes)}) from disk?`))) return;
    try {
      setStatus(await api.autoSync.deleteModel(model.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const close = (): void => {
    if (busy) cancel();
    onClose();
  };

  const elapsed = startedRef.current ? Math.round((Date.now() - startedRef.current) / 1000) : 0;
  const flagged = result?.lines.filter((line) => line.flagged) ?? [];

  const footer = (
    <div className="row gap-sm wrap autosync-foot">
      {stage === "done" && result ? (
        <>
          <Button variant="primary" onClick={() => onApply(result)}>
            {dialogue
              ? t(`اعمال روی تایم‌لاین (${result.lines.length} نوبت)`, `Apply to the timeline (${result.lines.length} turns)`)
              : t(`اعمال روی تایم‌لاین (${result.lines.length} سطر)`, `Apply to the timeline (${result.lines.length} lines)`)}
          </Button>
          <Button variant="ghost" onClick={() => void run(true)} title={t("تشخیص گفتار را از اول اجرا می‌کند (بدون حافظهٔ قبلی).", "Runs the recognition again from scratch (ignores the cache).")}>
            {t("اجرای دوباره", "Run again")}
          </Button>
        </>
      ) : busy ? (
        <Button variant="danger" onClick={cancel}>
          {stage === "downloading" ? t("توقف دانلود", "Pause download") : t("توقف", "Stop")}
        </Button>
      ) : model?.downloaded ? (
        <button type="button" className="ai-sync-btn ai-sync-btn-compact" onClick={() => void run(false)} disabled={!status?.engineAvailable}>
          <span className="ai-sync-glow" aria-hidden="true" />
          <span className="ai-sync-icon">
            <SparkleIcon size={16} />
          </span>
          <span className="ai-sync-label">{t("شروع سینک خودکار", "Start automatic sync")}</span>
        </button>
      ) : (
        <Button variant="primary" onClick={() => void download()} disabled={!status?.engineAvailable || !model}>
          {model && model.partialBytes > 0
            ? t(`ادامهٔ دانلود مدل (${gb(model.partialBytes)} از ${gb(model.bytes)})`, `Resume model download (${gb(model.partialBytes)} of ${gb(model.bytes)})`)
            : t(`دانلود مدل (${model ? gb(model.bytes) : "…"} — فقط یک بار)`, `Download the model (${model ? gb(model.bytes) : "…"} — once)`)}
        </Button>
      )}
      <Button variant="ghost" onClick={close}>
        {stage === "done" ? t("بستن بدون اعمال", "Close without applying") : t("بستن", "Close")}
      </Button>
    </div>
  );

  return (
    <Modal
      open={open}
      title={
        dialogue
          ? t("سینک خودکار مکالمه با هوش مصنوعی (Whisper)", "Automatic dialogue sync with AI (Whisper)")
          : lyrics
            ? t("سینک خودکار لیریک آهنگ با هوش مصنوعی (Whisper) — آزمایشی", "Automatic lyric sync with AI (Whisper) — experimental")
            : t("سینک خودکار داستان با هوش مصنوعی (Whisper)", "Automatic story sync with AI (Whisper)")
      }
      onClose={close}
      footer={footer}
      wide
    >
      <div className="autosync">
        <p className="tiny muted">
          {lyrics
            ? t(
                "استودیو اول لایه‌های آهنگ را جدا می‌کند تا بیشتر صدای خواننده بماند (وسطِ استریو نگه داشته می‌شود، سازهای چپ و راست، درام، باس و سنج کم می‌شوند)، بعد Whisper همان وکال را روی همین کامپیوتر گوش می‌دهد و سطرهای لیریک را با آن جور می‌کند. آواز برای Whisper سخت‌تر از گفتار است: بعد از اعمال، سطرهای زرد را حتماً گوش کنید. هیچ صدایی به اینترنت فرستاده نمی‌شود.",
                "The studio first separates the song's layers to keep mostly the singer (the stereo centre stays; left/right instruments, drums, bass and cymbals are lowered), then Whisper listens to that vocal on this computer and matches the lyric lines with it. Singing is harder for Whisper than speech: listen to the yellow lines after applying. No audio leaves the computer.",
              )
            : dialogue
            ? t(
                "Whisper صدای مکالمه را روی همین کامپیوتر گوش می‌دهد، متن نوبت‌ها را با آن جور می‌کند و شروع و پایان هر نوبت را روی صدای واقعی همان گوینده می‌گذارد (پایان نوبت = جایی که گوینده ساکت می‌شود، نه شروع جواب طرف مقابل). هیچ صدایی به اینترنت فرستاده نمی‌شود؛ فقط مدل یک بار دانلود می‌شود. بعد از اعمال، نوبت‌های زرد را یک بار گوش کنید.",
                "Whisper listens to the dialogue on this computer, matches it with the turns and puts each turn's start and end on its speaker's real voice (a turn ends where its speaker stops, not where the reply starts). No audio leaves the computer; only the model is downloaded once. After applying, listen to the yellow turns once.",
              )
            : t(
                "Whisper صدای راوی را روی همین کامپیوتر گوش می‌دهد، متن سطرهای داستان را با آن جور می‌کند و مرز هر سطر را روی مکث واقعی صدا می‌گذارد. هیچ صدایی به اینترنت فرستاده نمی‌شود؛ فقط مدل یک بار دانلود می‌شود. بعد از اعمال، سطرهای زرد را یک بار گوش کنید.",
                "Whisper listens to the narration on this computer, matches it with the story lines and cuts every line at the real pause in the audio. No audio leaves the computer; only the model is downloaded once. After applying, listen to the yellow lines once.",
              )}
        </p>

        {status && !status.engineAvailable && (
          <Callout tone="bad" title={t("موتور Whisper در این نصب نیست", "The Whisper engine is missing from this installation")}>
            {t("نسخهٔ نصب‌شده را با نصب‌کنندهٔ 1.0.16 یا جدیدتر به‌روز کنید.", "Reinstall with the 1.0.16 (or newer) installer.")}
          </Callout>
        )}

        {lyrics && (
          <div className="autosync-isolate">
            <label className="check-row">
              <input type="checkbox" checked={isolate} disabled={busy} onChange={(event) => chooseIsolate(event.target.checked)} />
              <span>
                <strong>{t("جداسازی وکال پیش از Whisper (پیشنهادی)", "Isolate the vocal before Whisper (recommended)")}</strong>
                <span className="tiny muted">
                  {t(
                    " — چند ثانیه روی همین کامپیوتر؛ مرز سطرها هم روی مکث‌های صدای خواننده گذاشته می‌شود، نه روی موسیقی.",
                    " — a few seconds on this computer; line cuts also follow the singer's pauses instead of the music.",
                  )}
                </span>
              </span>
            </label>
            {vocalUrl && (
              <div className="autosync-vocal">
                <span className="tiny">{t("وکال جداشده (همان چیزی که Whisper می‌شنود):", "Isolated vocal (what Whisper hears):")}</span>
                <audio controls src={vocalUrl} preload="metadata" />
                {monoSource ? (
                  <span className="tiny muted">
                    {t("فایل آهنگ تک‌کاناله است؛ فقط درام، باس و سنج کم شد (جداسازی وسط استریو ممکن نبود).", "The song file is mono: only drums, bass and cymbals were lowered (no stereo centre to extract).")}
                  </span>
                ) : centreShare !== null && centreShare > 0.85 ? (
                  <span className="tiny muted">
                    {t("بیشتر صدای این آهنگ وسط استریو است؛ سازهای وسط کمتر جدا می‌شوند.", "Most of this mix sits in the stereo centre; centred instruments separate less.")}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        )}

        <div className="autosync-models" role="radiogroup" aria-label={t("مدل", "Model")}>
          {(status?.models ?? []).map((candidate) => (
            <label key={candidate.id} className={`autosync-model${candidate.id === modelId ? " is-on" : ""}`}>
              <input type="radio" name="autosync-model" checked={candidate.id === modelId} disabled={busy} onChange={() => chooseModel(candidate.id)} />
              <span className="autosync-model-body">
                <strong>{lang === "fa" ? candidate.labelFa : candidate.labelEn}</strong>
                <span className="tiny muted">
                  {gb(candidate.bytes)} ·{" "}
                  {candidate.downloaded ? (
                    <Badge tone="ok">{t("دانلود شده", "downloaded")}</Badge>
                  ) : candidate.partialBytes > 0 ? (
                    <Badge tone="warn">{t(`نیمه‌کاره ${Math.floor((candidate.partialBytes / candidate.bytes) * 100)}٪`, `partial ${Math.floor((candidate.partialBytes / candidate.bytes) * 100)}%`)}</Badge>
                  ) : (
                    <Badge tone="muted">{t("دانلود نشده", "not downloaded")}</Badge>
                  )}
                  {candidate.recommended ? <> · {t("پیشنهادی", "recommended")}</> : null}
                </span>
              </span>
            </label>
          ))}
        </div>

        {stage === "downloading" && progress?.phase === "download" && (
          <div className="autosync-progress">
            <Progress value={progress.receivedBytes ?? 0} max={progress.totalBytes ?? 1} />
            <span className="tiny" dir="ltr">
              {gb(progress.receivedBytes ?? 0)} / {gb(progress.totalBytes ?? 0)} · {progress.percent}% {speedText(progress.bytesPerSecond)} {eta(progress) ? `· ${eta(progress)}` : ""}
            </span>
          </div>
        )}

        {(stage === "decoding" || stage === "isolating" || stage === "running") && (
          <div className="autosync-progress">
            <Progress value={stage === "decoding" ? 0 : stage === "isolating" ? isolatePercent : progress?.phase === "align" ? 100 : progress?.percent ?? 0} max={100} />
            <span className="tiny">
              {stage === "isolating"
                ? t(`جداسازی وکال از موسیقی ${isolatePercent}٪`, `Isolating the vocal ${isolatePercent}%`)
                : stage === "decoding" || progress?.phase === "prepare"
                ? t("آماده‌سازی صدا…", "Preparing the audio…")
                : progress?.phase === "align"
                  ? t("هم‌ترازی متن با صدا…", "Aligning the text with the audio…")
                  : t(`تشخیص گفتار ${progress?.percent ?? 0}٪`, `Recognising speech ${progress?.percent ?? 0}%`)}{" "}
              · {t("زمان سپری‌شده", "elapsed")} {elapsed}s
            </span>
            <span className="tiny muted">
              {t(
                `مدل بزرگ روی پردازنده کار می‌کند (${status?.threads ?? "?"} رشته)؛ برای صوت ۲ دقیقه‌ای معمولاً چند دقیقه طول می‌کشد. دفعهٔ بعد برای همین صدا فوری است.${lyrics ? " مدل turbo برای آهنگ خیلی سریع‌تر است." : ""}`,
                `The large model runs on the CPU (${status?.threads ?? "?"} threads); 2 minutes of audio usually take a few minutes. Re-running on the same audio is instant.`,
              )}
            </span>
          </div>
        )}

        {error && <Callout tone="bad">{error}</Callout>}

        {stage === "done" && result && (
          <div className="autosync-result">
            <div className="row gap-sm wrap">
              <Badge tone={result.flaggedCount === 0 ? "ok" : "warn"}>
                {t(`${result.lines.length - result.flaggedCount} ${unitFa} مطمئن`, `${result.lines.length - result.flaggedCount} confident`)}
              </Badge>
              {result.flaggedCount > 0 && <Badge tone="warn">{t(`${result.flaggedCount} ${unitFa} برای بازبینی`, `${result.flaggedCount} to review`)}</Badge>}
              <Badge tone="muted">{t(`تطبیق متن ${Math.round(result.matchedRatio * 100)}٪`, `text matched ${Math.round(result.matchedRatio * 100)}%`)}</Badge>
              <Badge tone="muted">
                {result.cached ? t("از حافظهٔ قبلی", "from cache") : t(`${Math.round(result.elapsedMs / 1000)} ثانیه`, `${Math.round(result.elapsedMs / 1000)} s`)} · {result.modelId} · {result.language}
              </Badge>
            </div>
            {result.matchedRatio < 0.5 && (
              <Callout tone="warn" title={t("متن و صدا زیاد با هم نمی‌خوانند", "Text and audio barely match")}>
                {t(
                  dialogue
                    ? "مطمئن شوید صوت مکالمه همین نوبت‌ها را به همین ترتیب می‌خواند و زبان پروژه درست است. نتیجه را با دقت گوش کنید."
                    : lyrics
                      ? "مطمئن شوید لیریک کامل و به ترتیب خوانده‌شدن است (تکرار کُرس‌ها هم جدا نوشته شده باشد) و زبان پروژه درست است. وکال جداشده را گوش کنید؛ اگر موسیقی زیادی مانده، یک بار بدون جداسازی هم امتحان کنید."
                      : "مطمئن شوید صوت داستان همین متن را می‌خواند و زبان پروژه درست است. نتیجه را با دقت گوش کنید.",
                  dialogue
                    ? "Make sure the recording speaks these turns in this order and the project language is right. Check the result carefully."
                    : lyrics
                      ? "Make sure the lyrics are complete and in sung order (repeated choruses written out) and the project language is right. Listen to the isolated vocal; if much music is left, also try once without isolation."
                      : "Make sure the narration reads this exact text and the project language is right. Check the result carefully.",
                )}
              </Callout>
            )}
            {timedCount > 0 && (
              <p className="tiny muted">
                {t(
                  `${timedCount} از ${lineCount} ${unitFa} الان زمان دارد؛ با اعمال، همهٔ زمان‌ها جایگزین می‌شوند (با Ctrl+Z برمی‌گردد).`,
                  `${timedCount} of ${lineCount} ${dialogue ? "turns" : "lines"} already have times; applying replaces all of them (Ctrl+Z undoes it).`,
                )}
              </p>
            )}
            {flagged.length > 0 ? (
              <div className="autosync-flagged">
                <strong className="tiny">{dialogue ? t("نوبت‌هایی که بهتر است گوش کنید:", "Turns worth a listen:") : t("سطرهایی که بهتر است گوش کنید:", "Lines worth a listen:")}</strong>
                <ul>
                  {flagged.map((line) => (
                    <li key={line.lineId}>
                      <b>{lineNumber(line.lineId)}</b> <span dir="ltr">{lineText(line.lineId).slice(0, 80)}</span>{" "}
                      <span className="tiny muted" dir="ltr">
                        {formatMs(line.startMs)}
                      </span>{" "}
                      <span className="tiny autosync-reason">{line.reasons.map((reason) => reasonLabel(reason, t)).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="tiny">
                {dialogue
                  ? t("همهٔ نوبت‌ها با اطمینان پیدا شدند. بعد از اعمال، یک بار مکالمه را پخش کنید.", "Every turn was found confidently. Play the dialogue once after applying.")
                  : lyrics
                    ? t("همهٔ سطرها با اطمینان پیدا شدند. بعد از اعمال، یک بار آهنگ را پخش کنید.", "Every line was found confidently. Play the song once after applying.")
                    : t("همهٔ سطرها با اطمینان پیدا شدند. بعد از اعمال، یک بار داستان را پخش کنید.", "Every line was found confidently. Play the story once after applying.")}
              </p>
            )}
          </div>
        )}

        {model?.downloaded && !busy && stage !== "done" && (
          <div className="tiny muted autosync-maintenance">
            <button type="button" className="link-btn" onClick={() => void removeModel()}>
              {t("پاک‌کردن این مدل از دیسک", "Delete this model from disk")}
            </button>{" "}
            · whisper.cpp {status?.engineBuild}
          </div>
        )}
      </div>
    </Modal>
  );
}
