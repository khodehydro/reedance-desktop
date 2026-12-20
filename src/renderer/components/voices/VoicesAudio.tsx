import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileAudio, FileText, Mic, Play, Square, Trash2, Wand2 } from "lucide-react";
import { formatDuration, voiceScriptBoxes, type SongVoices } from "@shared/songVoices";
import { voiceGender, voicesOf, voicesSpokenText, type TtsProgressEvent, type TtsVoiceName, type VoicesTtsPlan } from "@shared/tts";
import type { VoicesState } from "@shared/voicesStore";
import { api } from "../../api";
import { formatBytes, formatMs } from "../../format";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import { phaseText, voiceLabel, VoicePreview } from "../Tts";
import { DropZone } from "../DropZone";
import { Badge, Button, Callout, CopyButton, Modal, Progress, useToast } from "../ui";
import { VoiceRecorder } from "./VoiceRecorder";

/**
 * Voices audio (voices guide §8, Studio 1.0.76): ONE take narrates every
 * box in order — no per-box files, no bounds, no cutting. Three ways in:
 *  (a) generate it with Gemini (one request over every box script, the
 *      transition phrases inside the take);
 *  (b) record it in the Studio with the microphone;
 *  (c) import the teacher's recording as a file.
 */

/** Plays one file (or a range of it); one at a time. */
export function useRangePlayer(): { play: (key: string, url: string, startMs?: number, endMs?: number) => void; stop: () => void; playing: string | null } {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef(Number.POSITIVE_INFINITY);
  const rafRef = useRef(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = useCallback((): void => {
    cancelAnimationFrame(rafRef.current);
    audioRef.current?.pause();
    setPlaying(null);
  }, []);
  useEffect(() => () => stop(), [stop]);
  const play = useCallback(
    (key: string, url: string, startMs = 0, endMs = Number.POSITIVE_INFINITY): void => {
      stop();
      if (!audioRef.current || audioRef.current.dataset.url !== url) {
        audioRef.current = new Audio(url);
        audioRef.current.dataset.url = url;
      }
      const audio = audioRef.current;
      stopAtRef.current = endMs;
      audio.currentTime = startMs / 1000;
      setPlaying(key);
      const tick = (): void => {
        if (audio.paused || audio.ended || audio.currentTime * 1000 >= stopAtRef.current) {
          audio.pause();
          setPlaying(null);
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      void audio
        .play()
        .then(() => (rafRef.current = requestAnimationFrame(tick)))
        .catch(() => setPlaying(null));
    },
    [stop],
  );
  return { play, stop, playing };
}

/* ------------------------------------------------------------------ */
/* Gemini: one request for every box                                    */
/* ------------------------------------------------------------------ */

function VoicesTtsDialog({
  open,
  onClose,
  projectId,
  voices,
  setState,
  beforeServer,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  voices: SongVoices;
  setState: (state: VoicesState) => void;
  beforeServer: () => Promise<unknown>;
}): React.ReactElement | null {
  const { t, lang } = useLang();
  const [plan, setPlan] = useState<VoicesTtsPlan | null>(null);
  const [voice, setVoice] = useState<TtsVoiceName | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<TtsProgressEvent | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setPlan(null);
    setError(null);
    setDone(null);
    setProgress(null);
    void beforeServer()
      .then(() => api.voices.ttsPlan(projectId))
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setVoice(value.voice);
      })
      .catch((reason) => active && setError(errorText(reason)));
    return () => {
      active = false;
    };
  }, [open, projectId, beforeServer]);
  useEffect(() => (open ? api.tts.onProgress((event) => setProgress(event)) : undefined), [open]);
  if (!open) return null;

  const gender = voice ? voiceGender(voice) : plan?.gender;
  // Exactly the text Gemini would read — copyable for any other TTS service (rate limits, quotas, …).
  const spoken = useMemo(() => voicesSpokenText(voiceScriptBoxes(voices).map((box) => box.text)), [voices]);
  const choose = async (next: TtsVoiceName): Promise<void> => {
    setVoice(next);
    try {
      setState(await api.voices.setVoice(projectId, next));
      setPlan(await api.voices.ttsPlan(projectId, next));
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const run = async (): Promise<void> => {
    if (!plan || !voice) return;
    setRunning(true);
    setError(null);
    try {
      const result = await api.voices.ttsGenerate(projectId, { voice });
      setDone(
        t(
          `ساخته شد: ${formatMs(result.durationMs)}، ${formatBytes(result.bytes)}، ${result.requests} درخواست (${result.cached} از حافظه). ${result.boxes} باکس در یک ویس خوانده شد.${result.suspectShort ? " هشدار: صدا خیلی کوتاه‌تر از متن است؛ احتمالاً Gemini وسط کار قطع کرده. آخر ویس را گوش کنید." : ""}`,
          `Done: ${formatMs(result.durationMs)}, ${formatBytes(result.bytes)}, ${result.requests} request(s) (${result.cached} cached). ${result.boxes} box(es) narrated in one take.${result.suspectShort ? " Warning: the audio is far shorter than the text; Gemini probably stopped early. Listen to the end." : ""}`,
        ),
      );
      setState(await api.voices.state(projectId));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setRunning(false);
    }
  };
  return (
    <Modal
      open={open}
      title={t("ساخت ویس یکتیکه با Gemini", "Generate the single take with Gemini")}
      onClose={() => (running ? undefined : onClose())}
      footer={
        <>
          {running ? (
            <Button variant="danger" icon={Square} onClick={() => void api.tts.cancel()}>
              {t("توقف", "Stop")}
            </Button>
          ) : (
            <Button onClick={onClose}>{done ? t("بستن", "Close") : t("انصراف", "Cancel")}</Button>
          )}
          {!done ? (
            <Button variant="primary" disabled={!plan || !voice || running || plan.missingScripts.length > 0 || plan.boxes === 0} onClick={() => void run()}>
              {plan?.replaces ? t("ساخت دوباره", "Generate again") : t("ساخت ویس", "Generate the take")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="stack">
        {!plan && !error ? <p className="muted">{t("در حال آماده‌سازی…", "Preparing…")}</p> : null}
        {plan ? (
          <>
            <div className="replace-stats">
              <div>
                <b>{plan.boxes}</b>
                <span>{t("باکس", "boxes")}</span>
              </div>
              <div>
                <b>{plan.characters.toLocaleString("en-US")}</b>
                <span>{t("حرف", "characters")}</span>
              </div>
              <div>
                <b>{plan.requests}</b>
                <span>{t("درخواست", "requests")}</span>
              </div>
              <div className="is-ok">
                <b>{plan.cachedRequests}</b>
                <span>{t("از حافظه", "cached")}</span>
              </div>
              <div>
                <b>~{Math.round(plan.estimatedSeconds / 60)}′</b>
                <span>{t("مدت تقریبی", "approx. length")}</span>
              </div>
            </div>
            <p className="muted tiny">
              {t(
                "متن همهٔ باکس‌ها (scriptFa) با جملهٔ انتقالی بینشان («باکس اول را گفتیم، می‌رویم سراغ باکس دوم») در یک درخواست به Gemini می‌رود و یک ویس برمی‌گردد که همهٔ باکس‌ها را پشت سر هم می‌خواند. نه مرزی لازم است، نه برش، نه سینک.",
                "Every box script (scriptFa), with the transition phrase between boxes («first box done, on to the second»), goes to Gemini in one request and one take comes back narrating every box in order. No boundaries, no cutting, no sync.",
              )}
            </p>
            <div className="row gap-sm wrap va-copy">
              <CopyButton value={spoken} label={t("کپی متن ویس", "Copy the voice text")} />
              <span className="tiny muted">
                {t(
                  "اگر Gemini محدودیت (quota) داد، همین متن را کپی کنید و در سرویس TTS دیگری بسازید؛ متن عیناً همان چیزی است که اینجا خوانده می‌شود.",
                  "If Gemini rate-limits you, copy this text and generate it with another TTS service; it is exactly what would be read here.",
                )}
              </span>
            </div>
            {plan.missingScripts.length ? (
              <Callout tone="bad">
                {t(
                  `این باکس‌ها متن معلم (scriptFa) ندارند: ${plan.missingScripts.join("، ")}. بدون متن، Gemini چیزی برای خواندن ندارد.`,
                  `These boxes have no teacher script (scriptFa): ${plan.missingScripts.join(", ")}. Without it Gemini has nothing to read.`,
                )}
              </Callout>
            ) : null}
            <div className="ca-voices" role="group" aria-label={t("جنس و صدای مدرس", "Teacher gender and voice")}>
              <p className="tiny muted">
                {t(
                  `پیش از فرستادن درخواست، جنس صدا را انتخاب کنید. پیشنهاد جیسون: ${voices.teacher?.gender === "man" ? "مرد" : voices.teacher?.gender === "woman" ? "زن" : "تعیین نشده"}.`,
                  `Choose the voice gender before the request is sent. JSON suggestion: ${voices.teacher?.gender ?? "not set"}.`,
                )}
              </p>
              <div className="ca-voice-row">
                <b className="ca-voice-role">{voices.teacher?.nameFa || t("مدرس", "Teacher")}</b>
                <div className="row gap-sm" role="radiogroup" aria-label={t("جنس صدا", "Voice gender")}>
                  {(["woman", "man"] as const).map((option) => (
                    <Button
                      key={option}
                      size="sm"
                      variant={gender === option ? "primary" : "default"}
                      disabled={running}
                      onClick={() => void choose(voice && voiceGender(voice) === option ? voice : voicesOf(option)[0])}
                    >
                      {option === "woman" ? t("زن", "Woman") : t("مرد", "Man")}
                      {voices.teacher?.gender === option ? ` · ${t("پیشنهاد جیسون", "JSON")}` : ""}
                    </Button>
                  ))}
                </div>
                {gender ? (
                  <select
                    className="input select"
                    value={voice ?? ""}
                    disabled={running}
                    aria-label={t("صدا", "Voice")}
                    onChange={(event) => void choose(event.target.value as TtsVoiceName)}
                  >
                    {voicesOf(gender).map((name) => (
                      <option key={name} value={name}>
                        {voiceLabel(name, lang)}
                      </option>
                    ))}
                  </select>
                ) : null}
                {voice ? <VoicePreview voice={voice} disabled={running} /> : null}
              </div>
            </div>
            {plan.replaces ? (
              <Callout tone="warn">
                {t(
                  "ویس فعلی جایگزین می‌شود؛ همهٔ باکس‌ها از این به بعد همین یک ویس جدید را می‌شنوند.",
                  "The current take is replaced; from now on every box hears this one new take.",
                )}
              </Callout>
            ) : null}
          </>
        ) : null}
        {running && progress ? (
          <div className="stack">
            <Progress value={progress.done} max={Math.max(1, progress.total)} />
            <span className="tiny">{phaseText(progress, t)}</span>
          </div>
        ) : null}
        {done ? <Callout tone="ok">{done}</Callout> : null}
        {error ? <Callout tone="bad">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                                */
/* ------------------------------------------------------------------ */

export function VoicesAudioPanel({
  projectId,
  voices,
  state,
  setState,
  beforeServer,
}: {
  projectId: string;
  voices: SongVoices;
  state: VoicesState;
  setState: (state: VoicesState) => void;
  /** Save pending edits first (the main process reads the voices from the project). */
  beforeServer: () => Promise<unknown>;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const player = useRangePlayer();
  const [busy, setBusy] = useState<string | null>(null);
  const [ttsOpen, setTtsOpen] = useState(false);
  const [recording, setRecording] = useState(false);

  const doc = state.doc;
  const take = doc.take;
  // The same take text as Gemini would get — for generating the audio elsewhere when the quota runs out.
  const spoken = useMemo(() => voicesSpokenText(voiceScriptBoxes(voices).map((box) => box.text)), [voices]);
  const staleIds = state.readiness.boxes.filter((box) => box.stale).map((box) => box.id);

  const act = async (name: string, action: () => Promise<void>): Promise<void> => {
    setBusy(name);
    try {
      await beforeServer();
      await action();
    } catch (reason) {
      toast.push(errorText(reason), "bad");
    } finally {
      setBusy(null);
    }
  };
  const importTake = (dropped?: File): Promise<void> =>
    act("import", async () => {
      const next = await api.voices.importTake(projectId, dropped);
      if (next) setState(next);
    });
  const removeTake = (): Promise<void> =>
    act("remove", async () => {
      if (!window.confirm(t("ویس یکتیکه حذف شود؟", "Remove the single take?"))) return;
      setState(await api.voices.removeTake(projectId));
    });
  const recordFor = (): void => {
    player.stop();
    setRecording(true);
  };
  const saveSheet = (): Promise<void> =>
    act("sheet", async () => {
      const path = await api.voices.saveSheet(projectId);
      if (path) toast.push(t(`برگهٔ ضبط ذخیره شد: ${path}`, `Recording sheet saved: ${path}`), "ok");
    });

  const takeOrigin = take
    ? take.origin === "tts"
      ? `Gemini · ${take.voice ? voiceLabel(take.voice, "fa") : ""}`
      : take.origin === "record"
        ? t("ضبط در استودیو", "Recorded in the Studio")
        : take.label
    : null;

  return (
    <div className="stack voices-audio">
      <section className="panel">
        <div className="panel-body stack">
          <div className="row between wrap gap-sm">
            <h3 className="ve-title">{t("یک ویس برای همهٔ باکس‌ها", "One take for every box")}</h3>
            <Badge tone={take ? "ok" : "warn"}>
              {take ? t("ویس دارد", "has a take") : t("بدون ویس", "no take")} · {formatDuration(state.readiness.totalMs)}
            </Badge>
          </div>
          <p className="tiny muted">
            {t(
              "این ویس همهٔ باکس‌ها را پشت سر هم و در یک برداشت می‌خواند؛ بین دو باکس با جملهٔ انتقالی می‌رود سراغ باکس بعدی. نه فایل جدا برای باکسی لازم است، نه مرز، نه برش و نه سینک. باکس‌ها فقط متن و سؤال‌هایشان را دارند.",
              "This take narrates every box in order, in one go; between boxes a transition phrase moves on to the next one. No per-box file, no boundaries, no cutting, no sync. The boxes only carry their text and questions.",
            )}
          </p>
          <div className="row gap-sm wrap">
            <Button size="sm" variant="primary" icon={Wand2} disabled={!!busy} onClick={() => setTtsOpen(true)}>
              {t("ساخت با Gemini (یک درخواست)", "Generate with Gemini (one request)")}
            </Button>
            <Button size="sm" icon={Mic} disabled={!!busy} onClick={recordFor}>
              {take ? t("ضبط دوباره", "Record again") : t("ضبط با میکروفون", "Record with the microphone")}
            </Button>
            <Button size="sm" icon={FileAudio} disabled={!!busy} onClick={() => void importTake()}>
              {take ? t("جایگزینی با فایل", "Replace with a file") : t("وارد کردن فایل", "Import a file")}
            </Button>
            <Button size="sm" icon={FileText} disabled={!!busy} onClick={() => void saveSheet()}>
              {t("برگهٔ ضبط (.txt)", "Recording sheet (.txt)")}
            </Button>
            <CopyButton value={spoken} label={t("کپی متن ویس", "Copy the voice text")} />
          </div>
          {take ? (
            <div className="row between wrap gap-sm va-source">
              <span>
                <b>{takeOrigin}</b>{" "}
                <span className="tiny">
                  {formatDuration(take.durationMs)} · {formatBytes(take.bytes)}
                </span>
              </span>
              <div className="row gap-sm">
                {state.urls.take ? (
                  <Button
                    size="sm"
                    icon={player.playing === "take" ? Square : Play}
                    onClick={() => (player.playing === "take" ? player.stop() : player.play("take", state.urls.take!))}
                  >
                    {player.playing === "take" ? t("توقف", "Stop") : t("پخش ویس", "Play the take")}
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" icon={Trash2} disabled={!!busy} onClick={() => void removeTake()} title={t("حذف ویس", "Remove the take")} />
              </div>
            </div>
          ) : (
            <DropZone kind="audio" disabled={!!busy} onFile={(dropped) => void importTake(dropped)} label={t("رها کنید تا ویس یکتیکه شود", "Drop to use as the single take")} className="va-drop">
              <p className="muted tiny">{t("هنوز ویسی نیست؛ بسازید، ضبط کنید یا فایل مدرس را وارد کنید.", "No take yet; generate, record, or import the teacher's file.")}</p>
            </DropZone>
          )}
          {take?.suspectShort ? (
            <Callout tone="warn">
              {t(
                "پاسخ Gemini خیلی کوتاه‌تر از متن بود؛ احتمالاً آخر ویس بریده شده. آخر ویس را تا انتها گوش کنید و اگر ناقص بود دوباره بسازید.",
                "The Gemini reply was far shorter than the text; the end of the take is probably cut off. Listen to the end and generate again if it is incomplete.",
              )}
            </Callout>
          ) : null}
          {staleIds.length ? (
            <Callout tone="warn">
              {t(
                `متن ${staleIds.join("، ")} بعد از ساخت این ویس عوض شده؛ ویس با متن نمی‌خواند. دوباره بسازید یا متن را برگردانید.`,
                `The script of ${staleIds.join(", ")} changed after this take was made; the take no longer matches the text. Generate again or revert the text.`,
              )}
            </Callout>
          ) : null}
        </div>
      </section>

      <VoiceRecorder projectId={projectId} voices={voices} open={recording} replaces={!!take} onClose={() => setRecording(false)} onSaved={setState} beforeServer={beforeServer} />
      <VoicesTtsDialog open={ttsOpen} onClose={() => setTtsOpen(false)} projectId={projectId} voices={voices} setState={setState} beforeServer={beforeServer} />
    </div>
  );
}
