import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Circle, Mic, Pause, Play, RotateCcw, Save, Square } from "lucide-react";
import { formatDuration, type SongVoices } from "@shared/songVoices";
import {
  int16Wav,
  meterFraction,
  RECORD_MAX_MS,
  RECORD_SAMPLE_RATE,
  recordingStats,
  recordingWarnings,
  silenceTrim,
  teleprompterText,
  type RecordTarget,
} from "@shared/voiceRecording";
import type { VoicesState } from "@shared/voicesStore";
import { api } from "../../api";
import { decodeMono } from "../../autoSyncAudio";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import { Badge, Button, Callout, Modal, Select, Toggle, useToast } from "../ui";

/**
 * Record a teacher voice right in the Studio (1.0.49, voices guide §8.2): one
 * box's voice, or the single recording of every box. Microphone choice, a live
 * level meter, the script on screen while reading, a 3-second count-in,
 * pause/resume, then a review (silence trimmed at both ends, level and length
 * checks, playback) before it is saved as the Studio's speech MP3. Upload and
 * drag & drop stay as they were.
 */

type Phase = "setup" | "countdown" | "recording" | "paused" | "processing" | "review" | "saving";

const PREFS_KEY = "reedance.voices.recorder";

interface RecorderPrefs {
  deviceId: string;
  processing: boolean;
  countIn: boolean;
  fontSize: number;
}

function loadPrefs(): RecorderPrefs {
  const fallback: RecorderPrefs = { deviceId: "", processing: true, countIn: true, fontSize: 20 };
  try {
    const raw = JSON.parse(window.localStorage?.getItem(PREFS_KEY) ?? "null") as Partial<RecorderPrefs> | null;
    if (!raw || typeof raw !== "object") return fallback;
    return {
      deviceId: typeof raw.deviceId === "string" ? raw.deviceId : "",
      processing: raw.processing !== false,
      countIn: raw.countIn !== false,
      fontSize: typeof raw.fontSize === "number" ? Math.min(32, Math.max(14, raw.fontSize)) : 20,
    };
  } catch {
    return fallback;
  }
}

function savePrefs(prefs: RecorderPrefs): void {
  try {
    window.localStorage?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* preferences are a convenience */
  }
}

/** getUserMedia failures in words a teacher can act on. */
function micErrorText(reason: unknown, t: (fa: string, en: string) => string): string {
  const name = reason && typeof reason === "object" && "name" in reason ? String((reason as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return t(
      "دسترسی به میکروفون داده نشد. در ویندوز: Settings ← Privacy & security ← Microphone و «Let desktop apps access your microphone» را روشن کنید.",
      "Microphone access was refused. In Windows: Settings → Privacy & security → Microphone, and turn on “Let desktop apps access your microphone”.",
    );
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return t("میکروفونی پیدا نشد. میکروفون را وصل کنید و دوباره امتحان کنید.", "No microphone was found. Plug one in and try again.");
  if (name === "NotReadableError" || name === "AbortError")
    return t(
      "میکروفون در اختیار برنامهٔ دیگری است (مثلاً Zoom یا Teams). آن را ببندید و دوباره امتحان کنید.",
      "The microphone is busy in another app (Zoom, Teams…). Close it and try again.",
    );
  return errorText(reason);
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return undefined;
  return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((type) => MediaRecorder.isTypeSupported(type));
}

export function VoiceRecorder({
  projectId,
  voices,
  target,
  replaces,
  onClose,
  onSaved,
  beforeServer,
}: {
  projectId: string;
  voices: SongVoices;
  /** null = closed. */
  target: RecordTarget | null;
  /** The target already has audio (it is replaced on save). */
  replaces: boolean;
  onClose: () => void;
  onSaved: (state: VoicesState) => void;
  beforeServer: () => Promise<unknown>;
}): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [prefs, setPrefs] = useState<RecorderPrefs>(loadPrefs);
  const [phase, setPhase] = useState<Phase>("setup");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<{ value: string; label: string }[]>([]);
  const [level, setLevel] = useState(-120);
  const [peakHold, setPeakHold] = useState(-120);
  const [elapsed, setElapsed] = useState(0);
  const [count, setCount] = useState(0);
  const [take, setTake] = useState<Int16Array | null>(null);
  const [trim, setTrim] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const clockRef = useRef({ startedAt: 0, banked: 0 });
  const countTimer = useRef<number | null>(null);
  const phaseRef = useRef<Phase>("setup");
  phaseRef.current = phase;

  const open = target !== null;
  const max = target?.kind === "source" ? RECORD_MAX_MS.source : RECORD_MAX_MS.box;
  const box = target?.kind === "box" ? voices.boxes.find((item) => item.id === target.boxId) : undefined;
  const script = useMemo(() => (target ? teleprompterText(voices.boxes, target) : ""), [target, voices.boxes]);
  const title =
    target?.kind === "source"
      ? t("ضبط یکجای همهٔ باکس‌ها", "Record every box in one take")
      : t(`ضبط صدای ${box?.titleFa || target?.boxId || ""}`, `Record ${target?.kind === "box" ? target.boxId : ""}`);

  const updatePrefs = (patch: Partial<RecorderPrefs>): void =>
    setPrefs((current) => {
      const next = { ...current, ...patch };
      savePrefs(next);
      return next;
    });

  /* ---------------------------------------------------------------- microphone */

  const releaseMic = useCallback((): void => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    analyserRef.current = null;
    void contextRef.current?.close().catch(() => undefined);
    contextRef.current = null;
  }, []);

  const startMeter = useCallback(
    (stream: MediaStream): void => {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      context.createMediaStreamSource(stream).connect(analyser);
      contextRef.current = context;
      analyserRef.current = analyser;
      const buffer = new Float32Array(analyser.fftSize);
      let hold = -120;
      let holdAt = 0;
      let lastPaint = 0;
      const tick = (now: number): void => {
        const node = analyserRef.current;
        if (!node) return;
        node.getFloatTimeDomainData(buffer);
        let sum = 0;
        let peak = 0;
        for (const sample of buffer) {
          sum += sample * sample;
          peak = Math.max(peak, Math.abs(sample));
        }
        const rms = Math.sqrt(sum / buffer.length);
        const db = rms > 0 ? 20 * Math.log10(rms) : -120;
        const peakDb = peak > 0 ? 20 * Math.log10(peak) : -120;
        if (peakDb >= hold || now - holdAt > 1500) {
          hold = peakDb;
          holdAt = now;
        }
        if (phaseRef.current === "recording") {
          const clock = clockRef.current;
          const ms = clock.banked + (now - clock.startedAt);
          if (now - lastPaint > 66) setElapsed(ms);
          if (ms >= max) stopRecording();
        }
        if (now - lastPaint > 66) {
          lastPaint = now;
          setLevel(db);
          setPeakHold(hold);
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [max],
  );

  const openMic = useCallback(
    async (deviceId: string, processing: boolean): Promise<void> => {
      releaseMic();
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t("ضبط صدا در این محیط در دسترس نیست.", "Recording is not available here."));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            channelCount: 1,
            echoCancellation: false,
            noiseSuppression: processing,
            autoGainControl: processing,
          },
        });
        streamRef.current = stream;
        startMeter(stream);
        const list = await navigator.mediaDevices.enumerateDevices();
        const inputs = list.filter((device) => device.kind === "audioinput");
        setDevices(
          inputs.map((device, index) => ({
            value: device.deviceId,
            label: device.label || t(`میکروفون ${index + 1}`, `Microphone ${index + 1}`),
          })),
        );
      } catch (reason) {
        if (deviceId && reason && typeof reason === "object" && (reason as { name?: string }).name === "OverconstrainedError") {
          // The saved microphone is gone: fall back to the default one.
          updatePrefs({ deviceId: "" });
          return openMic("", processing);
        }
        setError(micErrorText(reason, t));
      }
    },
    [releaseMic, startMeter, t],
  );

  const resetTake = useCallback((): void => {
    setTake(null);
    setElapsed(0);
    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  }, []);

  // Opening: a fresh take with the saved microphone; closing: everything released.
  useEffect(() => {
    if (!open) return undefined;
    setPhase("setup");
    resetTake();
    void openMic(prefs.deviceId, prefs.processing);
    return () => {
      if (countTimer.current) window.clearInterval(countTimer.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      recorderRef.current = null;
      releaseMic();
    };
  }, [open, target?.kind, target?.kind === "box" ? target.boxId : ""]);

  /* ---------------------------------------------------------------- recording */

  const beginRecording = (): void => {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 128_000 });
    } catch (reason) {
      setError(errorText(reason));
      setPhase("setup");
      return;
    }
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => void finishTake(recorder.mimeType || mimeType || "audio/webm");
    recorderRef.current = recorder;
    clockRef.current = { startedAt: performance.now(), banked: 0 };
    setElapsed(0);
    recorder.start(1000);
    setPhase("recording");
  };

  const start = (): void => {
    resetTake();
    if (!prefs.countIn) return beginRecording();
    setCount(3);
    setPhase("countdown");
    let left = 3;
    countTimer.current = window.setInterval(() => {
      left -= 1;
      if (left > 0) return setCount(left);
      if (countTimer.current) window.clearInterval(countTimer.current);
      countTimer.current = null;
      beginRecording();
    }, 1000);
  };

  const cancelCountdown = (): void => {
    if (countTimer.current) window.clearInterval(countTimer.current);
    countTimer.current = null;
    setPhase("setup");
  };

  const pause = (): void => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    recorder.pause();
    const clock = clockRef.current;
    clock.banked += performance.now() - clock.startedAt;
    setElapsed(clock.banked);
    setPhase("paused");
  };

  const resume = (): void => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "paused") return;
    clockRef.current.startedAt = performance.now();
    recorder.resume();
    setPhase("recording");
  };

  function stopRecording(): void {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    setPhase("processing");
    recorder.stop();
  }

  const finishTake = async (mimeType: string): Promise<void> => {
    recorderRef.current = null;
    try {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      chunksRef.current = [];
      const { pcm } = await decodeMono(await blob.arrayBuffer(), RECORD_SAMPLE_RATE);
      setTake(pcm);
      setTrim(true);
      setPhase("review");
    } catch (reason) {
      setError(t(`ضبط خوانده نشد: ${errorText(reason)}`, `The take could not be read: ${errorText(reason)}`));
      setPhase("setup");
    }
  };

  /* ---------------------------------------------------------------- review */

  const bounds = useMemo(() => (take ? silenceTrim(take, RECORD_SAMPLE_RATE) : null), [take]);
  const finalPcm = useMemo(() => (take && bounds ? (trim ? take.slice(bounds.start, bounds.end) : take) : null), [take, bounds, trim]);
  const stats = useMemo(() => (finalPcm ? recordingStats(finalPcm, RECORD_SAMPLE_RATE) : null), [finalPcm]);
  const warnings = useMemo(() => (stats && target ? recordingWarnings(stats, target, voices.boxes.length) : []), [stats, target, voices.boxes.length]);
  const blocked = warnings.some((item) => item.tone === "bad");
  const trimmedMs = take && bounds ? Math.round(((take.length - (bounds.end - bounds.start)) * 1000) / RECORD_SAMPLE_RATE) : 0;

  useEffect(() => {
    if (!finalPcm || typeof URL.createObjectURL !== "function") return undefined;
    const url = URL.createObjectURL(new Blob([int16Wav(finalPcm, RECORD_SAMPLE_RATE)], { type: "audio/wav" }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [finalPcm]);

  const save = async (): Promise<void> => {
    if (!finalPcm || !target || blocked) return;
    setPhase("saving");
    try {
      await beforeServer();
      const pcm = new Uint8Array(finalPcm.slice().buffer);
      const next = await api.voices.record(projectId, { target: target.kind === "source" ? "source" : target.boxId, sampleRate: RECORD_SAMPLE_RATE, pcm });
      toast.push(
        target.kind === "source"
          ? t("ضبط یکجا ذخیره شد. حالا مرزها را پیدا کنید و ببُرید.", "The single recording is saved. Now find the boundaries and cut.")
          : t(`صدای ${target.boxId} ذخیره شد.`, `The voice of ${target.boxId} is saved.`),
        "ok",
      );
      resetTake();
      onSaved(next);
      onClose();
    } catch (reason) {
      toast.push(errorText(reason), "bad");
      setPhase("review");
    }
  };

  /* ---------------------------------------------------------------- close */

  const close = (): void => {
    const unsaved = phase === "recording" || phase === "paused" || phase === "processing" || phase === "review" || phase === "countdown";
    if (phase === "saving") return;
    if (unsaved && !window.confirm(t("ضبط ذخیره نشده پاک شود؟", "Discard the unsaved take?"))) return;
    onClose();
  };

  if (!open || !target) return null;

  const live = phase === "recording" || phase === "paused";
  const meter = meterFraction(level);
  const hot = peakHold > -1;
  const footer =
    phase === "review" ? (
      <>
        <Button
          icon={RotateCcw}
          onClick={() =>
            window.confirm(t("این ضبط پاک شود و از نو ضبط کنید؟", "Discard this take and record again?")) ? (resetTake(), setPhase("setup")) : undefined
          }
        >
          {t("ضبط دوباره", "Record again")}
        </Button>
        <Button variant="primary" icon={Save} disabled={blocked} onClick={() => void save()}>
          {target.kind === "source" ? t("ذخیره به‌عنوان فایل یکجا", "Save as the single recording") : t("ذخیره برای این باکس", "Save for this box")}
        </Button>
      </>
    ) : phase === "saving" ? (
      <Button variant="primary" disabled>
        {t("در حال ذخیره…", "Saving…")}
      </Button>
    ) : (
      <Button onClick={close}>{t("بستن", "Close")}</Button>
    );

  return (
    <Modal open title={title} onClose={close} wide footer={footer}>
      <div className="vr stack">
        {replaces && phase !== "review" ? (
          <Callout tone="warn">
            {target.kind === "source"
              ? t(
                  "فایل یکجای فعلی و مرزهایش با این ضبط جایگزین می‌شوند (فایل‌های بریده‌شدهٔ باکس‌ها تا برش بعدی می‌مانند).",
                  "The current single recording and its boundaries are replaced (cut box files stay until the next cut).",
                )
              : t("صدای فعلی این باکس با این ضبط جایگزین می‌شود.", "The current voice of this box is replaced by this take.")}
          </Callout>
        ) : null}
        {error ? (
          <Callout tone="bad" title={t("میکروفون", "Microphone")}>
            <p>{error}</p>
            <Button size="sm" onClick={() => void openMic(prefs.deviceId, prefs.processing)}>
              {t("دوباره امتحان کن", "Try again")}
            </Button>
          </Callout>
        ) : null}

        {phase !== "review" && phase !== "saving" ? (
          <>
            <div className="vr-controls">
              <div className="vr-settings">
                <Select
                  value={prefs.deviceId}
                  disabled={live || phase === "countdown" || phase === "processing"}
                  onChange={(value: string) => {
                    updatePrefs({ deviceId: value });
                    void openMic(value, prefs.processing);
                  }}
                  options={[
                    { value: "", label: t("میکروفون پیش‌فرض ویندوز", "Windows default microphone") },
                    ...devices.filter((device) => device.value && device.value !== "default"),
                  ]}
                />
                <Toggle
                  checked={prefs.processing}
                  disabled={live || phase === "countdown"}
                  onChange={(value) => {
                    updatePrefs({ processing: value });
                    void openMic(prefs.deviceId, value);
                  }}
                  label={t("حذف نویز و تنظیم خودکار بلندی", "Noise suppression and automatic level")}
                  hint={t(
                    "برای اتاق معمولی روشن بماند؛ با میکروفون و اتاق حرفه‌ای خاموش کنید.",
                    "Keep on for an ordinary room; turn off with a studio microphone and room.",
                  )}
                />
                <Toggle
                  checked={prefs.countIn}
                  disabled={live || phase === "countdown"}
                  onChange={(value) => updatePrefs({ countIn: value })}
                  label={t("شمارش معکوس ۳ ثانیه", "3-second count-in")}
                />
              </div>
              <div className="vr-live">
                <div
                  className={`vr-meter${hot ? " is-hot" : ""}`}
                  role="meter"
                  aria-label={t("بلندی صدا", "Input level")}
                  aria-valuemin={-60}
                  aria-valuemax={0}
                  aria-valuenow={Math.round(Math.max(-60, level))}
                >
                  <span className="vr-meter-fill" style={{ width: `${Math.round(meter * 100)}%` }} />
                  <span className="vr-meter-zone" aria-hidden="true" />
                </div>
                <span className="tiny muted">
                  {streamRef.current
                    ? hot
                      ? t("خیلی بلند است؛ کمی دورتر شوید.", "Too loud; move back a little.")
                      : level < -50
                        ? t(
                            "یک جمله بگویید تا بلندی را ببینید. نوار باید در محدودهٔ سبز بماند.",
                            "Say a sentence to check the level. Keep the bar in the green zone.",
                          )
                        : t("بلندی خوب است.", "Good level.")
                    : t("در حال آماده کردن میکروفون…", "Preparing the microphone…")}
                </span>
                <div className="vr-clock" aria-live="off">
                  <span className={`vr-dot${phase === "recording" ? " is-on" : ""}`} aria-hidden="true" />
                  <strong>{phase === "countdown" ? count : formatDuration(elapsed)}</strong>
                  <span className="tiny muted">
                    {target.kind === "box"
                      ? t("هدف ۱:۳۰ تا ۳:۰۰", "target 1:30–3:00")
                      : t(`هدف حدود ${voices.boxes.length * 2} دقیقه`, `target about ${voices.boxes.length * 2} min`)}{" "}
                    · {t(`حداکثر ${Math.round(max / 60_000)} دقیقه`, `max ${Math.round(max / 60_000)} min`)}
                  </span>
                </div>
                <div className="row gap-sm wrap vr-buttons">
                  {phase === "setup" ? (
                    <Button variant="primary" icon={Circle} disabled={!streamRef.current || !!error} onClick={start}>
                      {t("شروع ضبط", "Start recording")}
                    </Button>
                  ) : null}
                  {phase === "countdown" ? <Button onClick={cancelCountdown}>{t("لغو", "Cancel")}</Button> : null}
                  {phase === "recording" ? (
                    <Button icon={Pause} onClick={pause}>
                      {t("مکث", "Pause")}
                    </Button>
                  ) : null}
                  {phase === "paused" ? (
                    <Button icon={Play} onClick={resume}>
                      {t("ادامه", "Resume")}
                    </Button>
                  ) : null}
                  {live ? (
                    <Button variant="danger" icon={Square} onClick={stopRecording}>
                      {t("پایان ضبط", "Stop")}
                    </Button>
                  ) : null}
                  {phase === "processing" ? <span className="muted">{t("در حال آماده کردن ضبط…", "Preparing the take…")}</span> : null}
                </div>
              </div>
            </div>
            <div className="vr-prompter-head row between">
              <span className="tiny muted">
                {target.kind === "source"
                  ? t("به ترتیب بخوانید و بین هر دو باکس حدود دو ثانیه ساکت بمانید.", "Read in order and stay silent about two seconds between boxes.")
                  : t("متن معلم (scriptFa)", "Teacher script (scriptFa)")}
              </span>
              <span className="row gap-sm">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updatePrefs({ fontSize: Math.max(14, prefs.fontSize - 2) })}
                  title={t("متن کوچک‌تر", "Smaller text")}
                >
                  A−
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updatePrefs({ fontSize: Math.min(32, prefs.fontSize + 2) })}
                  title={t("متن بزرگ‌تر", "Larger text")}
                >
                  A+
                </Button>
              </span>
            </div>
            <div className={`vr-prompter${live ? " is-live" : ""}`} dir="rtl" style={{ fontSize: prefs.fontSize }}>
              {script ? (
                script
              ) : (
                <span className="muted">{t("این باکس هنوز متن معلم ندارد؛ آزاد صحبت کنید.", "This box has no teacher script yet; speak freely.")}</span>
              )}
            </div>
          </>
        ) : (
          <div className="vr-review stack">
            <div className="row gap-sm wrap">
              <Badge tone="info">
                <Mic size={12} aria-hidden="true" /> {formatDuration(stats?.durationMs ?? 0)}
              </Badge>
              {stats ? <Badge tone="muted">{t(`بلندی گفتار ${Math.round(stats.speechDb)} dB`, `speech level ${Math.round(stats.speechDb)} dB`)}</Badge> : null}
              {warnings.length === 0 ? <Badge tone="ok">{t("بلندی و طول خوب است", "level and length look good")}</Badge> : null}
            </div>
            {previewUrl ? <audio className="vr-audio" controls src={previewUrl} /> : null}
            <Toggle
              checked={trim}
              onChange={setTrim}
              label={t("حذف سکوت اول و آخر", "Trim the silence at the start and end")}
              hint={
                trimmedMs > 0
                  ? t(`${(trimmedMs / 1000).toFixed(1)} ثانیه سکوت حذف می‌شود.`, `${(trimmedMs / 1000).toFixed(1)} s of silence is removed.`)
                  : t("سکوت قابل‌توجهی نیست.", "No notable silence.")
              }
            />
            {warnings.length ? (
              <ul className="vr-warnings">
                {warnings.map((item, index) => (
                  <li key={index} className={item.tone === "bad" ? "is-bad" : "is-warn"}>
                    {t(item.fa, item.en)}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="tiny muted">
              {t(
                "ذخیره، ضبط را به MP3 تک‌کاناله (۲۴ کیلوهرتز، ۶۴ کیلوبیت) تبدیل می‌کند؛ همان قالب صداهای Gemini و برش‌ها.",
                "Saving converts the take to mono MP3 (24 kHz, 64 kbps), the same format as Gemini voices and cuts.",
              )}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
