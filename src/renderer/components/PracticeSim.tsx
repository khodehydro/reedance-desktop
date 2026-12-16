import React, { useMemo, useState } from "react";
import type { DraftContent, GapLevel, Question } from "@shared/types";
import type { ResolvedTiming } from "@shared/timing";
import { GAP_LEVELS, GAP_LEVEL_LABEL, isWordSurface, listenClip } from "@shared/practice";
import { useLang } from "../i18n";
import { formatMs } from "../format";

/**
 * The song quiz and the two listening games as the app shows them with practice
 * v2 (1.0.61): only what the draft authored — a listening question plays its
 * clip with the text hidden, the order pieces include the wrong ones, the games
 * use the authored gaps and lines.
 */
export function PracticeSim({
  draft,
  timings,
  onPlay,
}: {
  draft: DraftContent;
  timings: readonly ResolvedTiming[];
  onPlay: (startMs: number, endMs: number) => void;
}): React.ReactElement {
  const { t } = useLang();
  const timed = useMemo(
    () =>
      draft.lyrics.map((line) => {
        const timing = timings.find((item) => item.id === line.id);
        return { id: line.id, startMs: timing?.startMs ?? 0, endMs: timing?.endMs ?? undefined };
      }),
    [draft.lyrics, timings],
  );
  const duration = Math.max(0, ...timings.map((timing) => timing.endMs ?? 0));
  const synced = timings.some((timing) => timing.startMs !== null);
  const clip = (ids: readonly string[]): { startMs: number; endMs: number } | null => (synced ? listenClip(timed, ids, duration) : null);

  return (
    <>
      {draft.questions.length > 0 && <div className="ph-section-title">{t("سؤال‌ها", "Questions")}</div>}
      {draft.questions.map((question) => (
        <QuestionSim key={question.id} question={question} draft={draft} clip={clip} onPlay={onPlay} />
      ))}
      <GapGameSim draft={draft} clip={clip} onPlay={onPlay} />
      {draft.echo?.lineIds.length ? (
        <>
          <div className="ph-section-title">{t("گوش بده و بخون", "Listen and say")}</div>
          {draft.echo.lineIds.map((id) => {
            const line = draft.lyrics.find((item) => item.id === id);
            if (!line) return null;
            return (
              <article key={id} className="ph-card">
                <div dir="ltr">{line.text}</div>
                <div className="ph-practice-row">
                  <PlayClip range={clip([id])} label={t("بشنو", "Listen")} onPlay={onPlay} />
                  <span className="ph-chip">🎤 {t("نگه دار و بگو", "Hold and say")}</span>
                </div>
              </article>
            );
          })}
        </>
      ) : null}
    </>
  );
}

function PlayClip({ range, label, onPlay }: { range: { startMs: number; endMs: number } | null; label: string; onPlay: (startMs: number, endMs: number) => void }): React.ReactElement | null {
  if (!range) return null;
  return (
    <button type="button" className="ph-evidence" onClick={() => onPlay(range.startMs, range.endMs)} title={`${formatMs(range.startMs)} → ${formatMs(range.endMs)}`}>
      ▶ {label}
    </button>
  );
}

/** Same seeded order on every render (the app seeds its shuffle with the question id). */
function seeded<T>(items: readonly T[], seed: string): T[] {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index += 1) value = Math.imul(value ^ seed.charCodeAt(index), 16777619);
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    value = Math.imul(value ^ (value >>> 15), 2246822507) >>> 0;
    const pick = value % (index + 1);
    [out[index], out[pick]] = [out[pick], out[index]];
  }
  return out;
}

function QuestionSim({
  question,
  draft,
  clip,
  onPlay,
}: {
  question: Question;
  draft: DraftContent;
  clip: (ids: readonly string[]) => { startMs: number; endMs: number } | null;
  onPlay: (startMs: number, endMs: number) => void;
}): React.ReactElement {
  const { t } = useLang();
  const [shown, setShown] = useState(false);
  const listening = !!question.listen;
  const range = clip(question.listen?.lineIds ?? (question.lineId ? [question.lineId] : []));
  const heard = (question.listen?.lineIds ?? []).map((id) => draft.lyrics.find((line) => line.id === id)?.text ?? "").join(" ");
  return (
    <article className="ph-card">
      <div className="ph-practice-row">
        <span className="ph-chip">{question.skillFa}</span>
        {listening ? <span className="ph-chip ph-chip-listen">🎧 {t("شنیداری", "Listening")}</span> : null}
      </div>
      <strong className="ph-question">{question.promptFa}</strong>
      {listening ? (
        <div className="ph-practice-row">
          <PlayClip range={range} label={t("پخش تکهٔ آهنگ", "Play the clip")} onPlay={onPlay} />
          {!range ? <span className="ph-muted">{t("خط‌ها هنوز سینک نشده‌اند", "lines not synced yet")}</span> : null}
          {!shown ? <span className="ph-muted">{t("متن تا پاسخ پنهان است", "text hidden until the answer")}</span> : null}
        </div>
      ) : null}
      {question.type === "choice" ? (
        <div className="ph-options">
          {question.options.map((option) => (
            <span key={option.id} className={`ph-option${shown && option.id === question.correctId ? " is-right" : ""}`}>
              {option.fa}
            </span>
          ))}
        </div>
      ) : null}
      {question.type === "order" ? (
        <div className="ph-options" dir={question.chunksLanguage === "fa" ? "rtl" : "ltr"}>
          {seeded([...question.chunks, ...(question.extraChunks ?? [])], question.id).map((chunk) => (
            <span key={chunk.id} className={`ph-option${shown && question.chunks.some((item) => item.id === chunk.id) ? " is-right" : ""}`}>
              {chunk.text}
            </span>
          ))}
        </div>
      ) : null}
      {question.type === "typing" ? (
        <div dir="ltr" className="ph-context">
          {question.context}
        </div>
      ) : null}
      {question.type === "match" ? (
        <div className="ph-options">
          {question.pairs.map((pair) => (
            <span key={pair.id} className="ph-option">
              {pair.text} ↔ {pair.fa}
            </span>
          ))}
        </div>
      ) : null}
      {question.type === "speak" ? (
        <div className="ph-practice-row">
          <span dir="ltr">{question.text}</span>
          <span className="ph-chip">🎤 {t("نگه دار و بگو", "Hold and say")}</span>
        </div>
      ) : null}
      <button type="button" className="ph-evidence" onClick={() => setShown((value) => !value)}>
        {shown ? t("پنهان کردن پاسخ", "Hide the answer") : t("نشان دادن پاسخ", "Show the answer")}
      </button>
      {shown ? (
        <div className="ph-takeaway">
          {listening && heard ? <div dir="ltr">{heard}</div> : null}
          {question.type === "order" ? <div dir={question.chunksLanguage === "fa" ? "rtl" : "ltr"}>{question.chunks.map((chunk) => chunk.text).join(" ")}</div> : null}
          {question.type === "typing" ? <div dir="ltr">{question.accepted.join(" / ")}</div> : null}
          {question.translationFa ? <div>{question.translationFa}</div> : null}
          <div>{question.explanationFa}</div>
        </div>
      ) : null}
    </article>
  );
}

function GapGameSim({
  draft,
  clip,
  onPlay,
}: {
  draft: DraftContent;
  clip: (ids: readonly string[]) => { startMs: number; endMs: number } | null;
  onPlay: (startMs: number, endMs: number) => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const levels = GAP_LEVELS.filter((level) => (draft.gapFill?.levels?.[level] ?? []).length > 0);
  const [picked, setPicked] = useState<GapLevel | null>(null);
  if (!levels.length) return null;
  const level = picked && levels.includes(picked) ? picked : levels[0];
  const rows = draft.gapFill?.levels?.[level] ?? [];
  return (
    <>
      <div className="ph-section-title">{t("گوش بده و کامل کن", "Listen and fill in")}</div>
      <div className="ph-practice-row">
        {levels.map((item) => (
          <button key={item} type="button" className={`ph-pill${item === level ? " is-on" : ""}`} onClick={() => setPicked(item)}>
            {t(GAP_LEVEL_LABEL[item].fa, GAP_LEVEL_LABEL[item].en)}
          </button>
        ))}
      </div>
      {rows.map((row) => {
        const line = draft.lyrics.find((item) => item.id === row.lineId);
        if (!line) return null;
        const hidden = new Set(row.tokens);
        const answers = line.tokens.filter((token, index) => hidden.has(index) && isWordSurface(token.surface)).map((token) => token.surface);
        return (
          <article key={row.lineId} className="ph-card">
            <div dir="ltr">
              {line.tokens.map((token, index) => (
                <span key={index} className={hidden.has(index) ? "ph-gap" : undefined}>
                  {hidden.has(index) ? "____" : token.surface}{" "}
                </span>
              ))}
            </div>
            <div className="ph-practice-row">
              <PlayClip range={clip([row.lineId])} label={t("بشنو", "Listen")} onPlay={onPlay} />
              {level === "hard" ? (
                <span className="ph-muted">{t("در سطح سخت تایپ می‌کند", "typed at the hard level")}</span>
              ) : (
                <span className="ph-options" dir="ltr">
                  {seeded([...answers.slice(0, 1), ...(row.distractors ?? []).slice(0, 3)], row.lineId).map((choice) => (
                    <span key={choice} className="ph-option">
                      {choice}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </article>
        );
      })}
    </>
  );
}
