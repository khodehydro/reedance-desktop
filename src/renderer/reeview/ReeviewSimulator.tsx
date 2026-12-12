import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Film, Headphones, Volume2 } from "lucide-react";
import { formatTimecode, REEVIEW_NOTE_LABELS, type ReeviewCard, type ReeviewLine } from "@shared/reeview";
import type { Question } from "@shared/types";
import { useLang } from "../i18n";
import { Badge, Callout } from "../components/ui";
import type { ReeviewApi } from "./useReeview";

/**
 * Phone simulator «پیش‌نمایش» (1.0.50): what the Android app shows. The film
 * list → a card: its clip, then the sentences. Tapping a sentence plays only
 * that sentence's sound from the film (an audio element on the clip; the
 * picture is not shown). Tabs: sentences with their translation,
 * word-by-word, vocabulary, grammar and idioms, notes, practice.
 *
 * Before the cut the simulator plays from the linked film at the card's
 * absolute times; after the cut it plays the clip at clip-relative times,
 * exactly as the app will.
 */

type View = "lines" | "words" | "vocab" | "grammar" | "notes" | "quiz";

function QuestionPreview({ question, onPlay }: { question: Question; onPlay?: () => void }): React.ReactElement {
  const { t } = useLang();
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  return (
    <div className="rv-q">
      <div className="rv-q-head">
        <Badge tone="muted">{question.skillFa}</Badge>
        {onPlay ? (
          <button className="rv-sim-icon" onClick={onPlay} title={t("پخش جمله", "Play sentence")}>
            <Volume2 size={14} />
          </button>
        ) : null}
      </div>
      <p className="rv-q-prompt">{question.promptFa}</p>
      {question.context ? (
        <p className="rv-q-context" dir="ltr">
          {question.context}
        </p>
      ) : null}
      {question.type === "choice" ? (
        <div className="rv-q-options">
          {question.options.map((option) => (
            <button
              key={option.id}
              className={`rv-q-option${picked === option.id ? (option.id === question.correctId ? " is-right" : " is-wrong") : ""}${picked && option.id === question.correctId ? " is-right" : ""}`}
              onClick={() => setPicked(option.id)}
              disabled={picked !== null}
              dir="auto"
            >
              {option.fa}
            </button>
          ))}
        </div>
      ) : question.type === "order" ? (
        <div className="rv-q-chips" dir="ltr">
          {(question.presentationOrder ?? question.chunks.map((chunk) => chunk.id)).map((id) => (
            <span key={id} className="rv-chip">
              {question.chunks.find((chunk) => chunk.id === id)?.text}
            </span>
          ))}
        </div>
      ) : question.type === "match" ? (
        <div className="rv-q-match">
          {question.pairs.map((pair) => (
            <span key={pair.id} className="rv-chip" dir="auto">
              {pair.text} ↔ {shown ? pair.fa : "…"}
            </span>
          ))}
        </div>
      ) : (
        <p className="rv-q-context" dir="ltr">
          {shown ? question.accepted.join(" / ") : "______"}
        </p>
      )}
      {question.type !== "choice" ? (
        <button className="rv-q-reveal" onClick={() => setShown(!shown)}>
          {shown ? t("پنهان کردن پاسخ", "Hide answer") : t("نمایش پاسخ", "Show answer")}
        </button>
      ) : null}
      {picked || shown ? <p className="rv-q-explain">{question.explanationFa}</p> : null}
    </div>
  );
}

export function ReeviewSimulator({
  rv,
  selected,
  onSelect,
}: {
  rv: ReeviewApi;
  selected: string;
  onSelect: (cardId: string) => void;
}): React.ReactElement | null {
  const { t } = useLang();
  const { draft, state } = rv;
  const [open, setOpen] = useState<string | null>(selected || null);
  const [view, setView] = useState<View>("lines");
  const [showFa, setShowFa] = useState(true);
  const [playingLine, setPlayingLine] = useState<string | null>(null);
  const [wordTip, setWordTip] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const stopAt = useRef<number | null>(null);

  useEffect(() => {
    if (selected) setOpen(selected);
  }, [selected]);

  const card: ReeviewCard | undefined = draft?.cards.find((item) => item.id === open);
  const clipUrl = card ? (state?.urls.clips[card.id] ?? null) : null;
  const clipFresh = !!(card && state?.doc.clips[card.id] && state.doc.clips[card.id].startMs === card.startMs && state.doc.clips[card.id].endMs === card.endMs);
  const sourceUrl = clipUrl && clipFresh ? clipUrl : (state?.urls.video ?? null);
  // Clip-relative in the clip, absolute in the film.
  const offsetMs = clipUrl && clipFresh ? (card?.startMs ?? 0) : 0;

  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    let frame = 0;
    const tick = (): void => {
      if (stopAt.current !== null && element.currentTime * 1000 >= stopAt.current) {
        element.pause();
        stopAt.current = null;
        setPlayingLine(null);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [sourceUrl]);

  const playLine = useCallback(
    (line: ReeviewLine) => {
      const element = audio.current;
      if (!element || !sourceUrl) return;
      if (playingLine === line.id && !element.paused) {
        element.pause();
        setPlayingLine(null);
        return;
      }
      element.currentTime = Math.max(0, (line.startMs - offsetMs) / 1000);
      stopAt.current = line.endMs - offsetMs;
      setPlayingLine(line.id);
      void element.play().catch(() => setPlayingLine(null));
    },
    [sourceUrl, offsetMs, playingLine],
  );

  if (!draft || !state) return null;
  const speakers = new Map(draft.speakers.map((speaker) => [speaker.id, speaker]));
  const lineById = (id: string | undefined): ReeviewLine | undefined => (id ? card?.lines.find((line) => line.id === id) : undefined);

  return (
    <div className="rv-sim-wrap">
      <div className="rv-phone" dir="rtl">
        <audio ref={audio} src={sourceUrl ?? undefined} preload="auto" onPause={() => setPlayingLine(null)} />
        {!card ? (
          <div className="rv-sim-screen">
            <header className="rv-sim-top">
              <strong>{draft.title.fa}</strong>
              <small dir="ltr">
                {draft.work.originalTitle}
                {draft.work.year ? ` · ${draft.work.year}` : ""}
              </small>
            </header>
            <p className="rv-sim-summary">{draft.summaryFa}</p>
            <div className="rv-sim-cards">
              {draft.cards.map((item, index) => (
                <button key={item.id} className="rv-sim-card" onClick={() => setOpen(item.id)}>
                  <span className="rv-sim-num">{index + 1}</span>
                  <span className="rv-sim-card-text">
                    <strong>{item.titleFa}</strong>
                    <small>
                      {item.lines.length} {t("جمله", "lines")} · {Math.round((item.endMs - item.startMs) / 1000)} {t("ثانیه", "s")}
                    </small>
                  </span>
                  <Film size={16} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rv-sim-screen">
            <header className="rv-sim-top rv-sim-top-row">
              <button className="rv-sim-icon" onClick={() => setOpen(null)} title={t("بازگشت", "Back")}>
                <ChevronLeft size={18} style={{ transform: "scaleX(-1)" }} />
              </button>
              <span>
                <strong>{card.titleFa}</strong>
                <small dir="ltr">{card.titleEn}</small>
              </span>
            </header>
            {clipUrl && clipFresh ? (
              <video className="rv-sim-video" src={clipUrl} controls preload="metadata" />
            ) : (
              <div className="rv-sim-noclip">
                <Film size={20} aria-hidden="true" />
                <span>
                  {state.urls.video
                    ? t("کلیپ این کارت هنوز بریده نشده؛ صدای جمله‌ها از خود فیلم پخش می‌شود.", "This card's clip is not cut yet; sentences play from the film.")
                    : t("کلیپ و فیلم در دسترس نیست؛ فقط متن دیده می‌شود.", "No clip or film; text only.")}
                </span>
              </div>
            )}
            <p className="rv-sim-context">{card.contextFa}</p>
            <nav className="rv-sim-tabs">
              {(
                [
                  ["lines", t("جمله‌ها", "Sentences")],
                  ["words", t("کلمه‌به‌کلمه", "Words")],
                  ["vocab", t("واژگان", "Vocab")],
                  ["grammar", t("گرامر", "Grammar")],
                  ["notes", t("نکته‌ها", "Notes")],
                  ["quiz", t("تمرین", "Practice")],
                ] as [View, string][]
              ).map(([id, label]) => (
                <button key={id} className={view === id ? "is-on" : ""} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </nav>

            {view === "lines" ? (
              <div className="rv-sim-lines">
                <label className="rv-sim-switch">
                  <input type="checkbox" checked={showFa} onChange={(event) => setShowFa(event.target.checked)} /> {t("نمایش ترجمه", "Show translation")}
                </label>
                {card.lines.map((line) => (
                  <button
                    key={line.id}
                    className={`rv-sim-line${playingLine === line.id ? " is-playing" : ""}`}
                    onClick={() => playLine(line)}
                    disabled={!sourceUrl}
                  >
                    <span className="rv-sim-speaker">
                      <Headphones size={13} aria-hidden="true" /> {speakers.get(line.speakerId)?.nameFa ?? speakers.get(line.speakerId)?.name ?? line.speakerId}
                    </span>
                    <span className="rv-sim-text" dir="ltr">
                      {line.text}
                    </span>
                    {showFa ? <span className="rv-sim-fa">{line.translationFa}</span> : null}
                    {line.noteFa ? <span className="rv-sim-note">{line.noteFa}</span> : null}
                  </button>
                ))}
              </div>
            ) : view === "words" ? (
              <div className="rv-sim-lines">
                {card.lines.map((line) => (
                  <div key={line.id} className="rv-sim-wbw">
                    <button className="rv-sim-icon" onClick={() => playLine(line)} disabled={!sourceUrl} title={t("پخش جمله", "Play sentence")}>
                      <Volume2 size={14} />
                    </button>
                    <div className="rv-sim-tokens" dir="ltr">
                      {line.tokens.map((token, index) => {
                        const key = `${line.id}:${index}`;
                        return (
                          <button
                            key={key}
                            className={`rv-token-chip${wordTip === key ? " is-on" : ""}`}
                            onClick={() => setWordTip(wordTip === key ? null : key)}
                          >
                            <span>{token.surface}</span>
                            <small dir="rtl">{token.translationFa}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : view === "vocab" ? (
              <div className="rv-sim-list">
                {card.vocabulary.length === 0 ? <p className="rv-sim-empty">{t("واژه‌ای ندارد", "No words")}</p> : null}
                {card.vocabulary.map((word) => (
                  <div key={word.lexemeId} className="rv-sim-item">
                    <strong dir="ltr">
                      {word.lemma} {word.ipa ? <small className="mono">/{word.ipa}/</small> : null}
                    </strong>
                    <span>{word.translationFa}</span>
                    <small dir="ltr">{word.example.text}</small>
                    <small>{word.example.translationFa}</small>
                  </div>
                ))}
              </div>
            ) : view === "grammar" ? (
              <div className="rv-sim-list">
                {card.grammar.map((item) => (
                  <div key={item.id} className="rv-sim-item">
                    <Badge tone="info">{item.tagFa}</Badge>
                    <strong>{item.titleFa}</strong>
                    <span className="rv-sim-body">{item.bodyFa}</span>
                    <small dir="ltr">{item.example.text}</small>
                    <small>{item.example.translationFa}</small>
                    {(item.lineIds ?? []).map((id) => {
                      const line = lineById(id);
                      return line ? (
                        <button key={id} className="rv-sim-ref" onClick={() => playLine(line)} dir="ltr">
                          <Volume2 size={12} /> {line.text}
                        </button>
                      ) : null;
                    })}
                  </div>
                ))}
                {card.idioms.map((item) => (
                  <div key={item.id} className="rv-sim-item">
                    <Badge tone="muted">{t("اصطلاح", "Idiom")}</Badge>
                    <strong dir="ltr">{item.text}</strong>
                    <span>{item.translationFa}</span>
                    {item.contextFa ? <small>{item.contextFa}</small> : null}
                  </div>
                ))}
                {card.grammar.length + card.idioms.length === 0 ? <p className="rv-sim-empty">{t("گرامر یا اصطلاحی ندارد", "No grammar or idioms")}</p> : null}
              </div>
            ) : view === "notes" ? (
              <div className="rv-sim-list">
                {card.notes.length === 0 ? <p className="rv-sim-empty">{t("نکته‌ای ندارد", "No notes")}</p> : null}
                {card.notes.map((note) => (
                  <div key={note.id} className={`rv-sim-item rv-note-${note.kind}`}>
                    <Badge tone="info">{t(REEVIEW_NOTE_LABELS[note.kind].fa, REEVIEW_NOTE_LABELS[note.kind].en)}</Badge>
                    <strong>{note.titleFa}</strong>
                    <span className="rv-sim-body">{note.bodyFa}</span>
                    {note.lineIds.map((id) => {
                      const line = lineById(id);
                      return line ? (
                        <button key={id} className="rv-sim-ref" onClick={() => playLine(line)} dir="ltr">
                          <Volume2 size={12} /> {line.text}
                        </button>
                      ) : null;
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rv-sim-list">
                {card.questions.length === 0 ? <p className="rv-sim-empty">{t("تمرینی ندارد", "No practice")}</p> : null}
                {card.questions.map((question) => {
                  const line = lineById(question.lineId);
                  return <QuestionPreview key={question.id} question={question} onPlay={line && sourceUrl ? () => playLine(line) : undefined} />;
                })}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="rv-sim-side">
        <Callout tone="info" title={t("این پیش‌نمایش چه نشان می‌دهد", "What this preview shows")}>
          {t(
            "روی هر جمله بزنید: فقط صدای همان جمله از خود فیلم پخش می‌شود و تصویر نشان داده نمی‌شود. اگر کلیپ کارت بریده شده باشد، صدا از کلیپ و با زمان نسبی پخش می‌شود (دقیقاً مثل اپ)؛ وگرنه از فیلم اصلی.",
            "Tap a sentence: only its sound plays, from the film itself, without the picture. With a cut clip it plays from the clip at clip-relative times (exactly as the app); otherwise from the film.",
          )}
        </Callout>
        {card ? (
          <div className="rv-sim-meta small">
            <div>
              {t("کارت", "Card")} <span className="mono">{card.id}</span> ·{" "}
              <span dir="ltr" className="mono">
                {formatTimecode(card.startMs)} – {formatTimecode(card.endMs)}
              </span>
            </div>
            <div>
              {clipUrl && clipFresh
                ? t("پخش از کلیپ بریده‌شده", "playing from the cut clip")
                : sourceUrl
                  ? t("پخش از فیلم اصلی", "playing from the film")
                  : t("بدون صدا", "no sound")}
            </div>
            <div className="rv-sim-jump">
              {draft.cards.map((item) => (
                <button key={item.id} className={`rv-pick${item.id === card.id ? " is-on" : ""}`} onClick={() => onSelect(item.id)}>
                  {item.id.replace("c-", "")}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
