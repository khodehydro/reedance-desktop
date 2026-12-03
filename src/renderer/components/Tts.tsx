import React, { useEffect, useRef, useState } from "react";
import {
  TTS_MODELS,
  TTS_MP3_KBPS,
  TTS_VOICES,
  estimateSeconds,
  voicesOf,
  type TtsGenerateResult,
  type TtsMode,
  type TtsModelId,
  type TtsPace,
  type TtsPlan,
  type TtsProgressEvent,
  type TtsStatus,
  type TtsTarget,
  type TtsTestResult,
  type TtsVoiceName,
} from "@shared/tts";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes } from "../format";
import { Badge, Button, Callout, Field, Modal, Progress, Section, Spinner, TextInput, useToast } from "./ui";

/* Gemini speech generation UI (Studio 1.0.20). */

const errorText = (error: unknown): string => (error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "") : String(error));

function useTtsStatus(): [TtsStatus | null, (status: TtsStatus) => void] {
  const [status, setStatus] = useState<TtsStatus | null>(null);
  useEffect(() => {
    let active = true;
    void api.tts
      .status()
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return [status, setStatus];
}

function voiceLabel(name: TtsVoiceName, lang: "fa" | "en"): string {
  const voice = TTS_VOICES.find((entry) => entry.name === name);
  if (!voice) return name;
  const gender = voice.gender === "man" ? (lang === "fa" ? "مرد" : "male") : lang === "fa" ? "زن" : "female";
  return `${voice.name} · ${gender} · ${lang === "fa" ? voice.fa : voice.en}`;
}

/** Gemini four-point star. */
export function GeminiIcon({ size = 18 }: { size?: number }): React.ReactElement {
  return (
    <svg className="ai-sparkle" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        className="ai-sparkle-main"
        d="M12 2c.6 5.3 4.7 9.4 10 10-5.3.6-9.4 4.7-10 10-.6-5.3-4.7-9.4-10-10 5.3-.6 9.4-4.7 10-10Z"
        fill="currentColor"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Key form + connection test                                           */
/* ------------------------------------------------------------------ */

export function TtsKeyForm({ status, onStatus, compact }: { status: TtsStatus | null; onStatus: (status: TtsStatus) => void; compact?: boolean }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"save" | "clear" | "test" | null>(null);
  const [test, setTest] = useState<TtsTestResult | null>(null);

  const save = async (): Promise<void> => {
    setBusy("save");
    setTest(null);
    try {
      const next = await api.tts.setKey(key);
      onStatus(next);
      setKey("");
      toast.push(t("کلید ذخیره شد. حالا «تست اتصال» را بزنید.", "Key saved. Now press “Test connection”."), "ok");
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const clear = async (): Promise<void> => {
    setBusy("clear");
    setTest(null);
    try {
      onStatus(await api.tts.clearKey());
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const runTest = async (): Promise<void> => {
    setBusy("test");
    setTest(null);
    try {
      setTest(await api.tts.test());
    } catch (error) {
      setTest({ ok: false, status: 0, model: status?.model ?? TTS_MODELS[0].id, modelAvailable: false, ttsModels: [], latencyMs: 0, message: errorText(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="tts-key">
      <div className="row gap-sm wrap">
        {status?.configured ? (
          <Badge tone="ok">
            {t("کلید ذخیره شده", "Key saved")} <bdi dir="ltr">••••{status.last4}</bdi>
          </Badge>
        ) : (
          <Badge tone="warn">{t("کلیدی ذخیره نشده", "No key saved")}</Badge>
        )}
        {status?.configured ? (
          <Badge tone={status.encrypted ? "info" : "muted"}>
            {status.encrypted ? t("رمزگذاری‌شده با ویندوز", "Encrypted by Windows") : t("بدون رمزگذاری سیستم", "Not OS-encrypted")}
          </Badge>
        ) : null}
      </div>
      <div className="row gap-sm tts-key-row">
        <TextInput
          type="password"
          value={key}
          onChange={setKey}
          dir="ltr"
          mono
          placeholder={status?.configured ? t("کلید جدید (برای تعویض)", "New key (to replace)") : "AIza…"}
          onKeyDown={(event) => {
            if (event.key === "Enter" && key.trim()) void save();
          }}
        />
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={!key.trim() || busy !== null}>
          {busy === "save" ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("ذخیره کلید", "Save key")}
        </Button>
        <Button size="sm" onClick={() => void runTest()} disabled={!status?.configured || busy !== null}>
          {busy === "test" ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تست اتصال", "Test connection")}
        </Button>
        {status?.configured && !compact ? (
          <Button size="sm" variant="ghost" onClick={() => void clear()} disabled={busy !== null}>
            {t("حذف کلید", "Remove key")}
          </Button>
        ) : null}
      </div>
      {test ? (
        <Callout tone={test.ok ? "ok" : "bad"} title={test.ok ? t("اتصال برقرار است ✓", "Connected ✓") : t("اتصال ناموفق", "Connection failed")}>
          <p className="tiny">{test.message}</p>
          {test.status > 0 ? (
            <p className="tiny muted">
              <bdi dir="ltr">
                HTTP {test.status} · {test.latencyMs} ms{test.ttsModels.length ? ` · ${test.ttsModels.join(", ")}` : ""}
              </bdi>
            </p>
          ) : null}
        </Callout>
      ) : null}
      {!compact ? (
        <p className="tiny muted">
          {t(
            "کلید را از aistudio.google.com/api-keys بسازید. فقط روی همین کامپیوتر و رمزگذاری‌شده نگه داشته می‌شود و فقط به سرور گوگل فرستاده می‌شود. «تست اتصال» سهمیه‌ای مصرف نمی‌کند. در سطح رایگان، گوگل ممکن است از متن‌ها برای بهبود مدل استفاده کند.",
            "Create the key at aistudio.google.com/api-keys. It stays on this computer, encrypted, and is only ever sent to Google. “Test connection” uses no quota. On the free tier Google may use the text to improve its models.",
          )}
        </p>
      ) : null}
    </div>
  );
}

function VoicePreview({ voice, disabled }: { voice: TtsVoiceName; disabled?: boolean }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(
    () => () => {
      audioRef.current?.pause();
    },
    [],
  );
  const play = async (): Promise<void> => {
    if (state === "playing") {
      audioRef.current?.pause();
      setState("idle");
      return;
    }
    setState("loading");
    try {
      const bytes = await api.tts.voiceSample(voice);
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setState("idle");
        URL.revokeObjectURL(url);
      };
      await audio.play();
      setState("playing");
    } catch (error) {
      setState("idle");
      toast.push(errorText(error), "bad");
    }
  };
  return (
    <Button size="sm" variant="ghost" onClick={() => void play()} disabled={disabled || state === "loading"} title={t("شنیدن نمونه (بار اول یک درخواست)", "Listen to a sample (one request the first time)")}>
      {state === "loading" ? <span className="spinner tts-spin" aria-hidden="true" /> : state === "playing" ? "■" : "▶"} {t("نمونه", "Sample")}
    </Button>
  );
}

/** Settings → "Gemini voice (TTS)". */
export function TtsSettingsSection(): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [status, setStatus] = useTtsStatus();

  const setModel = async (model: TtsModelId): Promise<void> => {
    try {
      setStatus(await api.tts.setModel(model));
    } catch (error) {
      toast.push(errorText(error), "bad");
    }
  };

  return (
    <Section
      title={t("ساخت صدا با \u2066Gemini TTS\u2069", "Gemini voice generation (TTS)")}
      description={t(
        "با کلید API خودتان از Google AI Studio، صدای مکالمه‌های ReeTalk و داستان آهنگ‌ها با یک کلیک ساخته و مستقیم به صورت MP3 با کیفیت ۱۲۸ کیلوبیت روی پروژه قرار می‌گیرد.",
        "With your own Google AI Studio API key, ReeTalk dialogues and song stories are voiced with one click and land on the project as 128 kbps MP3.",
      )}
    >
      <Field label={t("کلید API گوگل", "Google API key")} wide>
        <TtsKeyForm status={status} onStatus={setStatus} />
      </Field>
      <Field label={t("مدل", "model")} wide>
        <div className="theme-cards tts-model-cards">
          {TTS_MODELS.map((model) => (
            <button
              key={model.id}
              type="button"
              className={`theme-card${(status?.model ?? TTS_MODELS[0].id) === model.id ? " theme-card-active" : ""}`}
              onClick={() => void setModel(model.id)}
            >
              <span className="theme-card-icon">
                <GeminiIcon size={16} />
              </span>
              <strong dir="ltr">{model.label}</strong>
              <span className="tiny">{lang === "fa" ? model.fa : model.en}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field
        label={t("شش صدای استودیو", "The six studio voices")}
        hint={t(
          "استودیو برای هر گوینده بر اساس جنسیتش خودکار یکی را انتخاب می‌کند (هر پروژه ثابت، دو گوینده هرگز یک صدا). در پنجرهٔ ساخت صدا می‌توانید عوضش کنید.",
          "The studio picks one automatically for each speaker by gender (stable per project, never the same voice for both speakers). You can change it in the generate window.",
        )}
        wide
      >
        <div className="tts-voice-grid">
          {(["man", "woman"] as const).map((gender) => (
            <div key={gender} className="tts-voice-col">
              <span className="tiny muted">{gender === "man" ? t("مرد", "Male") : t("زن", "Female")}</span>
              {voicesOf(gender).map((voice) => (
                <div key={voice} className="tts-voice-row">
                  <span>
                    <strong dir="ltr">{voice}</strong> <span className="tiny muted">{lang === "fa" ? TTS_VOICES.find((entry) => entry.name === voice)?.fa : TTS_VOICES.find((entry) => entry.name === voice)?.en}</span>
                  </span>
                  <VoicePreview voice={voice} disabled={!status?.configured} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </Field>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Generate button + dialog                                             */
/* ------------------------------------------------------------------ */

export function TtsGenerateButton({ onClick, disabled, compact }: { onClick: () => void; disabled?: boolean; compact?: boolean }): React.ReactElement {
  const { t } = useLang();
  return (
    <button type="button" className={`ai-sync-btn tts-btn${compact ? " ai-sync-btn-compact" : ""}`} onClick={onClick} disabled={disabled}>
      <span className="ai-sync-glow" aria-hidden="true" />
      <span className="ai-sync-icon">
        <GeminiIcon />
      </span>
      <span className="ai-sync-text">
        <span className="ai-sync-label">{t("ساخت صدا با Gemini", "Generate voice with Gemini")}</span>
        <span className="ai-sync-sub" dir="ltr">
          Gemini 3.8 TTS · MP3 {TTS_MP3_KBPS} kbps
        </span>
      </span>
    </button>
  );
}

const MODE_KEY = "reedance.tts.mode";
const PACE_KEY = "reedance.tts.pace";

function storedMode(): TtsMode {
  try {
    return window.localStorage.getItem(MODE_KEY) === "per-line" ? "per-line" : "together";
  } catch {
    return "together";
  }
}

function storedPace(): TtsPace {
  try {
    return window.localStorage.getItem(PACE_KEY) === "slow" ? "slow" : "natural";
  } catch {
    return "natural";
  }
}

function phaseText(event: TtsProgressEvent, t: (fa: string, en: string) => string): string {
  switch (event.phase) {
    case "prepare":
      return t("آماده‌سازی…", "Preparing…");
    case "request":
      return t(`ساخت صدا: ${event.done} از ${event.total}`, `Generating: ${event.done} of ${event.total}`);
    case "wait":
      return t(
        `محدودیت تعداد درخواست؛ ${event.waitSeconds ?? "?"} ثانیه صبر و تلاش دوباره…`,
        `Rate limit — waiting ${event.waitSeconds ?? "?"} s, then retrying…`,
      );
    case "encode":
      return t("تبدیل به MP3 ۱۲۸ کیلوبیت…", "Encoding MP3 128 kbps…");
    case "save":
      return t("ذخیره روی پروژه…", "Saving to the project…");
    default:
      return "";
  }
}

export function TtsGenerateDialog({
  open,
  onClose,
  projectId,
  target,
  onDone,
  onSyncNow,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  target: TtsTarget;
  /** Called after the audio was saved (reload the project). */
  onDone: (result: TtsGenerateResult) => Promise<void> | void;
  /** Opens the place where Whisper auto-sync runs. */
  onSyncNow?: () => void;
}): React.ReactElement | null {
  const { t, lang } = useLang();
  const [status, setStatus] = useTtsStatus();
  const [plan, setPlan] = useState<TtsPlan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [voices, setVoices] = useState<Record<string, TtsVoiceName>>({});
  const [mode, setMode] = useState<TtsMode>(storedMode);
  const [pace, setPace] = useState<TtsPace>(storedPace);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<TtsProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TtsGenerateResult | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setPlan(null);
    setPlanError(null);
    setError(null);
    setResult(null);
    setProgress(null);
    void api.tts
      .plan(projectId, target)
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setVoices(value.voices);
      })
      .catch((reason) => {
        if (active) setPlanError(errorText(reason));
      });
    return () => {
      active = false;
    };
  }, [open, projectId, target]);

  useEffect(() => {
    if (!open) return undefined;
    return api.tts.onProgress((event) => setProgress(event));
  }, [open]);

  const sameVoice = target === "dialogue" && new Set(Object.values(voices)).size < Object.keys(voices).length;

  const start = async (): Promise<void> => {
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress({ phase: "prepare", done: 0, total: plan?.requests[mode] ?? 1 });
    try {
      window.localStorage.setItem(MODE_KEY, mode);
      window.localStorage.setItem(PACE_KEY, pace);
    } catch {
      /* ignore */
    }
    try {
      const outcome = await api.tts.generate(projectId, { target, mode, pace, voices });
      setResult(outcome);
      await onDone(outcome);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setRunning(false);
    }
  };

  const close = (): void => {
    if (running) void api.tts.cancel();
    onClose();
  };

  if (!open) return null;
  const estimate = plan ? estimateSeconds(plan.characters, plan.lines, pace) : 0;
  const title = target === "dialogue" ? t("ساخت صدای مکالمه با Gemini", "Generate the dialogue audio with Gemini") : t("ساخت صدای داستان با Gemini", "Generate the story narration with Gemini");

  return (
    <Modal
      open={open}
      title={title}
      onClose={close}
      wide
      footer={
        result ? (
          <div className="row gap-sm">
            {!result.timed && onSyncNow ? (
              <Button
                variant="primary"
                onClick={() => {
                  onClose();
                  onSyncNow();
                }}
              >
                {t("رفتن به سینک خودکار", "Go to auto-sync")}
              </Button>
            ) : null}
            <Button onClick={onClose}>{t("بستن", "Close")}</Button>
          </div>
        ) : (
          <div className="row gap-sm">
            {running ? (
              <Button variant="danger" onClick={() => void api.tts.cancel()}>
                {t("لغو", "Cancel")}
              </Button>
            ) : (
              <Button variant="primary" onClick={() => void start()} disabled={!plan || !status?.configured || sameVoice}>
                {t("ساخت صدا", "Generate")}
              </Button>
            )}
            <Button variant="ghost" onClick={close}>
              {t("بستن", "Close")}
            </Button>
          </div>
        )
      }
    >
      <div className="tts-dialog">
        {!status?.configured ? (
          <Callout tone="warn" title={t("اول کلید API را وارد کنید", "Enter your API key first")}>
            <TtsKeyForm status={status} onStatus={setStatus} compact />
          </Callout>
        ) : null}

        {planError ? <Callout tone="bad">{planError}</Callout> : null}
        {!plan && !planError ? <Spinner /> : null}

        {plan && !result ? (
          <>
            <div className="tts-section">
              <strong>{target === "dialogue" ? t("صدای گوینده‌ها", "Speaker voices") : t("صدای راوی", "Narrator voice")}</strong>
              <div className="tts-speakers">
                {plan.speakers.map((speaker) => {
                  const options = target === "dialogue" ? voicesOf(speaker.gender) : TTS_VOICES.map((voice) => voice.name);
                  return (
                    <label key={speaker.id} className="tts-speaker">
                      <span>
                        <bdi>{target === "dialogue" ? speaker.name : t("راوی داستان", "Story narrator")}</bdi>{" "}
                        {target === "dialogue" ? <Badge tone="muted">{speaker.gender === "man" ? t("مرد", "male") : t("زن", "female")}</Badge> : null}
                      </span>
                      <select
                        className="input"
                        value={voices[speaker.id] ?? ""}
                        disabled={running}
                        onChange={(event) => setVoices({ ...voices, [speaker.id]: event.target.value as TtsVoiceName })}
                      >
                        {options.map((voice) => (
                          <option key={voice} value={voice}>
                            {voiceLabel(voice, lang)}
                            {plan.voices[speaker.id] === voice ? (lang === "fa" ? " (انتخاب خودکار)" : " (auto)") : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              {sameVoice ? <p className="tiny autosync-reason">{t("دو گوینده باید دو صدای متفاوت داشته باشند.", "The two speakers need two different voices.")}</p> : null}
            </div>

            <div className="tts-section">
              <strong>{t("روش ساخت", "How to generate")}</strong>
              <div className="theme-cards tts-mode-cards">
                <button type="button" disabled={running} className={`theme-card${mode === "together" ? " theme-card-active" : ""}`} onClick={() => setMode("together")}>
                  <strong>{t("یکجا (طبیعی‌تر)", "All at once (most natural)")}</strong>
                  <span className="tiny">
                    {target === "dialogue"
                      ? t("کل مکالمه در یک اجرا، با لحن و ریتم واقعی گفت‌وگو. بعدش سینک خودکار Whisper.", "The whole dialogue in one take with real conversational flow. Then Whisper auto-sync.")
                      : t("کل داستان با یک صدا و ریتم یکدست. بعدش سینک خودکار Whisper.", "The whole story in one even take. Then Whisper auto-sync.")}
                  </span>
                  <Badge tone="info">{t(`${plan.requests.together} درخواست`, `${plan.requests.together} request(s)`)}</Badge>
                </button>
                <button type="button" disabled={running} className={`theme-card${mode === "per-line" ? " theme-card-active" : ""}`} onClick={() => setMode("per-line")}>
                  <strong>{t("خط به خط (زمان‌بندی دقیق)", "Line by line (exact timings)")}</strong>
                  <span className="tiny">
                    {t(
                      "هر سطر جدا ساخته و با مکث ثابت چیده می‌شود؛ زمان همهٔ سطرها همان لحظه دقیق ثبت می‌شود و نیازی به سینک نیست.",
                      "Each line is generated separately and joined with fixed pauses; every line is timed exactly right away — no syncing needed.",
                    )}
                  </span>
                  <Badge tone="info">{t(`${plan.requests["per-line"]} درخواست`, `${plan.requests["per-line"]} request(s)`)}</Badge>
                </button>
              </div>
            </div>

            <div className="tts-section">
              <strong>{t("سرعت خواندن", "Pace")}</strong>
              <div className="row gap-sm">
                <Button size="sm" variant={pace === "natural" ? "primary" : "ghost"} onClick={() => setPace("natural")} disabled={running}>
                  {t("طبیعی", "Natural")}
                </Button>
                <Button size="sm" variant={pace === "slow" ? "primary" : "ghost"} onClick={() => setPace("slow")} disabled={running}>
                  {t("کمی آهسته و شمرده (برای زبان‌آموز)", "A little slower and clearer (for learners)")}
                </Button>
              </div>
            </div>

            <p className="tiny muted">
              {t(
                `${plan.lines} سطر · ${plan.characters.toLocaleString()} نویسه · حدود ${Math.max(1, Math.round(estimate / 60))} دقیقه صدا · حدود ${formatBytes(estimate * 16_000)} MP3`,
                `${plan.lines} lines · ${plan.characters.toLocaleString()} characters · about ${Math.max(1, Math.round(estimate / 60))} min of audio · about ${formatBytes(estimate * 16_000)} MP3`,
              )}
            </p>

            {plan.replaces ? (
              <Callout tone="warn">
                {target === "dialogue"
                  ? t(
                      `صوت فعلی مکالمه جایگزین می‌شود${plan.existingMarks ? ` و ${plan.existingMarks} زمان‌بندی فعلی پاک می‌شود` : ""}.`,
                      `The current dialogue audio will be replaced${plan.existingMarks ? ` and its ${plan.existingMarks} timings cleared` : ""}.`,
                    )
                  : t(
                      `صوت فعلی داستان جایگزین می‌شود${plan.existingMarks ? ` و ${plan.existingMarks} زمان‌بندی فعلی پاک می‌شود` : ""}.`,
                      `The current story audio will be replaced${plan.existingMarks ? ` and its ${plan.existingMarks} timings cleared` : ""}.`,
                    )}
              </Callout>
            ) : null}
          </>
        ) : null}

        {running && progress ? (
          <div className="tts-section">
            <div className="row between">
              <span>{phaseText(progress, t)}</span>
              <span className="tiny muted">
                <bdi dir="ltr">
                  {progress.done}/{progress.total}
                </bdi>
              </span>
            </div>
            <Progress value={progress.phase === "encode" || progress.phase === "save" ? progress.total : progress.done} max={progress.total} tone={progress.phase === "wait" ? "warn" : "info"} />
            <p className="tiny muted">
              {t(
                "بخش‌های ساخته‌شده روی کامپیوتر ذخیره می‌شوند؛ اگر قطع شد یا سهمیه تمام شد، اجرای دوباره از همان‌جا ادامه می‌دهد و دوباره هزینه ندارد.",
                "Finished parts are cached on this computer; if it stops or the quota runs out, running again continues from there at no extra cost.",
              )}
            </p>
          </div>
        ) : null}

        {error ? <Callout tone="bad" title={t("ساخت صدا ناموفق بود", "Generation failed")}>{error}</Callout> : null}

        {result ? (
          <Callout tone="ok" title={t("صدا ساخته و روی پروژه قرار گرفت ✓", "Audio generated and added to the project ✓")}>
            <p>
              {t(
                `MP3 ${TTS_MP3_KBPS} کیلوبیت · ${Math.round(result.durationMs / 1000)} ثانیه · ${formatBytes(result.bytes)} · ${result.requests} درخواست${result.cached ? ` (+${result.cached} از حافظه)` : ""}`,
                `MP3 ${TTS_MP3_KBPS} kbps · ${Math.round(result.durationMs / 1000)} s · ${formatBytes(result.bytes)} · ${result.requests} request(s)${result.cached ? ` (+${result.cached} from cache)` : ""}`,
              )}
            </p>
            <p className="tiny">
              {result.timed
                ? t("زمان همهٔ سطرها دقیق ثبت شد. در تایم‌لاین فقط یک بار گوش بدهید و تأیید کنید.", "Every line is already timed exactly. Listen once on the timeline and confirm.")
                : t("حالا با «سینک خودکار با هوش مصنوعی» زمان سطرها را بگیرید.", "Now time the lines with “Auto-sync with AI”.")}
            </p>
          </Callout>
        ) : null}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* WAV → MP3                                                            */
/* ------------------------------------------------------------------ */

export function ConvertWavButton({ projectId, kind, onDone }: { projectId: string; kind: "audio" | "story-audio"; onDone: () => Promise<void> | void }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const convert = async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await api.tts.convertWav(projectId, kind);
      toast.push(
        t(
          `به MP3 ۱۲۸ کیلوبیت تبدیل شد: ${formatBytes(result.beforeBytes)} ← ${formatBytes(result.afterBytes)}${result.keptMarks ? ` · ${result.keptMarks} زمان‌بندی حفظ شد` : ""}`,
          `Converted to MP3 128 kbps: ${formatBytes(result.beforeBytes)} → ${formatBytes(result.afterBytes)}${result.keptMarks ? ` · ${result.keptMarks} timings kept` : ""}`,
        ),
        "ok",
      );
      await onDone();
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="sm" onClick={() => void convert()} disabled={busy} title={t("فایل WAV حجیم را به MP3 با کیفیت ۱۲۸ کیلوبیت تبدیل می‌کند؛ زمان‌بندی‌ها حفظ می‌شوند.", "Re-encodes the large WAV as 128 kbps MP3; timings are kept.")}>
      {busy ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تبدیل WAV به MP3", "Convert WAV to MP3")}
    </Button>
  );
}
