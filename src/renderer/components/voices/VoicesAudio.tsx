import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, FileAudio, FileText, Mic, Minus, Play, Plus, Scissors, Square, Trash2, Upload, Wand2, Waves } from "lucide-react";
import { energyEnvelope } from "@shared/autoSync";
import { estimateBoxMs, formatDuration, type SongVoices } from "@shared/songVoices";
import { voiceGender, voicesOf, type TtsProgressEvent, type TtsVoiceName, type VoicesTtsPlan } from "@shared/tts";
import type { AutoSyncModelId, AutoSyncProgressEvent, AutoSyncStatus, VoiceBoundInput } from "@shared/types";
import { boundProblems, padBounds, VOICE_LOW_CONFIDENCE, voiceBoundsFromEnvelope, type VoiceBound, type VoicesState } from "@shared/voicesStore";
import { api } from "../../api";
import { decodeForWhisper, decodeMono, WHISPER_SAMPLE_RATE } from "../../autoSyncAudio";
import { formatBytes, formatMs } from "../../format";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import { phaseText, voiceLabel, VoicePreview } from "../Tts";
import type { RecordTarget } from "@shared/voiceRecording";
import { DropZone } from "../DropZone";
import { Badge, Button, Callout, Modal, Progress, useToast } from "../ui";
import { VoiceRecorder } from "./VoiceRecorder";

/**
 * Voices audio (voices guide §8). The pack always gets one file per box.
 * Two ways in:
 *  (a) upload, drop or record (1.0.49) a voice for each box;
 *  (b) one recording of all boxes (one Gemini request or one teacher
 *      recording read with a two-second pause between boxes), whose box
 *      boundaries come from the pauses or Whisper and are adjusted by hand,
 *      then cut into the box files.
 */

/** Cut rate: the Studio's speech MP3s are mono 24 kHz. */
const CUT_SAMPLE_RATE = 24000;

/** Plays one range of a recording (or a whole file); one at a time. */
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
          `ساخته شد: ${formatMs(result.durationMs)}، ${formatBytes(result.bytes)}، ${result.requests} درخواست (${result.cached} از حافظه). ${result.boxes} باکس فایل جدا گرفت${result.lowConfidence ? `؛ مرز ${result.lowConfidence} باکس حدسی است (مکث دوثانیه‌ای روشن پیدا نشد)؛ گوش کنید یا Whisper بزنید` : ""}.${result.suspectShort ? " هشدار: صدا خیلی کوتاه‌تر از متن است؛ احتمالاً Gemini وسط کار قطع کرده. باکس آخر را گوش کنید." : ""}`,
          `Done: ${formatMs(result.durationMs)}, ${formatBytes(result.bytes)}, ${result.requests} request(s) (${result.cached} cached). ${result.boxes} box(es) got their own file${result.lowConfidence ? `; the boundary of ${result.lowConfidence} box(es) is a guess (no clear two-second pause); listen or run Whisper` : ""}.${result.suspectShort ? " Warning: the audio is far shorter than the text; Gemini probably stopped early. Listen to the last box." : ""}`,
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
      title={t("ساخت صدای همهٔ باکس‌ها با Gemini", "Generate every box voice with Gemini")}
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
                "متن همهٔ باکس‌ها (scriptFa) با یک مکث دوثانیه‌ای بینشان در یک درخواست به Gemini می‌رود و یک فایل برمی‌گردد. استودیو همان‌جا آن را سر مکث‌ها به فایل جدای هر باکس می‌بُرد؛ مرزها را بعداً می‌شود با Whisper یا دستی دقیق کرد و دوباره برید.",
                "Every box script (scriptFa), with a two-second pause between boxes, goes to Gemini in one request and one file comes back. The Studio cuts it at the pauses into one file per box right away; the boundaries can then be refined with Whisper or by hand and cut again.",
              )}
            </p>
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
                  "فایل یکجای فعلی، مرزهایش و صدای همهٔ باکس‌ها جایگزین می‌شوند؛ حتی فایل‌هایی که برای یک باکس جدا بارگذاری کرده‌اید. اگر صدای باکسی را می‌خواهید نگه دارید، بعد از ساخت دوباره همان را برایش بارگذاری کنید.",
                  "The current single recording, its boundaries and the voice of every box are replaced, also files uploaded for a single box. To keep a box's own file, upload it again after generating.",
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

function sourceLabel(source: VoiceBound["source"], t: (fa: string, en: string) => string): string {
  return source === "tts" ? "Gemini" : source === "silence" ? t("مکث", "pause") : source === "whisper" ? "Whisper" : t("دستی", "manual");
}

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
  const [recording, setRecording] = useState<RecordTarget | null>(null);
  const [syncStatus, setSyncStatus] = useState<AutoSyncStatus | null>(null);
  const [syncProgress, setSyncProgress] = useState<AutoSyncProgressEvent | null>(null);

  useEffect(() => {
    void api.autoSync
      .status()
      .then(setSyncStatus)
      .catch(() => undefined);
    return api.autoSync.onProgress((event) => setSyncProgress(event));
  }, []);

  const doc = state.doc;
  const source = doc.source;
  const ids = useMemo(() => voices.boxes.map((box) => box.id), [voices.boxes]);
  // Boxes with their own uploaded or recorded file are left alone by the cut unless the operator says otherwise.
  const uploaded = ids.filter((id) => doc.files[id]?.origin === "upload" || doc.files[id]?.origin === "record");
  const cutIds = uploaded.length === ids.length ? ids : ids.filter((id) => !uploaded.includes(id));
  const problems = source ? boundProblems(cutIds, doc.bounds, source.durationMs) : [];
  const statusById = useMemo(() => new Map(state.readiness.boxes.map((box) => [box.id, box])), [state.readiness.boxes]);
  const model =
    syncStatus?.models.find((candidate) => candidate.downloaded && candidate.recommended) ??
    syncStatus?.models.find((candidate) => candidate.downloaded) ??
    null;
  const missingScripts = voices.boxes.filter((box) => !box.scriptFa?.trim()).map((box) => box.id);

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
  const sourceBytes = async (): Promise<ArrayBuffer> => {
    if (!state.urls.source) throw new Error(t("اول فایل یکجا را بسازید یا وارد کنید.", "Generate or import the single recording first."));
    return (await fetch(state.urls.source)).arrayBuffer();
  };

  const save = async (entries: VoiceBoundInput[], overwrite: boolean): Promise<{ applied: number; kept: number }> => {
    const saved = await api.voices.saveBounds(projectId, entries, overwrite);
    setState(saved.state);
    return saved;
  };

  const whisper = (): Promise<void> =>
    act("whisper", async () => {
      if (!source) return;
      if (missingScripts.length)
        throw new Error(
          t(
            `Whisper متن هر باکس را لازم دارد؛ scriptFa ندارند: ${missingScripts.join("، ")}`,
            `Whisper needs every box script; missing: ${missingScripts.join(", ")}`,
          ),
        );
      if (!model) throw new Error(t("اول از تب تایم‌لاین یک مدل Whisper دانلود کنید.", "Download a Whisper model first (Timeline tab)."));
      setSyncProgress({ phase: "prepare", percent: 0 });
      const { pcm } = await decodeForWhisper(await sourceBytes());
      const result = await api.autoSync.run(projectId, {
        pcm: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
        sampleRate: WHISPER_SAMPLE_RATE,
        modelId: model.id as AutoSyncModelId,
        target: "voices",
      });
      const confidence = new Map(result.lines.map((line) => [line.lineId, line.confidence]));
      const padded = padBounds(
        result.lines.map((line) => ({ id: line.lineId, startMs: line.startMs, endMs: line.endMs })),
        source.durationMs,
      );
      const saved = await save(
        padded.map((entry) => ({
          boxId: entry.id,
          startMs: entry.startMs,
          endMs: entry.endMs,
          source: "whisper" as const,
          confidence: confidence.get(entry.id),
        })),
        false,
      );
      toast.push(
        t(
          `Whisper: مرز ${saved.applied} باکس آمد، ${saved.kept} مرز تأییدشده دست نخورد. حالا گوش کنید و «برش» بزنید.`,
          `Whisper: ${saved.applied} box boundary(ies) set, ${saved.kept} confirmed kept. Listen, then cut.`,
        ),
        "ok",
      );
    }).finally(() => setSyncProgress(null));

  const silence = (): Promise<void> =>
    act("silence", async () => {
      if (!source) return;
      const { pcm, durationMs } = await decodeForWhisper(await sourceBytes());
      const envelope = energyEnvelope(pcm, WHISPER_SAMPLE_RATE);
      const weights = voices.boxes.map((box) => Math.max(1, estimateBoxMs(box)));
      const bounds = voiceBoundsFromEnvelope(ids, envelope, weights, durationMs);
      const saved = await save(bounds, false);
      const guessed = bounds.filter((bound) => (bound.confidence ?? 0) < VOICE_LOW_CONFIDENCE).length;
      toast.push(
        t(
          `مرز ${saved.applied} باکس از مکث‌ها آمد${guessed ? `؛ ${guessed} مرز حدسی است (زرد)` : ""}${saved.kept ? `؛ ${saved.kept} مرز تأییدشده دست نخورد` : ""}.`,
          `${saved.applied} boundary(ies) from the pauses${guessed ? `; ${guessed} guessed (yellow)` : ""}${saved.kept ? `; ${saved.kept} confirmed kept` : ""}.`,
        ),
        guessed ? "info" : "ok",
      );
    });

  const nudge = (boxId: string, edge: "startMs" | "endMs", delta: number): Promise<void> =>
    act(`nudge-${boxId}`, async () => {
      const bound = doc.bounds[boxId];
      if (!bound || !source) return;
      const next = { ...bound, [edge]: Math.min(source.durationMs, Math.max(0, bound[edge] + delta)) };
      if (next.endMs - next.startMs < 500) return;
      await save([{ boxId, startMs: next.startMs, endMs: next.endMs, source: "manual", confirmed: true }], true);
    });

  const setEdge = (boxId: string, edge: "startMs" | "endMs", seconds: string): Promise<void> =>
    act(`edge-${boxId}`, async () => {
      const value = Math.round(Number(seconds.replace(",", ".")) * 1000);
      const bound = doc.bounds[boxId] ?? { startMs: 0, endMs: source?.durationMs ?? 0, source: "manual" as const };
      if (!Number.isFinite(value) || value < 0) return;
      const next = { ...bound, [edge]: value };
      if (next.endMs <= next.startMs) throw new Error(t("پایان باید بعد از شروع باشد.", "The end must be after the start."));
      await save([{ boxId, startMs: next.startMs, endMs: next.endMs, source: "manual", confirmed: true }], true);
    });

  const confirmAll = (): Promise<void> =>
    act("confirm", async () => {
      const entries = ids
        .map((id) => ({ id, bound: doc.bounds[id] }))
        .filter((entry): entry is { id: string; bound: VoiceBound } => !!entry.bound)
        .map(({ id, bound }) => ({
          boxId: id,
          startMs: bound.startMs,
          endMs: bound.endMs,
          source: bound.source,
          confidence: bound.confidence,
          confirmed: true,
        }));
      if (entries.length) await save(entries, true);
    });

  const cut = (): Promise<void> =>
    act("cut", async () => {
      if (!source) return;
      let targets = cutIds;
      if (uploaded.length && uploaded.length < ids.length) {
        const all = window.confirm(
          t(
            `${uploaded.join("، ")} فایل جدای خودش را دارد. آن‌ها هم از فایل یکجا بریده و جایگزین شوند؟ «لغو» = فقط بقیهٔ باکس‌ها.`,
            `${uploaded.join(", ")} already have their own uploaded file. Replace them with the cut too? Cancel = only the other boxes.`,
          ),
        );
        if (all) targets = ids;
      }
      const targetProblems = boundProblems(targets, doc.bounds, source.durationMs);
      if (targetProblems.length) throw new Error(targetProblems.join(" · "));
      const { pcm } = await decodeMono(await sourceBytes(), CUT_SAMPLE_RATE);
      const perMs = CUT_SAMPLE_RATE / 1000;
      const slices = targets.map((boxId) => {
        const bound = doc.bounds[boxId];
        const slice = pcm.slice(Math.floor(bound.startMs * perMs), Math.min(pcm.length, Math.ceil(bound.endMs * perMs)));
        return { boxId, pcm: new Uint8Array(slice.buffer, slice.byteOffset, slice.byteLength) };
      });
      setState(await api.voices.cut(projectId, { sampleRate: CUT_SAMPLE_RATE, slices }));
      toast.push(t(`${slices.length} باکس فایل جدای خودش را گرفت.`, `${slices.length} box(es) got their own file.`), "ok");
    });

  const uploadBox = (boxId: string, dropped?: File): Promise<void> =>
    act(`upload-${boxId}`, async () => {
      const next = await api.voices.importBox(projectId, boxId, dropped);
      if (next) setState(next);
    });
  const recordFor = (target: RecordTarget): void => {
    player.stop();
    setRecording(target);
  };
  const removeBox = (boxId: string): Promise<void> =>
    act(`remove-${boxId}`, async () => {
      if (!window.confirm(t(`صدای ${boxId} حذف شود؟`, `Remove the voice of ${boxId}?`))) return;
      setState(await api.voices.removeBox(projectId, boxId));
    });
  const importSource = (dropped?: File): Promise<void> =>
    act("source", async () => {
      const next = await api.voices.importSource(projectId, dropped);
      if (next) setState(next);
    });
  const removeSource = (): Promise<void> =>
    act("remove-source", async () => {
      if (
        !window.confirm(
          t("فایل یکجا و مرزهایش حذف شود؟ فایل‌های بریده‌شدهٔ باکس‌ها می‌مانند.", "Remove the single recording and its boundaries? The cut box files stay."),
        )
      )
        return;
      setState(await api.voices.removeSource(projectId));
    });
  const saveSheet = (): Promise<void> =>
    act("sheet", async () => {
      const path = await api.voices.saveSheet(projectId);
      if (path) toast.push(t(`برگهٔ ضبط ذخیره شد: ${path}`, `Recording sheet saved: ${path}`), "ok");
    });

  return (
    <div className="stack voices-audio">
      <section className="panel">
        <div className="panel-body stack">
          <div className="row between wrap gap-sm">
            <h3 className="ve-title">{t("صدای هر باکس (همان چیزی که در بسته می‌رود)", "Voice of each box (what goes into the pack)")}</h3>
            <Badge tone={state.readiness.boxes.every((box) => box.file) ? "ok" : "warn"}>
              {state.readiness.boxes.filter((box) => box.file).length}/{voices.boxes.length} · {formatDuration(state.readiness.totalMs)}
            </Badge>
          </div>
          <p className="tiny muted">
            {t(
              "راه الف: برای هر باکس همین‌جا با میکروفون ضبط کنید، یا فایلش (mp3، m4a یا wav) را بارگذاری کنید یا روی ردیف باکس بکشید و رها کنید. راه ب: پایین‌تر یک فایل یکجا بسازید، ضبط یا وارد کنید و ببُرید. هر دو راه آخرش همین فهرست را پر می‌کنند.",
              "Way A: record each box right here with the microphone, or upload its file (mp3, m4a or wav) or drop it on the box row. Way B: generate, record or import one recording below and cut it. Both end up filling this list.",
            )}
          </p>
          <div className="va-list">
            {voices.boxes.map((box, index) => {
              const status = statusById.get(box.id);
              const file = status?.file ?? null;
              const url = state.urls.files[box.id];
              const key = `file-${box.id}`;
              const ms = file?.durationMs ?? 0;
              return (
                <DropZone
                  key={box.id}
                  kind="audio"
                  disabled={!!busy}
                  onFile={(dropped) => void uploadBox(box.id, dropped)}
                  label={
                    file
                      ? t(`رها کنید تا صدای ${box.id} جایگزین شود`, `Drop to replace the voice of ${box.id}`)
                      : t(`رها کنید تا صدای ${box.id} شود`, `Drop to use as the voice of ${box.id}`)
                  }
                  className="va-drop"
                >
                  <div className={`va-row${file ? " has-file" : ""}`}>
                    <span className="ve-num">{index + 1}</span>
                    <div className="va-main">
                      <strong dir="rtl">{box.titleFa || box.id}</strong>
                      <span className="tiny">
                        {file ? (
                          <>
                            {formatDuration(ms)} · {formatBytes(file.bytes)} ·{" "}
                            {file.origin === "cut"
                              ? t("بریده از فایل یکجا", "cut from the recording")
                              : file.origin === "record"
                                ? t("ضبط در استودیو", "recorded in the Studio")
                                : file.label}
                          </>
                        ) : (
                          t(`صدا ندارد · متن ≈ ${formatDuration(estimateBoxMs(box))}`, `no voice · script ≈ ${formatDuration(estimateBoxMs(box))}`)
                        )}
                      </span>
                      <span className="row gap-sm wrap">
                        {file && (ms < 60_000 || ms > 240_000) ? <Badge tone="warn">{t("طول خارج از ۱ تا ۴ دقیقه", "outside 1–4 min")}</Badge> : null}
                        {status?.stale ? <Badge tone="warn">{t("متن بعد از ساخت صدا عوض شده", "script changed after the voice")}</Badge> : null}
                        {status?.recut ? <Badge tone="warn">{t("مرز عوض شده؛ دوباره ببُرید", "boundary changed; cut again")}</Badge> : null}
                      </span>
                    </div>
                    <div className="row gap-sm">
                      {url ? (
                        <Button
                          size="sm"
                          icon={player.playing === key ? Square : Play}
                          onClick={() => (player.playing === key ? player.stop() : player.play(key, url))}
                        >
                          {player.playing === key ? t("توقف", "Stop") : t("پخش", "Play")}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        icon={Mic}
                        disabled={!!busy}
                        onClick={() => recordFor({ kind: "box", boxId: box.id })}
                        title={file ? t("ضبط دوباره با میکروفون", "Record again with the microphone") : t("ضبط با میکروفون", "Record with the microphone")}
                      >
                        {file ? t("ضبط دوباره", "Re-record") : t("ضبط", "Record")}
                      </Button>
                      <Button size="sm" icon={Upload} disabled={!!busy} onClick={() => void uploadBox(box.id)}>
                        {file ? t("جایگزینی", "Replace") : t("بارگذاری", "Upload")}
                      </Button>
                      {file ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Trash2}
                          disabled={!!busy}
                          onClick={() => void removeBox(box.id)}
                          title={t("حذف صدا", "Remove voice")}
                        />
                      ) : null}
                    </div>
                  </div>
                </DropZone>
              );
            })}
          </div>
        </div>
      </section>

      <DropZone
        kind="audio"
        disabled={!!busy}
        onFile={(dropped) => void importSource(dropped)}
        label={
          source
            ? t("رها کنید تا فایل یکجا جایگزین شود", "Drop to replace the single recording")
            : t("رها کنید تا فایل یکجای همهٔ باکس‌ها شود", "Drop to use as the recording of every box")
        }
      >
        <section className="panel">
          <div className="panel-body stack">
            <div className="row between wrap gap-sm">
              <h3 className="ve-title">{t("راه ب: یک فایل یکجا برای همهٔ باکس‌ها", "Way B: one recording for every box")}</h3>
              <div className="row gap-sm wrap">
                <Button size="sm" variant="primary" icon={Wand2} disabled={!!busy} onClick={() => setTtsOpen(true)}>
                  {t("ساخت با Gemini (یک درخواست)", "Generate with Gemini (one request)")}
                </Button>
                <Button size="sm" icon={Mic} disabled={!!busy} onClick={() => recordFor({ kind: "source" })}>
                  {source ? t("ضبط دوباره یکجا", "Record again in one take") : t("ضبط یکجا با میکروفون", "Record in one take")}
                </Button>
                <Button size="sm" icon={FileAudio} disabled={!!busy} onClick={() => void importSource()}>
                  {source ? t("جایگزینی با ضبط مدرس", "Replace with a teacher recording") : t("وارد کردن ضبط مدرس", "Import a teacher recording")}
                </Button>
                <Button size="sm" icon={FileText} disabled={!!busy} onClick={() => void saveSheet()}>
                  {t("برگهٔ ضبط (.txt)", "Recording sheet (.txt)")}
                </Button>
              </div>
            </div>
            <p className="tiny muted">
              {t(
                "مدرس متن باکس‌ها را به ترتیب از روی برگهٔ ضبط می‌خواند و بین هر دو باکس حدود دو ثانیه مکث می‌کند. برای مرزها فقط شروع و پایان هر باکس لازم است: «از مکث‌ها» سریع است؛ Whisper با متن باکس‌ها دقیق‌تر است؛ بعد گوش کنید، اگر لازم بود جابه‌جا کنید و «برش» بزنید.",
                "The teacher reads the box scripts in order from the recording sheet with about two seconds of pause between boxes. Only each box's start and end are needed: “From pauses” is quick; Whisper with the scripts is more precise; then listen, adjust if needed and cut.",
              )}
            </p>
            {source ? (
              <>
                <div className="row between wrap gap-sm va-source">
                  <span>
                    <b>
                      {source.origin === "tts"
                        ? `Gemini · ${source.voice ? voiceLabel(source.voice, "fa") : ""}`
                        : source.origin === "record"
                          ? t("ضبط در استودیو", "Recorded in the Studio")
                          : source.label}
                    </b>{" "}
                    <span className="tiny">
                      {formatDuration(source.durationMs)} · {formatBytes(source.bytes)}
                    </span>
                  </span>
                  <div className="row gap-sm">
                    {state.urls.source ? (
                      <Button
                        size="sm"
                        icon={player.playing === "source" ? Square : Play}
                        onClick={() => (player.playing === "source" ? player.stop() : player.play("source", state.urls.source!))}
                      >
                        {t("پخش کل", "Play all")}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={Trash2}
                      disabled={!!busy}
                      onClick={() => void removeSource()}
                      title={t("حذف فایل یکجا", "Remove the recording")}
                    />
                  </div>
                </div>
                {source.suspectShort ? (
                  <Callout tone="warn">
                    {t(
                      "پاسخ Gemini خیلی کوتاه‌تر از متن بود؛ احتمالاً آخر صدا بریده شده. باکس آخر را تا انتها گوش کنید و اگر ناقص بود دوباره بسازید.",
                      "The Gemini reply was far shorter than the text; the end is probably cut off. Listen to the last box to the end and generate again if it is incomplete.",
                    )}
                  </Callout>
                ) : null}
                <div className="row gap-sm wrap">
                  <Button size="sm" icon={Waves} disabled={!!busy} onClick={() => void silence()}>
                    {t("مرز از مکث‌ها", "Boundaries from pauses")}
                  </Button>
                  <Button
                    size="sm"
                    icon={Wand2}
                    disabled={!!busy || !model}
                    onClick={() => void whisper()}
                    title={model ? undefined : t("مدل Whisper دانلود نشده", "No Whisper model downloaded")}
                  >
                    {t("مرز با Whisper", "Boundaries with Whisper")}
                  </Button>
                  <Button size="sm" icon={Check} disabled={!!busy || !Object.keys(doc.bounds).length} onClick={() => void confirmAll()}>
                    {t("تأیید همه", "Confirm all")}
                  </Button>
                  <Button size="sm" variant="primary" icon={Scissors} disabled={!!busy || problems.length > 0} onClick={() => void cut()}>
                    {t("برش به فایل باکس‌ها", "Cut into box files")}
                  </Button>
                </div>
                {busy === "whisper" && syncProgress ? (
                  <div className="stack">
                    <Progress value={syncProgress.percent ?? 0} max={100} />
                    <span className="tiny">Whisper · {syncProgress.phase}</span>
                  </div>
                ) : null}
                <table className="va-bounds">
                  <thead>
                    <tr>
                      <th>{t("باکس", "Box")}</th>
                      <th>{t("شروع (ثانیه)", "Start (s)")}</th>
                      <th>{t("پایان (ثانیه)", "End (s)")}</th>
                      <th>{t("طول", "Length")}</th>
                      <th>{t("منبع", "Source")}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {voices.boxes.map((box, index) => {
                      const bound = doc.bounds[box.id];
                      const low = !!bound && !bound.confirmed && bound.source !== "manual" && (bound.confidence ?? 1) < VOICE_LOW_CONFIDENCE;
                      const key = `range-${box.id}`;
                      return (
                        <tr key={box.id} className={low ? "is-low" : bound?.confirmed ? "is-ok" : ""}>
                          <td>
                            <span className="ve-num">{index + 1}</span> <span dir="rtl">{box.titleFa || box.id}</span>
                          </td>
                          {(["startMs", "endMs"] as const).map((edge) => (
                            <td key={edge}>
                              <div className="row gap-sm va-edge">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={Minus}
                                  disabled={!bound || !!busy}
                                  onClick={() => void nudge(box.id, edge, -250)}
                                  title="−0.25 s"
                                />
                                <input
                                  className="input mono"
                                  key={`${box.id}-${edge}-${bound?.[edge] ?? "none"}`}
                                  defaultValue={bound ? (bound[edge] / 1000).toFixed(2) : ""}
                                  onBlur={(event) => {
                                    const text = event.target.value.trim();
                                    if (text && (!bound || Math.abs(Number(text) * 1000 - bound[edge]) > 5)) void setEdge(box.id, edge, text);
                                  }}
                                  aria-label={edge === "startMs" ? t("شروع", "Start") : t("پایان", "End")}
                                />
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  icon={Plus}
                                  disabled={!bound || !!busy}
                                  onClick={() => void nudge(box.id, edge, 250)}
                                  title="+0.25 s"
                                />
                              </div>
                            </td>
                          ))}
                          <td className="mono">{bound ? formatDuration(bound.endMs - bound.startMs) : "—"}</td>
                          <td>
                            {bound ? (
                              <span className="tiny">
                                {sourceLabel(bound.source, t)}
                                {bound.confidence !== undefined && bound.source !== "manual" ? ` ${Math.round(bound.confidence * 100)}%` : ""}
                                {bound.confirmed ? ` · ${t("تأیید", "ok")}` : ""}
                              </span>
                            ) : (
                              <span className="tiny">—</span>
                            )}
                          </td>
                          <td>
                            {bound && state.urls.source ? (
                              <div className="row gap-sm">
                                <Button
                                  size="sm"
                                  icon={player.playing === key ? Square : Play}
                                  onClick={() => (player.playing === key ? player.stop() : player.play(key, state.urls.source!, bound.startMs, bound.endMs))}
                                  title={t("پخش این باکس", "Play this box")}
                                />
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => player.play(`${key}-end`, state.urls.source!, Math.max(bound.startMs, bound.endMs - 4000), bound.endMs)}
                                  title={t("۴ ثانیهٔ آخر", "Last 4 seconds")}
                                >
                                  {t("انتها", "End")}
                                </Button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {problems.length ? (
                  <Callout tone="warn">
                    {t("پیش از برش درست کنید:", "Fix before cutting:")} <span dir="ltr">{problems.join(" · ")}</span>
                  </Callout>
                ) : null}
              </>
            ) : (
              <p className="muted">{t("هنوز فایل یکجا نیست.", "No single recording yet.")}</p>
            )}
          </div>
        </section>
      </DropZone>

      <VoiceRecorder
        projectId={projectId}
        voices={voices}
        target={recording}
        replaces={recording ? (recording.kind === "source" ? !!source : !!doc.files[recording.boxId]) : false}
        onClose={() => setRecording(null)}
        onSaved={setState}
        beforeServer={beforeServer}
      />
      <VoicesTtsDialog open={ttsOpen} onClose={() => setTtsOpen(false)} projectId={projectId} voices={voices} setState={setState} beforeServer={beforeServer} />
    </div>
  );
}
