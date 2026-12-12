import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, FileAudio, Minus, Play, Plus, RefreshCcw, Square, Trash2, Wand2 } from "lucide-react";
import { CLASS_LOW_CONFIDENCE, classTrackOrder, type ClassState, type StoredClassTiming } from "@shared/classStore";
import type { ClassTrack, SongClass } from "@shared/songClass";
import {
  classVoiceForGender,
  TTS_VOICES,
  voiceGender,
  voicesOf,
  type ClassTtsPlan,
  type ClassVoiceSlot,
  type TtsProgressEvent,
  type TtsVoiceName,
} from "@shared/tts";
import type { AutoSyncModelId, AutoSyncProgressEvent, AutoSyncStatus } from "@shared/types";
import { api } from "../../api";
import { decodeForWhisper, WHISPER_SAMPLE_RATE } from "../../autoSyncAudio";
import { formatBytes, formatMs } from "../../format";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import { phaseText, voiceLabel, VoicePreview } from "../Tts";
import { Badge, Button, Callout, Modal, Progress, useToast } from "../ui";
import { TimingDot, shortText } from "./ClassFields";

/**
 * Class audio (guide §11.3–11.5): one recording per track — generated with
 * Gemini TTS or imported — then Whisper (or the TTS pause split) gives every
 * segment its start/end in the recording. Timings are stored by segment
 * text, so editing the JSON keeps the timing of unchanged segments.
 */

const TRACK_NAME: Record<ClassTrack, { fa: string; en: string }> = {
  teacher: { fa: "صدای معلم (فارسی)", en: "Teacher voice (Persian)" },
  model: { fa: "صدای نمونه (زبان مقصد)", en: "Model voice (target language)" },
};

const AUTO = "";

const SLOT_NAME: Record<ClassVoiceSlot, { fa: string; en: string }> = {
  teacher: { fa: "معلم", en: "Teacher" },
  modelA: { fa: "گوینده A", en: "Speaker A" },
  modelB: { fa: "گوینده B", en: "Speaker B" },
};

/** Plays one range of a class recording; one at a time. */
export function useClassPlayer(urls: { teacher?: string; model?: string }): {
  play: (track: ClassTrack, startMs: number, endMs: number) => void;
  stop: () => void;
  playing: string | null;
} {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopAtRef = useRef(0);
  const rafRef = useRef(0);
  const [playing, setPlaying] = useState<string | null>(null);
  const stop = (): void => {
    cancelAnimationFrame(rafRef.current);
    audioRef.current?.pause();
    setPlaying(null);
  };
  useEffect(() => () => stop(), []);
  const play = (track: ClassTrack, startMs: number, endMs: number): void => {
    const url = urls[track];
    if (!url) return;
    stop();
    if (!audioRef.current || audioRef.current.dataset.url !== url) {
      audioRef.current?.pause();
      audioRef.current = new Audio(url);
      audioRef.current.dataset.url = url;
    }
    const audio = audioRef.current;
    stopAtRef.current = endMs;
    audio.currentTime = startMs / 1000;
    setPlaying(`${track}:${startMs}`);
    const tick = (): void => {
      if (audio.paused || audio.currentTime * 1000 >= stopAtRef.current) {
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
  };
  return { play, stop, playing };
}

function TtsDialog({
  open,
  onClose,
  projectId,
  track,
  state,
  setState,
  beforeServer,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string;
  track: ClassTrack;
  state: ClassState;
  setState: (state: ClassState) => void;
  beforeServer: () => Promise<unknown>;
  onDone: () => Promise<void>;
}): React.ReactElement | null {
  const { t, lang } = useLang();
  const [plan, setPlan] = useState<ClassTtsPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<TtsProgressEvent | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** The voices this request will use, chosen in the dialog (gender first, then the voice). */
  const [chosen, setChosen] = useState<Partial<Record<ClassVoiceSlot, TtsVoiceName>>>({});
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setPlan(null);
    setError(null);
    setDone(null);
    setProgress(null);
    void beforeServer()
      .then(() => api.songClass.ttsPlan(projectId, track))
      .then((value) => {
        if (!active) return;
        setPlan(value);
        setChosen({ ...value.voices });
      })
      .catch((reason) => active && setError(errorText(reason)));
    return () => {
      active = false;
    };
  }, [open, projectId, track, beforeServer]);
  useEffect(() => (open ? api.tts.onProgress((event) => setProgress(event)) : undefined), [open]);
  if (!open) return null;
  const slots: ClassVoiceSlot[] = track === "teacher" ? ["teacher"] : plan?.twoSpeakers ? ["modelA", "modelB"] : ["modelA"];
  const ready = slots.every((slot) => !!chosen[slot]);
  /** Saved at once (so the panel and the next class use it too); the plan is re-read for the cache count. */
  const choose = async (slot: ClassVoiceSlot, voice: TtsVoiceName): Promise<void> => {
    const next = { ...chosen, [slot]: voice };
    setChosen(next);
    try {
      setState(await api.songClass.setVoices(projectId, { ...state.doc.voices, ...next }));
      const fresh = await api.songClass.ttsPlan(projectId, track);
      setPlan(fresh);
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const run = async (): Promise<void> => {
    if (!plan || !ready) return;
    setRunning(true);
    setError(null);
    try {
      const voices = Object.fromEntries(slots.map((slot) => [slot, chosen[slot]]).filter(([, voice]) => !!voice));
      const result = await api.songClass.ttsGenerate(projectId, { track, voices });
      setDone(
        t(
          `ساخته شد: ${formatMs(result.durationMs)}، ${formatBytes(result.bytes)}، ${result.requests} درخواست (${result.cached} از حافظه). ${result.timed} تکه زمان اولیه گرفت${result.lowConfidence ? `؛ ${result.lowConfidence} تکه اطمینان کم دارد` : ""}.${result.suspectShort ? " هشدار: صدا خیلی کوتاه‌تر از متن است؛ احتمالاً جمینی وسط کار قطع کرده. پیش از سینک، تکه‌های آخر را گوش کنید." : ""}`,
          `Done: ${formatMs(result.durationMs)}, ${formatBytes(result.bytes)}, ${result.requests} request(s) (${result.cached} cached). ${result.timed} segment(s) got a first timing${result.lowConfidence ? `; ${result.lowConfidence} with low confidence` : ""}.${result.suspectShort ? " Warning: the audio is far shorter than the text; Gemini probably stopped early. Listen to the last segments before syncing." : ""}`,
        ),
      );
      await onDone();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setRunning(false);
    }
  };
  return (
    <Modal
      open={open}
      title={`${t("ساخت با Gemini", "Generate with Gemini")} · ${lang === "fa" ? TRACK_NAME[track].fa : TRACK_NAME[track].en}`}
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
            <Button variant="primary" disabled={!plan || !ready || running || plan.segments === 0} onClick={() => void run()}>
              {plan?.replaces ? t("ساخت دوباره", "Generate again") : t("ساخت صدا", "Generate audio")}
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
                <b>{plan.segments}</b>
                <span>{t("تکه", "segments")}</span>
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
                "کل متن این صدا در یک درخواست به Gemini فرستاده می‌شود و یک فایل MP3 (تک‌کاناله، ۶۴ کیلوبیت) برمی‌گردد. فاصلهٔ بین تکه‌ها زمان اولیه را می‌دهد؛ بعد Whisper دقیقش می‌کند. مکث‌های «تکرار کن» در فایل نیستند؛ اپ خودش مکث می‌کند.",
                "The whole text of this track goes to Gemini in one request and comes back as one MP3 (mono, 64 kbps). The gaps between segments give a first timing; Whisper then refines it. Repeat-after-me pauses are not in the file; the app pauses by itself.",
              )}
            </p>
            <div className="ca-voices" role="group" aria-label={t("جنس و صدای هر نقش", "Gender and voice of each role")}>
              <p className="tiny muted">
                {t(
                  "پیش از فرستادن درخواست، جنس صدای هر نقش را انتخاب کنید. پیشنهاد جیسون (voices) از قبل انتخاب شده؛ با «نمونه» صدا را بشنوید (بار اول یک درخواست کوچک، بعد از حافظه).",
                  "Before the request is sent, choose the gender of each role. The JSON suggestion (voices) is preselected; use Sample to hear a voice (one small request the first time, then cached).",
                )}
              </p>
              {slots.map((slot) => {
                const voice = chosen[slot];
                const gender = voice ? voiceGender(voice) : undefined;
                const suggested = plan.genders[slot];
                return (
                  <div key={slot} className="ca-voice-row">
                    <b className="ca-voice-role">{lang === "fa" ? SLOT_NAME[slot].fa : SLOT_NAME[slot].en}</b>
                    <div className="row gap-sm" role="radiogroup" aria-label={t("جنس صدا", "Voice gender")}>
                      {(["woman", "man"] as const).map((option) => (
                        <Button
                          key={option}
                          size="sm"
                          variant={gender === option ? "primary" : "default"}
                          disabled={running}
                          aria-pressed={gender === option}
                          onClick={() => void choose(slot, classVoiceForGender(option, slot, chosen))}
                        >
                          {option === "woman" ? t("زن", "Woman") : t("مرد", "Man")}
                          {suggested === option ? ` · ${t("پیشنهاد جیسون", "JSON")}` : ""}
                        </Button>
                      ))}
                    </div>
                    {gender ? (
                      <select
                        className="input select"
                        value={voice}
                        disabled={running}
                        aria-label={t("صدا", "Voice")}
                        onChange={(event) => void choose(slot, event.target.value as TtsVoiceName)}
                      >
                        {voicesOf(gender).map((name) => (
                          <option key={name} value={name} disabled={slots.some((other) => other !== slot && chosen[other] === name)}>
                            {voiceLabel(name, lang)}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {voice ? <VoicePreview voice={voice} disabled={running} /> : null}
                  </div>
                );
              })}
            </div>
            {plan.replaces ? (
              <Callout tone="warn">
                {t(
                  "صدای فعلی این بخش جایگزین می‌شود و همهٔ زمان‌هایش (حتی تأییدشده‌ها) با زمان‌های صدای تازه عوض می‌شوند، چون روی صدای دیگری اندازه گرفته شده بودند.",
                  "The current recording is replaced and all its timings (also confirmed ones) are replaced by the new recording's, since they were measured on other audio.",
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

export function ClassAudioPanel({
  projectId,
  cls,
  state,
  timings,
  setState,
  beforeServer,
  onOpenSegment,
}: {
  projectId: string;
  cls: SongClass;
  state: ClassState;
  timings: ReadonlyMap<string, StoredClassTiming>;
  setState: (state: ClassState) => void;
  /** Save pending edits first (the main process reads the class from the project). */
  beforeServer: () => Promise<unknown>;
  onOpenSegment: (segmentId: string) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const player = useClassPlayer(state.urls);
  const [track, setTrack] = useState<ClassTrack>("teacher");
  const [ttsOpen, setTtsOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<AutoSyncStatus | null>(null);
  const [syncProgress, setSyncProgress] = useState<AutoSyncProgressEvent | null>(null);
  const [filter, setFilter] = useState<"all" | "missing" | "low" | "unconfirmed">("all");

  useEffect(() => {
    void api.autoSync
      .status()
      .then(setSyncStatus)
      .catch(() => undefined);
    return api.autoSync.onProgress((event) => setSyncProgress(event));
  }, []);

  const order = useMemo(() => classTrackOrder(cls, track), [cls, track]);
  const audio = state.doc.tracks[track];
  const report = state.readiness[track];
  const model =
    syncStatus?.models.find((candidate) => candidate.downloaded && candidate.recommended) ??
    syncStatus?.models.find((candidate) => candidate.downloaded) ??
    null;
  const recommended = syncStatus?.models.find((candidate) => candidate.recommended) ?? syncStatus?.models[0] ?? null;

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

  const reload = async (): Promise<void> => setState(await api.songClass.state(projectId));

  const whisper = (): Promise<void> =>
    act("whisper", async () => {
      const url = state.urls[track];
      if (!url) throw new Error(t("اول صدای این بخش را بسازید یا وارد کنید.", "Generate or import this track first."));
      if (!model) throw new Error(t("اول یک مدل Whisper دانلود کنید.", "Download a Whisper model first."));
      setSyncProgress({ phase: "prepare", percent: 0 });
      const bytes = await (await fetch(url)).arrayBuffer();
      const { pcm } = await decodeForWhisper(bytes);
      const result = await api.autoSync.run(projectId, {
        pcm: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
        sampleRate: WHISPER_SAMPLE_RATE,
        modelId: model.id as AutoSyncModelId,
        target: track === "teacher" ? "class-teacher" : "class-model",
      });
      // Only the class store is written; the story / lyric timings are never touched.
      const saved = await api.songClass.saveTimings(
        projectId,
        track,
        result.lines.map((line) => ({
          segmentId: line.lineId,
          startMs: line.startMs,
          endMs: line.endMs,
          source: "whisper" as const,
          confidence: line.confidence,
        })),
        false,
      );
      setState(saved.state);
      const low = result.lines.filter((line) => line.confidence < CLASS_LOW_CONFIDENCE).length;
      toast.push(
        t(
          `Whisper: ${saved.applied} تکه زمان گرفت، ${saved.kept} زمان تأییدشده دست نخورد${low ? `، ${low} تکه اطمینان کم (زرد) دارد` : ""}.`,
          `Whisper: ${saved.applied} segment(s) timed, ${saved.kept} confirmed timing(s) kept${low ? `, ${low} with low confidence (yellow)` : ""}.`,
        ),
        low ? "info" : "ok",
      );
      setSyncProgress(null);
    }).finally(() => setSyncProgress(null));

  const nudge = (segmentId: string, edge: "startMs" | "endMs", delta: number): Promise<void> =>
    act(`nudge-${segmentId}`, async () => {
      const timing = timings.get(segmentId);
      if (!timing) return;
      const next = { ...timing, [edge]: Math.max(0, timing[edge] + delta) };
      if (next.endMs <= next.startMs) return;
      const saved = await api.songClass.saveTimings(
        projectId,
        track,
        [{ segmentId, startMs: next.startMs, endMs: next.endMs, source: "manual", confirmed: true }],
        true,
      );
      setState(saved.state);
    });

  const confirm = (ids: string[]): Promise<void> =>
    act("confirm", async () => {
      const entries = ids
        .map((id) => ({ id, timing: timings.get(id) }))
        .filter((entry): entry is { id: string; timing: StoredClassTiming } => !!entry.timing)
        .map(({ id, timing }) => ({
          segmentId: id,
          startMs: timing.startMs,
          endMs: timing.endMs,
          source: timing.source,
          confidence: timing.confidence,
          confirmed: true,
        }));
      if (!entries.length) return;
      const saved = await api.songClass.saveTimings(projectId, track, entries, true);
      setState(saved.state);
    });

  const shown = order.filter((segment) => {
    const timing = timings.get(segment.id);
    if (filter === "missing") return !timing;
    if (filter === "low") return !!timing && !timing.confirmed && timing.source !== "manual" && (timing.confidence ?? 1) < CLASS_LOW_CONFIDENCE;
    if (filter === "unconfirmed") return !!timing && !timing.confirmed && timing.source !== "manual";
    return true;
  });

  const voiceSelect = (slot: ClassVoiceSlot, label: string): React.ReactElement => (
    <label className="field">
      <span className="field-label">{label}</span>
      <select
        className="input select"
        value={state.doc.voices[slot] ?? AUTO}
        onChange={(event) =>
          void act("voices", async () => setState(await api.songClass.setVoices(projectId, { ...state.doc.voices, [slot]: event.target.value || undefined })))
        }
      >
        <option value={AUTO}>{t("خودکار (ثابت برای این آهنگ)", "Automatic (fixed per song)")}</option>
        {TTS_VOICES.map((voice) => (
          <option key={voice.name} value={voice.name}>
            {voiceLabel(voice.name, lang)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="stack">
      <div className="ca-tracks">
        {(["teacher", "model"] as const).map((name) => {
          const item = state.doc.tracks[name];
          const itemReport = state.readiness[name];
          return (
            <button type="button" key={name} className={`ca-track${track === name ? " is-on" : ""}`} onClick={() => setTrack(name)}>
              <strong>{lang === "fa" ? TRACK_NAME[name].fa : TRACK_NAME[name].en}</strong>
              {item ? (
                <span className="tiny">
                  {formatMs(item.durationMs)} · {formatBytes(item.bytes)} · {item.source === "tts" ? "Gemini" : item.label}
                </span>
              ) : (
                <span className="tiny warn-text">{t("هنوز ساخته نشده", "not made yet")}</span>
              )}
              <span className="ca-track-stats">
                <Badge tone={itemReport.timed === itemReport.segments && itemReport.segments > 0 ? "ok" : "warn"}>
                  {itemReport.timed}/{itemReport.segments} {t("زمان", "timed")}
                </Badge>
                <Badge tone="muted">
                  {itemReport.confirmed} {t("تأیید", "confirmed")}
                </Badge>
                {itemReport.low ? (
                  <Badge tone="warn">
                    {itemReport.low} {t("اطمینان کم", "low")}
                  </Badge>
                ) : null}
                {itemReport.stale ? <Badge tone="bad">{t("متن عوض شده", "text changed")}</Badge> : null}
              </span>
            </button>
          );
        })}
      </div>

      <section className="ce-section">
        <div className="row between wrap gap-sm">
          <h4>{lang === "fa" ? TRACK_NAME[track].fa : TRACK_NAME[track].en}</h4>
          <div className="row gap-sm wrap">
            <Button size="sm" variant="primary" icon={Wand2} disabled={!!busy || order.length === 0} onClick={() => setTtsOpen(true)}>
              {audio ? t("ساخت دوباره با Gemini", "Regenerate with Gemini") : t("ساخت با Gemini", "Generate with Gemini")}
            </Button>
            <Button
              size="sm"
              icon={FileAudio}
              disabled={!!busy}
              onClick={() =>
                void act("import", async () => {
                  const next = await api.songClass.importAudio(projectId, track);
                  if (next) setState(next);
                })
              }
            >
              {t("وارد کردن فایل", "Import a file")}
            </Button>
            <Button
              size="sm"
              icon={RefreshCcw}
              disabled={!!busy || !audio || !model}
              onClick={() => void whisper()}
              title={model ? `Whisper · ${lang === "fa" ? model.labelFa : model.labelEn}` : t("مدل Whisper دانلود نشده", "No Whisper model downloaded")}
            >
              {t("سینک با Whisper", "Sync with Whisper")}
            </Button>
            {audio ? (
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                disabled={!!busy}
                onClick={() => void act("remove", async () => setState(await api.songClass.removeAudio(projectId, track)))}
              >
                {t("حذف صدا", "Remove audio")}
              </Button>
            ) : null}
          </div>
        </div>
        {!model && syncStatus ? (
          <Callout tone="info" title={t("Whisper روی این کامپیوتر", "Whisper on this computer")}>
            <div className="row between wrap gap-sm">
              <span>
                {t(
                  "برای سینک دقیق، یک بار مدل Whisper را دانلود کنید. صدا از کامپیوتر خارج نمی‌شود.",
                  "Download a Whisper model once for an exact sync. The audio never leaves the computer.",
                )}
              </span>
              {recommended ? (
                <Button
                  size="sm"
                  disabled={busy === "download"}
                  onClick={() => void act("download", async () => setSyncStatus(await api.autoSync.downloadModel(recommended.id)))}
                >
                  {t("دانلود", "Download")} {lang === "fa" ? recommended.labelFa : recommended.labelEn} ({formatBytes(recommended.bytes)})
                </Button>
              ) : null}
            </div>
          </Callout>
        ) : null}
        {busy === "whisper" && syncProgress ? (
          <div className="stack">
            <Progress value={syncProgress.percent} max={100} />
            <span className="tiny">
              {syncProgress.phase === "transcribe"
                ? t("Whisper در حال شنیدن…", "Whisper is listening…")
                : syncProgress.phase === "align"
                  ? t("تطبیق با متن…", "Matching the text…")
                  : t("آماده‌سازی…", "Preparing…")}{" "}
              {Math.round(syncProgress.percent)}%
            </span>
          </div>
        ) : null}
        {report.stale ? (
          <Callout tone="warn">
            {t(
              "متن بعضی تکه‌ها بعد از ساخت صدا عوض شده؛ آن تکه‌ها زمان ندارند. صدا را دوباره بسازید یا فقط آن تکه‌ها را با Whisper از یک فایل تازه سینک کنید.",
              "Some segment texts changed after the recording was made; those segments have no timing. Regenerate or re-sync with a new file.",
            )}
          </Callout>
        ) : null}
        <div className="form-grid">
          {track === "teacher" ? (
            voiceSelect("teacher", t("صدای معلم", "Teacher voice"))
          ) : (
            <>
              {voiceSelect("modelA", t("گوینده A", "Speaker A"))}
              {cls.segments.some((segment) => segment.track === "model" && segment.speaker === "b")
                ? voiceSelect("modelB", t("گوینده B (گفت‌وگو)", "Speaker B (dialogue)"))
                : null}
            </>
          )}
        </div>
      </section>

      <section className="ce-section">
        <div className="row between wrap gap-sm">
          <h4>{t("بازبینی زمان‌ها", "Timing review")}</h4>
          <div className="row gap-sm wrap">
            {(["all", "missing", "low", "unconfirmed"] as const).map((value) => (
              <button type="button" key={value} className={`chip${filter === value ? " chip-active" : ""}`} onClick={() => setFilter(value)}>
                {value === "all"
                  ? t("همه", "All")
                  : value === "missing"
                    ? t("بدون زمان", "Missing")
                    : value === "low"
                      ? t("اطمینان کم", "Low confidence")
                      : t("تأییدنشده", "Unconfirmed")}
              </button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              icon={Check}
              disabled={!!busy || !shown.some((segment) => timings.has(segment.id))}
              onClick={() => void confirm(shown.map((segment) => segment.id))}
            >
              {t("تأیید همهٔ موارد نمایش‌داده", "Confirm all shown")}
            </Button>
            {Object.keys(state.doc.timings[track]).length ? (
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                disabled={!!busy}
                onClick={() => void act("clear", async () => setState(await api.songClass.clearTimings(projectId, track, null)))}
              >
                {t("پاک کردن زمان‌ها", "Clear timings")}
              </Button>
            ) : null}
          </div>
        </div>
        <p className="muted tiny">
          {t(
            "ترتیب همان ترتیب ضبط است. زرد = اطمینان کم (زیر ۶۰٪). ▶ فقط همان تکه را پخش می‌کند؛ ± لبه‌ها را ۱۰۰ میلی‌ثانیه جابه‌جا می‌کند و زمان را دستی و تأییدشده می‌کند. Whisper زمان‌های تأییدشده را عوض نمی‌کند.",
            "Recording order. Yellow = low confidence (below 60%). ▶ plays just that segment; ± moves an edge by 100 ms and makes the timing manual and confirmed. Whisper never replaces confirmed timings.",
          )}
        </p>
        <div className="ca-timings">
          {shown.map((segment) => {
            const timing = timings.get(segment.id);
            const low = !!timing && !timing.confirmed && timing.source !== "manual" && (timing.confidence ?? 1) < CLASS_LOW_CONFIDENCE;
            const key = timing ? `${track}:${timing.startMs}` : "";
            return (
              <div key={segment.id} className={`ca-row${low ? " is-low" : ""}${timing ? "" : " is-missing"}`}>
                <button
                  type="button"
                  className="ca-id"
                  onClick={() => onOpenSegment(segment.id)}
                  title={t("باز کردن در فهرست تکه‌ها", "Open in the segment list")}
                >
                  {segment.id}
                </button>
                <TimingDot timing={timing} />
                <span className="ca-text" dir={track === "teacher" ? "rtl" : "ltr"}>
                  {segment.slow ? "🐢 " : ""}
                  {segment.speaker === "b" ? "B: " : ""}
                  {shortText(segment.text, 90)}
                </span>
                {timing ? (
                  <span className="ca-times" dir="ltr">
                    <button type="button" className="cf-icon" onClick={() => void nudge(segment.id, "startMs", -100)} title="-100 ms">
                      <Minus size={11} />
                    </button>
                    <span className="mono-inline">{formatMs(timing.startMs)}</span>
                    <button type="button" className="cf-icon" onClick={() => void nudge(segment.id, "startMs", 100)} title="+100 ms">
                      <Plus size={11} />
                    </button>
                    <span>→</span>
                    <button type="button" className="cf-icon" onClick={() => void nudge(segment.id, "endMs", -100)} title="-100 ms">
                      <Minus size={11} />
                    </button>
                    <span className="mono-inline">{formatMs(timing.endMs)}</span>
                    <button type="button" className="cf-icon" onClick={() => void nudge(segment.id, "endMs", 100)} title="+100 ms">
                      <Plus size={11} />
                    </button>
                  </span>
                ) : (
                  <span className="tiny warn-text">{t("بدون زمان", "no timing")}</span>
                )}
                <span className="ca-actions">
                  {timing && state.urls[track] ? (
                    <button
                      type="button"
                      className={`cf-icon${player.playing === key ? " is-on" : ""}`}
                      onClick={() => (player.playing === key ? player.stop() : player.play(track, timing.startMs, timing.endMs))}
                      title={t("پخش", "Play")}
                    >
                      {player.playing === key ? <Square size={12} /> : <Play size={12} />}
                    </button>
                  ) : null}
                  {timing && !timing.confirmed && timing.source !== "manual" ? (
                    <button type="button" className="cf-icon" onClick={() => void confirm([segment.id])} title={t("درست است، تأیید", "Correct, confirm")}>
                      <Check size={12} />
                    </button>
                  ) : null}
                  {timing ? (
                    <button
                      type="button"
                      className="cf-icon"
                      onClick={() => void act("clear-one", async () => setState(await api.songClass.clearTimings(projectId, track, [segment.id])))}
                      title={t("پاک کردن زمان", "Clear timing")}
                    >
                      <Trash2 size={12} />
                    </button>
                  ) : null}
                </span>
              </div>
            );
          })}
          {shown.length === 0 ? <p className="muted tiny">{t("موردی نیست.", "Nothing here.")}</p> : null}
        </div>
      </section>

      <TtsDialog
        open={ttsOpen}
        onClose={() => setTtsOpen(false)}
        projectId={projectId}
        track={track}
        state={state}
        setState={setState}
        beforeServer={beforeServer}
        onDone={reload}
      />
    </div>
  );
}
