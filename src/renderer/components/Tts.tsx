import React, { useEffect, useRef, useState } from "react";
import {
  TTS_MAX_KEYS,
  TTS_MODELS,
  TTS_MP3_KBPS,
  TTS_VOICES,
  estimateSeconds,
  voicesOf,
  type TtsGenerateResult,
  type TtsKeySlot,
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

type Busy = "save" | "clear" | "test" | "reset" | null;

function clock(iso: string, lang: "fa" | "en"): string {
  return new Date(iso).toLocaleString(lang === "fa" ? "fa-IR" : "en-GB", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
}

/** One of the ten key slots. */
function KeySlotRow({
  slot,
  active,
  onStatus,
  test,
  onTest,
}: {
  slot: TtsKeySlot;
  active: boolean;
  onStatus: (status: TtsStatus) => void;
  test: TtsTestResult | null;
  onTest: (result: TtsTestResult | null) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const number = slot.slot + 1;

  const run = async (kind: Busy, action: () => Promise<void>): Promise<void> => {
    setBusy(kind);
    try {
      await action();
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run("save", async () => {
      onTest(null);
      onStatus(await api.tts.setKey(slot.slot, key));
      setKey("");
      toast.push(t(`کلید ${number} ذخیره شد.`, `Key ${number} saved.`), "ok");
    });

  return (
    <div className={`tts-slot${slot.configured ? " is-filled" : ""}${active ? " is-active" : ""}`}>
      <div className="tts-slot-head">
        <strong className="tts-slot-num">{t(`کلید ${number}`, `Key ${number}`)}</strong>
        {slot.configured ? (
          <Badge tone="ok">
            <bdi dir="ltr">••••{slot.last4}</bdi>
          </Badge>
        ) : (
          <Badge tone="muted">{t("خالی", "empty")}</Badge>
        )}
        {active ? <Badge tone="info">{t("در حال استفاده", "in use")}</Badge> : null}
        {slot.exhaustedUntil ? (
          <Badge tone="warn" title={t("سهمیهٔ روزانه نیمه‌شب آمریکا (حدود ۱۱:۳۰ صبح ایران / ۹ صبح هلند) پر می‌شود.", "Daily quotas reset at midnight Pacific time.")}>
            {t(`سهمیهٔ امروز تمام · تا ${clock(slot.exhaustedUntil, lang)}`, `quota used up · until ${clock(slot.exhaustedUntil, lang)}`)}
          </Badge>
        ) : null}
        {slot.invalid ? <Badge tone="bad" title={slot.invalid}>{t("نامعتبر", "rejected")}</Badge> : null}
        {slot.configured && !slot.encrypted ? <Badge tone="muted">{t("بدون رمزگذاری سیستم", "not OS-encrypted")}</Badge> : null}
      </div>
      <div className="row gap-sm tts-key-row">
        <TextInput
          type="password"
          value={key}
          onChange={setKey}
          dir="ltr"
          mono
          placeholder={slot.configured ? "AIza…  (replace)" : "AIza…  (optional)"}
          onKeyDown={(event) => {
            if (event.key === "Enter" && key.trim()) void save();
          }}
        />
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={!key.trim() || busy !== null}>
          {busy === "save" ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("ذخیره", "Save")}
        </Button>
        <Button
          size="sm"
          onClick={() =>
            void run("test", async () => {
              onTest(null);
              onTest(await api.tts.test(slot.slot));
              onStatus(await api.tts.status());
            })
          }
          disabled={!slot.configured || busy !== null}
        >
          {busy === "test" ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تست", "Test")}
        </Button>
        {slot.exhaustedUntil || slot.invalid ? (
          <Button size="sm" variant="ghost" onClick={() => void run("reset", async () => onStatus(await api.tts.resetKey(slot.slot)))} disabled={busy !== null} title={t("مثلاً بعد از فعال کردن پرداخت", "e.g. after enabling billing")}>
            {t("بازنشانی وضعیت", "Reset state")}
          </Button>
        ) : null}
        {slot.configured ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void run("clear", async () => {
                onTest(null);
                onStatus(await api.tts.clearKey(slot.slot));
              })
            }
            disabled={busy !== null}
          >
            {t("حذف", "Remove")}
          </Button>
        ) : null}
      </div>
      {test ? (
        <p className={`tiny tts-slot-test ${test.ok ? "is-ok" : "is-bad"}`}>
          {test.ok ? "✓ " : "✗ "}
          {test.message}
          {test.status > 0 ? (
            <bdi dir="ltr" className="muted">
              {" "}
              · HTTP {test.status} · {test.latencyMs} ms
            </bdi>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** Settings: the ten key slots, "test all" and the rotation explanation. */
export function TtsKeyList({ status, onStatus }: { status: TtsStatus | null; onStatus: (status: TtsStatus) => void }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [tests, setTests] = useState<Record<number, TtsTestResult | null>>({});
  const [testingAll, setTestingAll] = useState(false);
  const filled = status?.keys.filter((slot) => slot.configured).length ?? 0;

  const testAll = async (): Promise<void> => {
    setTestingAll(true);
    setTests({});
    try {
      const results = await api.tts.testAll();
      setTests(Object.fromEntries(results.map((result) => [result.slot ?? 0, result])));
      onStatus(await api.tts.status());
      const ok = results.filter((result) => result.ok).length;
      toast.push(t(`${ok} از ${results.length} کلید سالم است.`, `${ok} of ${results.length} keys work.`), ok === results.length ? "ok" : "warn");
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setTestingAll(false);
    }
  };

  return (
    <div className="tts-key">
      <div className="row between gap-sm wrap">
        <span className="row gap-sm">
          {filled > 0 ? <Badge tone="ok">{t(`${filled} کلید ذخیره شده`, `${filled} key(s) saved`)}</Badge> : <Badge tone="warn">{t("کلیدی ذخیره نشده", "No key saved")}</Badge>}
        </span>
        <Button size="sm" onClick={() => void testAll()} disabled={filled === 0 || testingAll}>
          {testingAll ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("تست همهٔ کلیدها", "Test all keys")}
        </Button>
      </div>
      <p className="tiny muted">
        {t(
          `تا ${TTS_MAX_KEYS} کلید؛ پر کردن همه لازم نیست. وقتی سهمیهٔ کلید در حال استفاده تمام شود یا به محدودیت تعداد درخواست بخورد، استودیو خودکار سراغ کلید بعدی می‌رود و کلید تمام‌شده را تا نیمه‌شب آمریکا کنار می‌گذارد. ⚠️ سهمیهٔ گوگل برای هر «پروژه» است، نه هر کلید: کلیدهای یک پروژه سهمیهٔ مشترک دارند، پس هر کلید را از یک پروژه (یا حساب گوگل) جدا بسازید.`,
          `Up to ${TTS_MAX_KEYS} keys; filling all is optional. When the key in use runs out of quota or hits a rate limit, the studio moves to the next key automatically and sets the used-up one aside until midnight Pacific. ⚠️ Google quotas are per project, not per key: keys of one project share it, so create each key in a separate Google Cloud project (or account).`,
        )}
      </p>
      <div className="tts-slots">
        {(status?.keys ?? []).map((slot) => (
          <KeySlotRow
            key={slot.slot}
            slot={slot}
            active={filled > 1 && status?.activeSlot === slot.slot}
            onStatus={onStatus}
            test={tests[slot.slot] ?? null}
            onTest={(result) => setTests((current) => ({ ...current, [slot.slot]: result }))}
          />
        ))}
      </div>
      <p className="tiny muted">
        {t(
          "کلیدها را از aistudio.google.com/api-keys بسازید. فقط روی همین کامپیوتر و رمزگذاری‌شده نگه داشته می‌شوند و فقط به سرور گوگل فرستاده می‌شوند. «تست» سهمیه‌ای مصرف نمی‌کند. در سطح رایگان، گوگل ممکن است از متن‌ها برای بهبود مدل استفاده کند.",
          "Create keys at aistudio.google.com/api-keys. They stay on this computer, encrypted, and are only ever sent to Google. “Test” uses no quota. On the free tier Google may use the text to improve its models.",
        )}
      </p>
    </div>
  );
}

/** Generate dialog without any key: one field that fills the first empty slot. */
function QuickKeyForm({ status, onStatus }: { status: TtsStatus | null; onStatus: (status: TtsStatus) => void }): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      const slot = status?.keys.find((entry) => !entry.configured)?.slot ?? 0;
      onStatus(await api.tts.setKey(slot, key));
      setKey("");
      toast.push(t("کلید ذخیره شد. کلیدهای بیشتر را در تنظیمات اضافه کنید.", "Key saved. Add more keys in Settings."), "ok");
    } catch (error) {
      toast.push(errorText(error), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tts-key">
      <div className="row gap-sm tts-key-row">
        <TextInput type="password" value={key} onChange={setKey} dir="ltr" mono placeholder="AIza…" onKeyDown={(event) => {
          if (event.key === "Enter" && key.trim()) void save();
        }} />
        <Button variant="primary" size="sm" onClick={() => void save()} disabled={!key.trim() || busy}>
          {busy ? <span className="spinner tts-spin" aria-hidden="true" /> : null} {t("ذخیره کلید", "Save key")}
        </Button>
      </div>
      <p className="tiny muted">{t("تا ۱۰ کلید (با جابه‌جایی خودکار) در «تنظیمات»، بخش ساخت صدا با Gemini.", "Up to 10 keys (with automatic switching) in Settings → Gemini voice generation.")}</p>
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
      <Field label={t("کلیدهای API گوگل", "Google API keys")} wide>
        <TtsKeyList status={status} onStatus={setStatus} />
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
      return event.keySlot !== undefined
        ? t(`ساخت صدا: ${event.done} از ${event.total} · کلید ${event.keySlot + 1}`, `Generating: ${event.done} of ${event.total} · key ${event.keySlot + 1}`)
        : t(`ساخت صدا: ${event.done} از ${event.total}`, `Generating: ${event.done} of ${event.total}`);
    case "wait":
      return t(
        `محدودیت تعداد درخواست؛ ${event.waitSeconds ?? "?"} ثانیه صبر و تلاش دوباره…`,
        `Rate limit — waiting ${event.waitSeconds ?? "?"} s, then retrying…`,
      );
    case "switch": {
      const from = (event.fromSlot ?? 0) + 1;
      const why =
        event.reason === "daily"
          ? t("سهمیه‌اش تمام شد", "ran out of quota")
          : event.reason === "rate"
            ? t("به محدودیت تعداد درخواست خورد", "hit the rate limit")
            : event.reason === "invalid"
              ? t("نامعتبر است", "was rejected")
              : t("به این مدل دسترسی ندارد", "has no access to this model");
      return event.keySlot !== undefined
        ? t(`کلید ${from} ${why}؛ ادامه با کلید ${event.keySlot + 1}`, `Key ${from} ${why} → continuing with key ${event.keySlot + 1}`)
        : t(`کلید ${from} ${why}`, `Key ${from} ${why}`);
    }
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
            <QuickKeyForm status={status} onStatus={setStatus} />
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
            <Progress value={progress.phase === "encode" || progress.phase === "save" ? progress.total : progress.done} max={progress.total} tone={progress.phase === "wait" || progress.phase === "switch" ? "warn" : "info"} />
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
            {result.keySlots.length > 0 ? (
              <p className="tiny">
                {t(
                  `کلیدهای استفاده‌شده: ${result.keySlots.map((slot) => slot + 1).join("، ")}${result.keySwitches ? ` · ${result.keySwitches} بار جابه‌جایی خودکار` : ""}`,
                  `Keys used: ${result.keySlots.map((slot) => slot + 1).join(", ")}${result.keySwitches ? ` · ${result.keySwitches} automatic switch(es)` : ""}`,
                )}
              </p>
            ) : null}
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
          `به MP3 ۱۲۸ کیلوبیت تبدیل شد: از ${formatBytes(result.beforeBytes)} به ${formatBytes(result.afterBytes)}${result.keptMarks ? ` · ${result.keptMarks} زمان‌بندی حفظ شد` : ""}`,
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
