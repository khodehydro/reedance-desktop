import React, { useEffect, useMemo, useRef, useState } from "react";
import { EyeOff, Film, ListX, Pause, Play, ScissorsLineDashed, ShieldAlert, Trash2, Undo2 } from "lucide-react";
import { formatTimecode, renumberDraft, type ReeviewCard, type ReeviewCensorMode, type ReeviewDraft } from "@shared/reeview";
import {
  censorCard,
  censorCuts,
  censorLines,
  censorScene,
  CENSOR_LIMITS,
  CENSOR_MODE_LABELS,
  isCensored,
  keptDurationMs,
  uncensor,
  type CensorOutcome,
  type CensorRemoved,
  type Span,
} from "@shared/reeviewCensor";
import { formatDate } from "../format";
import { useLang } from "../i18n";
import { Badge, Button, Callout, Modal, Select, TextInput, useToast } from "../components/ui";
import { TimeField } from "./ReeviewTimeline";
import type { ReeviewApi } from "./useReeview";

/**
 * 1.0.56 — censorship. The owner removes a whole card, sentences of a card or
 * a part of a scene (cut out of the clip, or its picture blurred / blacked
 * out). Everything that only existed for the removed sentences goes with
 * them (vocabulary, grammar, sentences & expressions, notes, questions, unused speakers), so
 * no check fails and no reference breaks. Every step is previewed before it
 * is applied, is one undo step, and is written to the studio-only censor log
 * (never published).
 */

const REMOVED_LABELS: Record<keyof CensorRemoved, { fa: string; en: string }> = {
  lines: { fa: "جمله", en: "sentences" },
  vocabulary: { fa: "واژه", en: "vocabulary" },
  grammar: { fa: "گرامر", en: "grammar" },
  sentences: { fa: "جمله/اصطلاح آموزشی", en: "learning sentences & expressions" },
  notes: { fa: "نکته", en: "notes" },
  questions: { fa: "سؤال تمرین", en: "practice questions" },
  speakers: { fa: "گوینده", en: "speakers" },
};

const KIND_LABELS = {
  card: { fa: "حذف کل کارت", en: "Card removed" },
  line: { fa: "حذف جمله", en: "Sentences removed" },
  scene: { fa: "سانسور بخشی از صحنه", en: "Part of the scene censored" },
} as const;

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** The censored result while the film plays here: cuts are skipped, blur / black parts are covered. */
function coverAt(card: ReeviewCard, ms: number): ReeviewCensorMode | null {
  for (const part of card.censor ?? []) if (part.mode !== "cut" && ms >= part.startMs && ms < part.endMs) return part.mode;
  return null;
}

export function ReeviewCensor({ rv, selected, onSelect }: { rv: ReeviewApi; selected: string; onSelect: (cardId: string) => void }): React.ReactElement | null {
  const { t, lang } = useLang();
  const toast = useToast();
  const { draft, state } = rv;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [cutVideo, setCutVideo] = useState(true);
  const [mode, setMode] = useState<ReeviewCensorMode>("cut");
  const [range, setRange] = useState<Span | null>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<CensorOutcome | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [preview, setPreview] = useState(true);
  const video = useRef<HTMLVideoElement | null>(null);

  const card = draft ? (draft.cards.find((item) => item.id === selected) ?? draft.cards[0]) : undefined;
  const cardId = card?.id ?? "";
  // Read when another card is opened, not on every edit of this one.
  const cardStart = useRef(0);
  cardStart.current = card?.startMs ?? 0;

  useEffect(() => {
    setPicked(new Set());
    setRange(null);
    setPlayhead(cardStart.current);
    if (video.current) video.current.currentTime = cardStart.current / 1000;
  }, [cardId]);

  const log = useMemo(() => [...(draft?.censorLog ?? [])].reverse(), [draft?.censorLog]);
  if (!draft || !state || !card) return null;

  const videoUrl = state.urls.video;
  const cuts = censorCuts(card);
  const cover = preview ? coverAt(card, playhead) : null;
  const index = draft.cards.findIndex((item) => item.id === card.id);

  const at = (): string => new Date().toISOString();
  const run = (make: () => CensorOutcome): void => {
    try {
      setPending(make());
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "warn");
    }
  };

  const apply = (): void => {
    if (!pending) return;
    const { draft: renumbered, renamed } = renumberDraft(pending.draft);
    rv.update(() => renumbered, { renamed, history: "step", now: true });
    const after = renumbered.cards[Math.max(0, Math.min(renumbered.cards.length - 1, index))]?.id ?? "c-1";
    onSelect(after);
    const report = pending.report;
    toast.push(
      report.cardRemoved
        ? t(
            `کارت «${report.cardTitleFa}» با همهٔ محتوایش حذف شد. واگرد (Ctrl+Z) برش می‌گرداند.`,
            `Card "${report.cardTitleFa}" and all its content were removed. Undo (Ctrl+Z) brings it back.`,
          )
        : report.removedLines.length
          ? t(
              `${report.removedLines.length} جمله و ${report.items.length} مورد وابسته حذف شد. کلیپ این کارت باید دوباره بریده شود.`,
              `${report.removedLines.length} sentence(s) and ${report.items.length} related item(s) removed. This card's clip must be cut again.`,
            )
          : t("بخش سانسورشده ثبت شد. کلیپ این کارت باید دوباره بریده شود.", "The censored part was added. This card's clip must be cut again."),
      "ok",
    );
    setPending(null);
    setPicked(new Set());
    setRange(null);
    setReason("");
  };

  const toggleLine = (lineId: string): void =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });

  const seek = (ms: number): void => {
    setPlayhead(ms);
    if (video.current) video.current.currentTime = ms / 1000;
  };
  const onTime = (): void => {
    const element = video.current;
    if (!element) return;
    let ms = element.currentTime * 1000;
    // Preview what the clip will be: jump over the cut parts, stop at the card's end.
    if (preview) {
      const inCut = cuts.find((span) => ms >= span.startMs && ms < span.endMs - 30);
      if (inCut) {
        ms = inCut.endMs;
        element.currentTime = ms / 1000;
      }
    }
    if (ms >= card.endMs) {
      element.pause();
      ms = card.endMs;
    }
    setPlayhead(ms);
  };
  const togglePlay = (): void => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      if (playhead < card.startMs || playhead >= card.endMs - 50) seek(card.startMs);
      void element.play();
    } else element.pause();
  };

  const setRangeEdge = (edge: "startMs" | "endMs", ms: number): void =>
    setRange((current) => {
      const base = current ?? { startMs: card.startMs, endMs: card.endMs };
      const next = { ...base, [edge]: Math.max(card.startMs, Math.min(card.endMs, Math.round(ms))) };
      return next;
    });

  const rangeOk = !!range && range.endMs - range.startMs >= CENSOR_LIMITS.minMs;
  const linesInRange = range ? card.lines.filter((line) => line.endMs > range.startMs && line.startMs < range.endMs) : [];
  const reasonFa = reason.trim() || undefined;

  /* ------------------------------ report modal ------------------------------ */
  const report = pending?.report;
  const removedCounts = report ? (Object.keys(REMOVED_LABELS) as (keyof CensorRemoved)[]).filter((key) => report.removed[key] > 0) : [];
  const pendingCard = pending && report && !report.cardRemoved ? pending.draft.cards.find((item) => item.id === report.cardId) : undefined;

  return (
    <div className="rv-censor">
      <Callout tone="info" title={t("سانسور: حذف کارت، جمله یا بخشی از صحنه", "Censorship: remove a card, sentences or part of a scene")}>
        {t(
          "برای صحنه‌های پوشش یا خلاف قانون. هر حذف همهٔ چیزهای وابسته را هم پاک می‌کند (واژه‌ها، گرامر، جمله‌ها و اصطلاحات، نکته‌ها، سؤال‌های تمرین و گوینده‌ای که دیگر جمله ندارد) تا هیچ خطا یا ارجاع شکسته‌ای نماند. قبل از اعمال، گزارش کامل را می‌بینید؛ هر قدم با واگرد (Ctrl+Z) برمی‌گردد. بخش حذف‌شده از کلیپ بیرون می‌رود و در بسته نیست؛ «تار» و «سیاه» تصویر را می‌پوشانند و صدا و جمله‌ها می‌مانند. بعد از سانسور، کلیپ آن کارت دوباره بریده می‌شود و تا آن موقع از خود فیلم پخش نمی‌شود. گزارش سانسور فقط در استودیو می‌ماند و منتشر نمی‌شود.",
          "For scenes with coverings or against the law. Every removal also removes what depended on it (vocabulary, grammar, sentences & expressions, notes, practice questions and a speaker left with no sentence), so no check fails and no reference breaks. You see the full report before it is applied; every step is undone with Ctrl+Z. A cut part leaves the clip and is never in the pack; «blur» and «black» cover the picture while sound and sentences stay. After censoring, that card's clip is cut again and until then never plays from the film. The censor log stays in the studio and is never published.",
        )}
      </Callout>

      <div className="rv-censor-grid">
        <aside className="rv-card-list">
          {draft.cards.map((item, cardIndex) => (
            <button key={item.id} className={`rv-card-item${item.id === card.id ? " is-on" : ""}`} onClick={() => onSelect(item.id)}>
              <span className="rv-card-id mono">{item.id}</span>
              <span className="rv-card-text">
                {cardIndex + 1}. {item.titleFa}
                <small className="mono" dir="ltr">
                  {formatTimecode(item.startMs)}
                </small>
              </span>
              <span className="rv-card-flags">
                {isCensored(item) ? <EyeOff size={14} className="rv-flag-open" aria-label={t("سانسور دارد", "censored")} /> : null}
              </span>
            </button>
          ))}
        </aside>

        <div className="rv-censor-main">
          <section className="panel rv-censor-panel">
            <div className="rv-censor-head">
              <h3>
                <span className="mono">{card.id}</span> · {card.titleFa} <span className="muted small">{card.titleEn}</span>
              </h3>
              <span className="small muted" dir="ltr">
                {formatTimecode(card.startMs)} – {formatTimecode(card.endMs)} · {seconds(card.endMs - card.startMs)}
                {cuts.length ? ` → ${seconds(keptDurationMs(card))}` : ""}
              </span>
            </div>

            {videoUrl ? (
              <div className="rv-censor-player">
                <div className="rv-censor-frame">
                  <video
                    ref={video}
                    className="rv-video"
                    src={videoUrl}
                    preload="metadata"
                    onLoadedMetadata={() => seek(card.startMs)}
                    onTimeUpdate={onTime}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onClick={togglePlay}
                    style={cover === "blur" ? { filter: "blur(22px)" } : cover === "black" ? { filter: "brightness(0)" } : undefined}
                  />
                </div>
                <div className="rv-sync-row">
                  <Button size="sm" icon={playing ? Pause : Play} onClick={togglePlay}>
                    {playing ? t("توقف", "Pause") : t("پخش کارت", "Play card")}
                  </Button>
                  <span className="mono small" dir="ltr">
                    {formatTimecode(playhead)}
                  </span>
                  <label className="rv-inline small">
                    <input type="checkbox" checked={preview} onChange={(event) => setPreview(event.target.checked)} />
                    <span>{t("نمایش نتیجهٔ سانسور (پرش از حذف‌ها، پوشاندن تار/سیاه)", "Show the censored result (skip cuts, cover blur/black)")}</span>
                  </label>
                </div>
              </div>
            ) : (
              <p className="small muted">
                {t("فیلم وصل نیست؛ بازه را با زمان یا جمله‌ها انتخاب کنید.", "No film linked; choose the part by time or by sentences.")}
              </p>
            )}
          </section>

          <section className="panel rv-censor-panel">
            <h4>
              <ListX size={15} aria-hidden="true" /> {t("حذف جمله‌ها", "Remove sentences")}
            </h4>
            <p className="small muted">
              {t(
                "جمله‌ها را علامت بزنید. متن، ترجمه و هر واژه/گرامر/نکته/سؤالی که فقط مال این جمله‌ها بود حذف می‌شود؛ مثال‌هایی که این جمله را نقل می‌کردند با جملهٔ دیگری از کارت جایگزین می‌شوند. اگر همهٔ جمله‌ها انتخاب شوند، کل کارت حذف می‌شود.",
                "Tick sentences. Their text, translation and every word/grammar/note/question that existed only for them are removed; examples that quoted them switch to another sentence of the card. Ticking every sentence removes the whole card.",
              )}
            </p>
            <table className="rv-line-table rv-censor-lines">
              <tbody>
                {card.lines.map((line, lineIndex) => {
                  const inCut = cuts.some((span) => line.endMs > span.startMs && line.startMs < span.endMs);
                  return (
                    <tr key={line.id} className={picked.has(line.id) ? "is-picked" : undefined}>
                      <td>
                        <input type="checkbox" checked={picked.has(line.id)} onChange={() => toggleLine(line.id)} aria-label={line.text} />
                      </td>
                      <td className="mono tiny" dir="ltr">
                        {lineIndex + 1}
                      </td>
                      <td dir="auto">
                        <div>{line.text}</div>
                        <div className="small muted">{line.translationFa}</div>
                        {inCut ? <Badge tone="bad">{t("با بخش حذف‌شده هم‌پوشانی دارد", "overlaps a cut part")}</Badge> : null}
                      </td>
                      <td className="mono tiny" dir="ltr">
                        <button
                          className="rv-pick"
                          onClick={() => setRange({ startMs: line.startMs, endMs: line.endMs })}
                          title={t("بازهٔ صحنه = این جمله", "Scene part = this sentence")}
                        >
                          {formatTimecode(line.startMs)}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="rv-sync-row">
              <label className="rv-inline small">
                <input type="checkbox" checked={cutVideo} onChange={(event) => setCutVideo(event.target.checked)} />
                <span>{t("صدا و تصویر این جمله‌ها هم از کلیپ حذف شود (پیشنهادی)", "Also cut their sound and picture from the clip (recommended)")}</span>
              </label>
              <Button
                variant="danger"
                size="sm"
                icon={ListX}
                disabled={picked.size === 0}
                onClick={() => run(() => censorLines(draft, card.id, [...picked], { at: at(), reasonFa, cutVideo }))}
              >
                {picked.size === card.lines.length && picked.size > 0
                  ? t("حذف همهٔ جمله‌ها (کل کارت)…", "Remove every sentence (whole card)…")
                  : t(`حذف ${picked.size} جمله…`, `Remove ${picked.size} sentence(s)…`)}
              </Button>
            </div>
          </section>

          <section className="panel rv-censor-panel">
            <h4>
              <ScissorsLineDashed size={15} aria-hidden="true" /> {t("سانسور بخشی از صحنه", "Censor part of the scene")}
            </h4>
            <p className="small muted">
              {t(
                "«حذف از کلیپ»: آن بازه از کلیپ بیرون می‌رود و جمله‌های داخلش با همهٔ وابسته‌هایشان حذف می‌شوند. «تار» یا «سیاه»: فقط تصویر آن بازه پوشانده می‌شود؛ صدا و جمله‌ها می‌مانند (برای پوششی که گفتگو مهم است).",
                "«Cut»: the part leaves the clip and the sentences in it go with everything that depends on them. «Blur» or «black»: only the picture is covered; sound and sentences stay (when the dialogue matters).",
              )}
            </p>
            <div className="rv-sync-row">
              <label className="rv-inline">
                <span>{t("نوع", "Mode")}</span>
                <Select<ReeviewCensorMode>
                  value={mode}
                  onChange={setMode}
                  options={(Object.keys(CENSOR_MODE_LABELS) as ReeviewCensorMode[]).map((key) => ({
                    value: key,
                    label: t(CENSOR_MODE_LABELS[key].fa, CENSOR_MODE_LABELS[key].en),
                  }))}
                />
              </label>
              <label className="rv-inline">
                <span>{t("از", "From")}</span>
                <TimeField value={range?.startMs ?? card.startMs} onCommit={(ms) => setRangeEdge("startMs", ms)} />
                {videoUrl ? (
                  <button className="rv-pick" onClick={() => setRangeEdge("startMs", playhead)} title={t("شروع = جای پخش", "start = playhead")}>
                    ⟵ {t("پخش", "playhead")}
                  </button>
                ) : null}
              </label>
              <label className="rv-inline">
                <span>{t("تا", "To")}</span>
                <TimeField value={range?.endMs ?? card.endMs} onCommit={(ms) => setRangeEdge("endMs", ms)} />
                {videoUrl ? (
                  <button className="rv-pick" onClick={() => setRangeEdge("endMs", playhead)} title={t("پایان = جای پخش", "end = playhead")}>
                    ⟵ {t("پخش", "playhead")}
                  </button>
                ) : null}
              </label>
            </div>
            {range ? (
              <p className="small">
                {t(`بازه: ${seconds(Math.max(0, range.endMs - range.startMs))}`, `Part: ${seconds(Math.max(0, range.endMs - range.startMs))}`)}
                {mode === "cut" && linesInRange.length
                  ? t(
                      ` · جمله‌های داخلش حذف می‌شوند: ${linesInRange.map((line) => line.id).join("، ")}`,
                      ` · sentences in it are removed: ${linesInRange.map((line) => line.id).join(", ")}`,
                    )
                  : ""}
              </p>
            ) : (
              <p className="small muted">
                {t(
                  "زمان شروع و پایان را بنویسید، از جای پخش بگیرید یا روی زمان یک جمله بزنید.",
                  "Type the times, take them from the playhead or click a sentence's time.",
                )}
              </p>
            )}
            <div className="rv-sync-row">
              <Button
                variant={mode === "cut" ? "danger" : "primary"}
                size="sm"
                icon={mode === "cut" ? ScissorsLineDashed : EyeOff}
                disabled={!rangeOk}
                onClick={() => range && run(() => censorScene(draft, card.id, range, mode, { at: at(), reasonFa }))}
              >
                {t("سانسور این بازه…", "Censor this part…")}
              </Button>
            </div>
          </section>

          <section className="panel rv-censor-panel">
            <h4>
              <Trash2 size={15} aria-hidden="true" /> {t("حذف کل کارت", "Remove the whole card")}
            </h4>
            <p className="small muted">
              {t(
                "کارت با کلیپ، جمله‌ها و همهٔ محتوایش حذف می‌شود؛ کارت‌های بعدی دوباره شماره می‌خورند و کلیپ‌ها و ریلزهایشان همراهشان می‌روند. ریلزهای همین کارت پاک می‌شوند (واگرد آن‌ها را برنمی‌گرداند).",
                "The card goes with its clip, sentences and all its content; later cards are renumbered and their clips and reels follow them. This card's reels are deleted (undo does not bring them back).",
              )}
            </p>
            <Button
              variant="danger"
              size="sm"
              icon={Trash2}
              disabled={draft.cards.length <= 1}
              onClick={() => run(() => censorCard(draft, card.id, { at: at(), reasonFa }))}
            >
              {t(`حذف کارت ${card.id}…`, `Remove card ${card.id}…`)}
            </Button>
          </section>

          <section className="panel rv-censor-panel">
            <label className="rv-inline rv-censor-reason">
              <span>{t("دلیل (اختیاری، فقط در گزارش استودیو)", "Reason (optional, studio log only)")}</span>
              <TextInput
                value={reason}
                onChange={(value) => setReason(value.slice(0, 200))}
                placeholder={t("مثلاً: پوشش نامناسب", "e.g. inappropriate covering")}
                dir="auto"
              />
            </label>
          </section>

          <section className="panel rv-censor-panel">
            <h4>
              <ShieldAlert size={15} aria-hidden="true" /> {t("بخش‌های سانسورشدهٔ این کارت", "Censored parts of this card")}
            </h4>
            {card.censor?.length ? (
              <table className="rv-line-table">
                <tbody>
                  {card.censor.map((part) => (
                    <tr key={part.id}>
                      <td className="mono tiny">{part.id}</td>
                      <td>
                        <Badge tone={part.mode === "cut" ? "bad" : "warn"}>{t(CENSOR_MODE_LABELS[part.mode].fa, CENSOR_MODE_LABELS[part.mode].en)}</Badge>
                      </td>
                      <td className="mono small" dir="ltr">
                        <button className="rv-pick" onClick={() => seek(Math.max(card.startMs, part.startMs - 1500))} disabled={!videoUrl}>
                          {formatTimecode(part.startMs)} – {formatTimecode(part.endMs)}
                        </button>
                      </td>
                      <td className="small muted">{part.reasonFa ?? ""}</td>
                      <td>
                        <button
                          className="rv-pick"
                          title={t("فقط بازه برمی‌گردد؛ جمله‌های حذف‌شده را واگرد برمی‌گرداند", "Only the part comes back; undo brings back removed sentences")}
                          onClick={() => {
                            rv.update((current: ReeviewDraft) => uncensor(current, card.id, part.id), { history: "step", now: true });
                            toast.push(
                              t("سانسور این بازه برداشته شد؛ کلیپ دوباره بریده می‌شود.", "This part is no longer censored; the clip will be cut again."),
                              "info",
                            );
                          }}
                        >
                          <Undo2 size={12} /> {t("برداشتن سانسور", "Uncensor")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="small muted">{t("این کارت بخش سانسورشده ندارد.", "This card has no censored part.")}</p>
            )}
          </section>

          <section className="panel rv-censor-panel">
            <h4>
              <Film size={15} aria-hidden="true" /> {t("گزارش سانسور فیلم (فقط استودیو)", "The film's censor log (studio only)")}
            </h4>
            {log.length ? (
              <ul className="rv-censor-log small">
                {log.slice(0, 60).map((entry, entryIndex) => (
                  <li key={`${entry.at}-${entryIndex}`}>
                    <span className="muted">{formatDate(entry.at)}</span> · <strong>{t(KIND_LABELS[entry.kind].fa, KIND_LABELS[entry.kind].en)}</strong>
                    {entry.mode ? ` (${t(CENSOR_MODE_LABELS[entry.mode].fa, CENSOR_MODE_LABELS[entry.mode].en)})` : ""} · «{entry.cardTitleFa}» ·{" "}
                    <span className="mono" dir="ltr">
                      {formatTimecode(entry.startMs)} – {formatTimecode(entry.endMs)}
                    </span>
                    {entry.removed.lines ? t(` · ${entry.removed.lines} جمله`, ` · ${entry.removed.lines} sentence(s)`) : ""}
                    {entry.reasonFa ? <span className="muted"> · {entry.reasonFa}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted">{t("هنوز چیزی سانسور نشده.", "Nothing censored yet.")}</p>
            )}
          </section>
        </div>
      </div>

      <Modal
        open={!!pending}
        wide
        title={report ? `${t(KIND_LABELS[report.kind].fa, KIND_LABELS[report.kind].en)} · ${report.cardId} «${report.cardTitleFa}»` : ""}
        onClose={() => setPending(null)}
        footer={
          <>
            <Button onClick={() => setPending(null)}>{t("انصراف", "Cancel")}</Button>
            <Button variant="danger" onClick={apply}>
              {t("اعمال سانسور", "Apply")}
            </Button>
          </>
        }
      >
        {report ? (
          <div className="rv-censor-report">
            {report.cardRemoved ? (
              <Callout tone="bad" title={t("کل کارت حذف می‌شود", "The whole card is removed")}>
                {t(
                  "کارت با کلیپ و همهٔ محتوایش حذف می‌شود و کارت‌های بعدی دوباره شماره می‌خورند.",
                  "The card goes with its clip and all content; later cards are renumbered.",
                )}
              </Callout>
            ) : null}
            {report.range && !report.cardRemoved ? (
              <p className="small">
                {report.mode === "blur" || report.mode === "black"
                  ? t(
                      `تصویر ${formatTimecode(report.range.startMs)} تا ${formatTimecode(report.range.endMs)} در کلیپ ${report.mode === "blur" ? "تار" : "سیاه"} می‌شود؛ صدا و جمله‌ها می‌مانند.`,
                      `The picture from ${formatTimecode(report.range.startMs)} to ${formatTimecode(report.range.endMs)} is ${report.mode === "blur" ? "blurred" : "blacked out"} in the clip; sound and sentences stay.`,
                    )
                  : t(
                      `از ${formatTimecode(report.range.startMs)} تا ${formatTimecode(report.range.endMs)} از کلیپ حذف می‌شود.`,
                      `${formatTimecode(report.range.startMs)} to ${formatTimecode(report.range.endMs)} is cut out of the clip.`,
                    )}
                {pendingCard
                  ? t(
                      ` طول کلیپ: ${seconds(keptDurationMs(card))} ← ${seconds(keptDurationMs(pendingCard))}`,
                      ` Clip length: ${seconds(keptDurationMs(card))} → ${seconds(keptDurationMs(pendingCard))}`,
                    )
                  : ""}
              </p>
            ) : null}
            {report.removedLines.length ? (
              <>
                <h4>{t("جمله‌های حذف‌شده", "Removed sentences")}</h4>
                <ul className="small">
                  {report.removedLines.map((line) => (
                    <li key={line.id} dir="auto">
                      <span className="mono tiny">{line.id}</span> {line.text} <span className="muted">— {line.translationFa}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {removedCounts.length ? (
              <p className="small">
                {t("همراهش حذف می‌شود:", "Also removed:")}{" "}
                {removedCounts.map((key) => `${report.removed[key]} ${t(REMOVED_LABELS[key].fa, REMOVED_LABELS[key].en)}`).join(t("، ", ", "))}
              </p>
            ) : null}
            {report.items.length ? (
              <ul className="small rv-censor-items">
                {report.items.slice(0, 40).map((item, itemIndex) => (
                  <li key={itemIndex}>{t(item.fa, item.en)}</li>
                ))}
                {report.items.length > 40 ? <li className="muted">…</li> : null}
              </ul>
            ) : null}
            {report.examplesReplaced ? (
              <p className="small">
                {t(
                  `${report.examplesReplaced} مثال به جملهٔ دیگری از همین کارت تغییر کرد.`,
                  `${report.examplesReplaced} example(s) now quote another sentence of the card.`,
                )}
              </p>
            ) : null}
            {report.reviewFa.length ? (
              <Callout tone="warn" title={t("بعد از اعمال بررسی کنید", "Check after applying")}>
                <ul>
                  {(lang === "fa" ? report.reviewFa : report.reviewEn).map((text, textIndex) => (
                    <li key={textIndex}>{text}</li>
                  ))}
                </ul>
              </Callout>
            ) : null}
            <p className="tiny muted">
              {t(
                "واگرد (Ctrl+Z) کل این قدم را برمی‌گرداند. ایرادهای باقی‌مانده (مثلاً عنوانی که هنوز صحنهٔ حذف‌شده را نقل می‌کند) در تب «بررسی» می‌آیند.",
                "Undo (Ctrl+Z) reverts this whole step. Anything left to fix (a title still quoting the removed part, …) shows in «Checks».",
              )}
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
