import React, { useEffect, useMemo, useState } from "react";
import { AudioLines, Captions, FileX, Square, X } from "lucide-react";
import { anchorsOf, formatTimecode, KNOWN_RATES, remapDraft, timeMapDrift, type TimeMap } from "@shared/reeview";
import type { ReeviewSyncSuggestion } from "@shared/reeviewSync";
import { api } from "../api";
import { useLang } from "../i18n";
import { Badge, Button, Callout, Progress, useToast } from "../components/ui";
import type { ReeviewApi } from "./useReeview";

/**
 * «همگام‌سازی خودکار با صدای فیلم» (1.0.58). The studio listens to the
 * film's original audio track (ffmpeg, the dialogue band of the centre
 * channel), finds where the subtitle's sentences are really spoken and
 * proposes a map: one speed + offset when the whole film slips evenly
 * (another frame rate), a piecewise map when it does not (a cut, another
 * edit). The operator sees the drift on a chart and applies it as one undo
 * step; hand-placed cards (📌) stay and the map goes through them.
 */

const QUALITY = {
  high: { tone: "ok", fa: "اطمینان بالا", en: "high confidence" },
  medium: { tone: "warn", fa: "اطمینان متوسط — چند کارت را نگاه کنید", en: "medium confidence — check a few cards" },
  low: { tone: "bad", fa: "اطمینان کم — دستی چک کنید", en: "low confidence — check by hand" },
} as const;

function seconds(ms: number): string {
  return (Math.abs(ms) / 1000).toFixed(1);
}

/** "the subtitle is 83.4 s late" / "early" for a drift (video − subtitle). */
function driftText(ms: number, t: (fa: string, en: string) => string): string {
  if (Math.abs(ms) < 150) return t("هم‌زمان", "in sync");
  return ms < 0
    ? t(`زیرنویس ${seconds(ms)} ث دیرتر از صدا`, `subtitle ${seconds(ms)} s late`)
    : t(`زیرنویس ${seconds(ms)} ث زودتر از صدا`, `subtitle ${seconds(ms)} s early`);
}

export function DriftChart({
  suggestion,
  current,
  anchors,
}: {
  suggestion: ReeviewSyncSuggestion;
  current: TimeMap;
  anchors: { sourceMs: number; targetMs: number }[];
}): React.ReactElement {
  const { t } = useLang();
  const width = 640;
  const height = 170;
  const pad = { left: 46, right: 12, top: 12, bottom: 24 };
  const sources = [...suggestion.chunks.map((chunk) => chunk.sourceMs), ...anchors.map((anchor) => anchor.sourceMs), suggestion.filmMs * 0.98];
  const maxSource = Math.max(60_000, ...sources);
  const samples = Array.from({ length: 121 }, (_, index) => (index / 120) * maxSource);
  const proposed = samples.map((ms) => timeMapDrift(ms, suggestion.map));
  const now = samples.map((ms) => timeMapDrift(ms, current));
  const dots = suggestion.chunks.map((chunk) => ({ x: chunk.sourceMs, y: chunk.targetMs - chunk.sourceMs, used: chunk.used }));
  const marks = anchors.map((anchor) => ({ x: anchor.sourceMs, y: anchor.targetMs - anchor.sourceMs }));
  const values = [...proposed, ...now, ...dots.filter((dot) => dot.used).map((dot) => dot.y), ...marks.map((mark) => mark.y), 0];
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < 2000) {
    const middle = (high + low) / 2;
    low = middle - 1000;
    high = middle + 1000;
  }
  const margin = (high - low) * 0.12;
  low -= margin;
  high += margin;
  const x = (ms: number): number => pad.left + (ms / maxSource) * (width - pad.left - pad.right);
  const y = (ms: number): number => pad.top + (1 - (Math.max(low, Math.min(high, ms)) - low) / (high - low)) * (height - pad.top - pad.bottom);
  const line = (list: number[]): string => list.map((value, index) => `${x(samples[index]).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
  const minutes = maxSource / 60_000;
  const tickStep = minutes > 100 ? 20 : minutes > 40 ? 10 : minutes > 15 ? 5 : minutes > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let minute = 0; minute <= minutes; minute += tickStep) ticks.push(minute * 60_000);
  return (
    <figure className="rv-drift" dir="ltr">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t("نمودار عقب و جلو بودن زیرنویس در طول فیلم", "Subtitle drift along the film")}>
        <line className="rv-drift-zero" x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} />
        {ticks.map((tick) => (
          <g key={tick}>
            <line className="rv-drift-grid" x1={x(tick)} x2={x(tick)} y1={pad.top} y2={height - pad.bottom} />
            <text className="rv-drift-label" x={x(tick)} y={height - 8} textAnchor="middle">
              {Math.round(tick / 60_000)}′
            </text>
          </g>
        ))}
        <text className="rv-drift-label" x={pad.left - 6} y={y(high - margin) + 4} textAnchor="end">
          {((high - margin) / 1000).toFixed(1)}s
        </text>
        <text className="rv-drift-label" x={pad.left - 6} y={y(low + margin) + 4} textAnchor="end">
          {((low + margin) / 1000).toFixed(1)}s
        </text>
        <polyline className="rv-drift-now" points={line(now)} />
        <polyline className="rv-drift-map" points={line(proposed)} />
        {dots.map((dot, index) => (
          <circle key={index} className={dot.used ? "rv-drift-dot" : "rv-drift-dot is-off"} cx={x(dot.x)} cy={y(dot.y)} r={dot.used ? 3.2 : 2.6}>
            <title>
              {formatTimecode(dot.x)} → {(dot.y / 1000).toFixed(2)} s{dot.used ? "" : ` (${t("کنار گذاشته شد", "left out")})`}
            </title>
          </circle>
        ))}
        {marks.map((mark, index) => (
          <rect
            key={index}
            className="rv-drift-anchor"
            x={x(mark.x) - 4}
            y={y(mark.y) - 4}
            width={8}
            height={8}
            transform={`rotate(45 ${x(mark.x)} ${y(mark.y)})`}
          />
        ))}
      </svg>
      <figcaption className="tiny muted" dir="auto">
        {t(
          "افقی: زمان فیلم (دقیقه). عمودی: چند ثانیه باید جابه‌جا شود (منفی = زیرنویس دیرتر از صداست). خط پررنگ: پیشنهاد؛ خط‌چین: نگاشت فعلی؛ نقطه‌ها: جاهایی که صدای فیلم پیدا شد (توخالی = کنار گذاشته)؛ لوزی: کارت‌های دستی 📌.",
          "Across: film time (minutes). Up/down: how far it moves (negative = subtitle late). Solid: proposal; dashed: current map; dots: where the audio matched (hollow = left out); diamonds: hand-placed cards 📌.",
        )}
      </figcaption>
    </figure>
  );
}

export function ReeviewAutoSync({ rv, onSelect }: { rv: ReeviewApi; onSelect: (cardId: string) => void }): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const [fraction, setFraction] = useState(0);
  const [suggestion, setSuggestion] = useState<ReeviewSyncSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const state = rv.state;
  const doc = state?.doc;
  const draft = rv.draft;
  const projectId = doc?.id ?? "";
  const pinned = useMemo(() => new Set(rv.timing.pinned), [rv.timing.pinned]);

  useEffect(
    () =>
      api.reeview.onProgress((progress) => {
        if (progress.projectId === projectId && progress.phase === "sync") setFraction(progress.fraction);
      }),
    [projectId],
  );

  // A suggestion belongs to the cards it was made for.
  useEffect(() => setSuggestion(null), [projectId]);

  if (!doc || !draft || !state) return null;
  const subtitle = doc.syncSubtitle;
  const blocked = !doc.video
    ? t("اول فیلم را وصل کنید.", "Link the film first.")
    : state.videoMissing
      ? t("فایل فیلم پیدا نشد؛ دوباره وصلش کنید.", "The film file is missing; link it again.")
      : !state.media?.ffmpeg
        ? t("ffmpeg در این نصب نیست (نسخهٔ توسعه).", "ffmpeg is not in this installation (development build).")
        : null;

  const run = async (): Promise<void> => {
    setRunning(true);
    setFraction(0);
    setError(null);
    try {
      await rv.flush();
      const next = await api.reeview.autoSync(projectId);
      setSuggestion(next);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(/cancelled/i.test(message) ? t("متوقف شد.", "Stopped.") : message);
    } finally {
      setRunning(false);
    }
  };

  const chooseSubtitle = async (file?: File): Promise<void> => {
    setError(null);
    try {
      const next = await api.reeview.syncSubtitle(projectId, "pick", file);
      if (next) {
        rv.accept(next);
        setSuggestion(null);
        const added = next.doc.syncSubtitle;
        if (added)
          toast.push(
            t(`زیرنویس «${added.fileName}» با ${added.cues.length} خط اضافه شد.`, `Subtitle «${added.fileName}» added (${added.cues.length} lines).`),
            added.match < 0.5 ? "warn" : "ok",
          );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const forgetSubtitle = async (): Promise<void> => {
    try {
      rv.accept(await api.reeview.syncSubtitle(projectId, "forget").then((next) => next!));
      setSuggestion(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const apply = (): void => {
    if (!suggestion) return;
    const map = suggestion.map;
    const cardIds = new Set(draft.cards.map((card) => card.id));
    const check = suggestion.cards.filter((card) => card.check && cardIds.has(card.id) && !pinned.has(card.id)).map((card) => card.id);
    const moved = draft.cards.filter((card) => !pinned.has(card.id)).length;
    rv.update((current) => remapDraft(current, doc.original, map, pinned), {
      timing: (value) => ({ ...value, map, needsFix: [...new Set([...value.needsFix, ...check])] }),
      history: "step",
      now: true,
    });
    setSuggestion(null);
    toast.push(
      t(
        `${moved} کارت با صدای فیلم هم‌زمان شد${check.length ? `؛ ${check.length} کارت «نیاز به اصلاح» علامت خورد تا با چشم چک شود` : ""}. کارت‌های دستی دست نخوردند. (Ctrl+Z برمی‌گرداند)`,
        `${moved} cards synced to the film's audio${check.length ? `; ${check.length} marked «needs a fix» to check by eye` : ""}. Hand-placed cards were kept. (Ctrl+Z undoes it)`,
      ),
      "ok",
    );
  };

  const anchors = anchorsOf(draft, doc.original, pinned);
  const quality = suggestion ? QUALITY[suggestion.quality] : null;
  const known = suggestion ? KNOWN_RATES.find((item) => item.rate === suggestion.rate && item.rate !== 1) : undefined;
  const checkCards = suggestion ? suggestion.cards.filter((card) => card.check && !pinned.has(card.id)) : [];
  const usedChunks = suggestion ? suggestion.chunks.filter((chunk) => chunk.used).length : 0;
  const lastMs = suggestion ? Math.max(...draft.cards.map((card) => doc.original.cards[card.id]?.[1] ?? card.endMs), 60_000) : 0;
  const at30 = Math.min(30 * 60_000, lastMs);

  return (
    <div
      className={`rv-auto${dragOver ? " is-drop" : ""}`}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        const file = event.dataTransfer.files[0];
        if (file) void chooseSubtitle(file);
      }}
    >
      <div className="rv-auto-head">
        <div>
          <h4>
            <AudioLines size={16} /> {t("همگام‌سازی خودکار با صدای فیلم", "Automatic sync from the film's audio")}
          </h4>
          <p className="muted small" dir="auto">
            {t(
              "زیرنویسی که اولش درست است و کم‌کم عقب می‌افتد (فریم‌ریت دیگر، نسخهٔ دیگر یا چند ثانیه برش) را درست می‌کند: استودیو صدای اصلی فیلم را گوش می‌دهد، جای واقعی گفت‌وگوها را پیدا می‌کند و برای کل فیلم یک نگاشت پیشنهاد می‌دهد. تا «اعمال» نزنید چیزی عوض نمی‌شود. با زیرنویس کامل (همان srt/ass که JSON از آن ساخته شده) دقیق‌تر است؛ بدون آن فقط جمله‌های کارت‌ها استفاده می‌شود.",
              "Fixes a subtitle that fits at the start and slips later (another frame rate, another release, a few cut seconds): the studio listens to the film's original audio, finds where the dialogue really is and proposes a map for the whole film. Nothing changes until you apply it. More precise with the whole subtitle (the srt/ass the JSON was made from); without it only the card sentences are used.",
            )}
          </p>
        </div>
      </div>

      <div className="rv-sync-row">
        {subtitle ? (
          <>
            <Badge tone={subtitle.match < 0.5 ? "warn" : "info"}>
              <Captions size={13} /> {subtitle.fileName} · {t(`${subtitle.cues.length} خط`, `${subtitle.cues.length} lines`)}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => void chooseSubtitle()} disabled={running}>
              {t("زیرنویس دیگر", "Another subtitle")}
            </Button>
            <Button size="sm" variant="ghost" icon={FileX} onClick={() => void forgetSubtitle()} disabled={running}>
              {t("فقط جمله‌های کارت‌ها", "Card sentences only")}
            </Button>
          </>
        ) : (
          <>
            <Badge tone="muted">{t("منبع: جمله‌های کارت‌ها", "Source: the card sentences")}</Badge>
            <Button size="sm" icon={Captions} onClick={() => void chooseSubtitle()} disabled={running}>
              {t("افزودن زیرنویس کامل (srt / ass / vtt)", "Add the whole subtitle (srt / ass / vtt)")}
            </Button>
          </>
        )}
        <span className="rv-auto-spacer" />
        {running ? (
          <Button size="sm" variant="danger" icon={Square} onClick={() => void api.reeview.cancelFfmpeg()}>
            {t("توقف", "Stop")}
          </Button>
        ) : (
          <Button variant="primary" icon={AudioLines} disabled={!!blocked} onClick={() => void run()} title={blocked ?? undefined}>
            {t("گوش دادن به فیلم و پیشنهاد", "Listen to the film and propose")}
          </Button>
        )}
      </div>
      {subtitle && subtitle.match < 0.5 ? (
        <Callout tone="warn">
          {t(
            `فقط ${Math.round(subtitle.match * 100)}٪ جمله‌های JSON در این زیرنویس پیدا شد؛ احتمالاً این همان زیرنویسی نیست که JSON از آن ساخته شده. نتیجه را با دقت نگاه کنید یا «فقط جمله‌های کارت‌ها» را بزنید.`,
            `Only ${Math.round(subtitle.match * 100)}% of the JSON's sentences are in this subtitle; it is probably not the one the JSON was made from. Check the result closely or use «card sentences only».`,
          )}
        </Callout>
      ) : null}
      {blocked && !running ? <p className="tiny muted">{blocked}</p> : null}
      {running ? (
        <div className="rv-auto-progress">
          <Progress value={Math.round(fraction * 100)} max={100} />
          <span className="tiny muted">
            {fraction < 0.96
              ? t(
                  "گوش دادن به صدای فیلم… (بار اول برای یک فیلم کامل حدود یک دقیقه؛ دفعه‌های بعد فوری)",
                  "Listening to the film… (about a minute the first time; instant after that)",
                )
              : t("پیدا کردن جای جمله‌ها…", "Placing the sentences…")}
          </span>
        </div>
      ) : null}
      {error ? <Callout tone="bad">{error}</Callout> : null}

      {suggestion && quality ? (
        <div className="rv-auto-result">
          <div className="rv-sync-row">
            <Badge tone={quality.tone}>{t(quality.fa, quality.en)}</Badge>
            <strong dir="auto">
              {suggestion.model === "linear"
                ? t(
                    `یک‌نواخت: سرعت ×${suggestion.rate.toFixed(5)}${known ? ` (${known.fa})` : ""} · آفست ${(suggestion.offsetMs / 1000).toFixed(2)} ث`,
                    `Even: speed ×${suggestion.rate.toFixed(5)}${known ? ` (${known.en})` : ""} · offset ${(suggestion.offsetMs / 1000).toFixed(2)} s`,
                  )
                : t(
                    `چندتکه: ${suggestion.map.points?.length ?? 0} نقطه${suggestion.segments > 1 ? ` · ${suggestion.segments} بخش (برش یا نسخهٔ دیگر)` : ""}`,
                    `Piecewise: ${suggestion.map.points?.length ?? 0} points${suggestion.segments > 1 ? ` · ${suggestion.segments} stretches (a cut or another edit)` : ""}`,
                  )}
            </strong>
            <span className="tiny muted" dir="auto">
              {t("شروع:", "start:")} {driftText(timeMapDrift(0, suggestion.map), t)} · {formatTimecode(at30)}:{" "}
              {driftText(timeMapDrift(at30, suggestion.map), t)}
              {lastMs > at30 ? ` · ${formatTimecode(lastMs)}: ${driftText(timeMapDrift(lastMs, suggestion.map), t)}` : ""}
            </span>
          </div>
          <DriftChart suggestion={suggestion} current={rv.timing.map} anchors={anchors} />
          <p className="tiny muted" dir="auto">
            {t(
              `${usedChunks} از ${suggestion.chunks.length} ${suggestion.source === "subtitle" ? "تکهٔ زیرنویس" : "کارت"} با صدای فیلم جور شد · خطای میانه ${suggestion.residualMs} میلی‌ثانیه · ${suggestion.cueCount} جمله · ترک صدا ${suggestion.audioTrack.language || "und"}${suggestion.audioTrack.channels && suggestion.audioTrack.channels >= 6 ? " (کانال وسط)" : ""}${suggestion.anchors ? ` · از ${suggestion.anchors} کارت دستی 📌 هم رد می‌شود` : ""}`,
              `${usedChunks} of ${suggestion.chunks.length} ${suggestion.source === "subtitle" ? "subtitle chunks" : "cards"} matched the audio · median error ${suggestion.residualMs} ms · ${suggestion.cueCount} sentences · audio ${suggestion.audioTrack.language || "und"}${suggestion.audioTrack.channels && suggestion.audioTrack.channels >= 6 ? " (centre channel)" : ""}${suggestion.anchors ? ` · goes through ${suggestion.anchors} hand-placed cards 📌` : ""}`,
            )}
          </p>
          {checkCards.length ? (
            <div className="rv-sync-row">
              <span className="tiny">
                {t("این کارت‌ها بعد از اعمال «نیاز به اصلاح» می‌شوند تا با چشم چک شوند:", "These cards will be marked «needs a fix» to check by eye:")}
              </span>
              {checkCards.map((card) => (
                <button key={card.id} className="rv-auto-chip mono" onClick={() => onSelect(card.id)}>
                  {card.id}
                </button>
              ))}
            </div>
          ) : null}
          {suggestion.quality === "low" ? (
            <Callout tone="warn">
              {t(
                "صدای فیلم به‌اندازهٔ کافی روشن نبود (موسیقی بلند، ترک صدای دوبله، یا زیرنویس دیگری). ترک صدای اصلی را چک کنید، زیرنویس کامل را اضافه کنید، یا یک کارت اول و یک کارت آخر را دستی جا بیندازید و دوباره بزنید.",
                "The audio was not clear enough (loud music, a dubbed track or another subtitle). Check the original audio track, add the whole subtitle, or place an early and a late card by hand and run again.",
              )}
            </Callout>
          ) : null}
          <div className="rv-sync-row">
            <Button variant="primary" onClick={apply}>
              {t("اعمال روی کارت‌ها", "Apply to the cards")}
            </Button>
            <Button variant="ghost" icon={X} onClick={() => setSuggestion(null)}>
              {t("کنار گذاشتن", "Discard")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
