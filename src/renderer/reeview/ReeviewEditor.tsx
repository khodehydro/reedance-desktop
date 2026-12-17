import React, { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Braces, Plus, Scissors, Trash2, Wand2 } from "lucide-react";
import {
  cardIssues,
  emptyLine,
  formatTimecode,
  renumberDraft,
  tokensFollowText,
  tokensFromText,
  type ReeviewCard,
  type ReeviewDraft,
  type ReeviewLine,
} from "@shared/reeview";
import { pruneCardLines, pruneLines, pruneSpeakers } from "@shared/reeviewCensor";
import {
  NOTE_KIND_LABELS,
  authoringNoteKinds,
  SENTENCE_KIND_LABELS,
  SENTENCE_KINDS,
  type GrammarItem,
  type Note,
  type Question,
  type Sentence,
  type Token,
  type Word,
} from "@shared/types";
import { useLang } from "../i18n";
import { Badge, Button, Select, Tabs, useToast } from "../components/ui";
import type { ReeviewApi } from "./useReeview";

/**
 * Content editor «محتوا» (1.0.50): everything the content agent wrote can be
 * read and changed here — film details, speakers, every card's title and
 * context, sentences (text, translations, word-by-word tokens, notes),
 * vocabulary, grammar, sentences & expressions, notes and questions. Each item also opens as
 * raw JSON for the fields that have no form.
 */

type Part = "lines" | "vocabulary" | "grammar" | "sentences" | "notes" | "questions";

function Txt({
  label,
  value,
  onChange,
  dir = "auto",
  rows,
  mono,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  dir?: "ltr" | "rtl" | "auto";
  rows?: number;
  mono?: boolean;
}): React.ReactElement {
  return (
    <label className="rv-field">
      <span>{label}</span>
      {rows ? (
        <textarea
          className={`input textarea${mono ? " mono" : ""}`}
          rows={rows}
          dir={dir}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
        />
      ) : (
        <input className={`input${mono ? " mono" : ""}`} dir={dir} value={value} onChange={(event) => onChange(event.target.value)} spellCheck={false} />
      )}
    </label>
  );
}

/** Raw JSON of one item; applied only when it parses and keeps its id. */
function JsonBox<T extends object>({ value, onApply, idKey }: { value: T; onApply: (next: T) => void; idKey?: keyof T }): React.ReactElement {
  const { t } = useLang();
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setText(JSON.stringify(value, null, 2)), [value]);
  return (
    <div className="rv-json">
      <textarea
        className="input textarea mono"
        dir="ltr"
        rows={Math.min(18, text.split("\n").length + 1)}
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
      />
      <div className="rv-json-foot">
        {problem ? (
          <span className="tiny bad-text">{problem}</span>
        ) : (
          <span className="tiny muted">{t("بعد از ویرایش «اعمال» بزنید", "Press apply after editing")}</span>
        )}
        <Button
          size="sm"
          onClick={() => {
            try {
              const parsed = JSON.parse(text) as T;
              if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(t("باید یک شیء JSON باشد", "must be a JSON object"));
              if (idKey && parsed[idKey] !== value[idKey]) throw new Error(t("شناسه (id) را اینجا عوض نکنید", "do not change the id here"));
              setProblem(null);
              onApply(parsed);
            } catch (error) {
              setProblem(error instanceof Error ? error.message : String(error));
            }
          }}
        >
          {t("اعمال", "Apply")}
        </Button>
      </div>
    </div>
  );
}

function ItemShell({
  title,
  badge,
  children,
  json,
  onRemove,
  onUp,
  onDown,
}: {
  title: React.ReactNode;
  badge?: React.ReactNode;
  children: React.ReactNode;
  json: React.ReactNode;
  onRemove: () => void;
  onUp?: () => void;
  onDown?: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const [raw, setRaw] = useState(false);
  return (
    <div className="rv-item">
      <div className="rv-item-head">
        <strong dir="auto">{title}</strong>
        {badge}
        <span className="rv-item-actions">
          {onUp ? (
            <button className="rv-icon" onClick={onUp} title={t("بالا", "Up")}>
              <ArrowUp size={14} />
            </button>
          ) : null}
          {onDown ? (
            <button className="rv-icon" onClick={onDown} title={t("پایین", "Down")}>
              <ArrowDown size={14} />
            </button>
          ) : null}
          <button className={`rv-icon${raw ? " is-on" : ""}`} onClick={() => setRaw(!raw)} title="JSON">
            <Braces size={14} />
          </button>
          <button className="rv-icon rv-danger" onClick={onRemove} title={t("حذف", "Remove")}>
            <Trash2 size={14} />
          </button>
        </span>
      </div>
      {raw ? json : children}
    </div>
  );
}

function move<T>(list: readonly T[], index: number, delta: number): T[] {
  const next = list.slice();
  const target = index + delta;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function TokensEditor({ line, onChange }: { line: ReeviewLine; onChange: (tokens: Token[]) => void }): React.ReactElement {
  const { t } = useLang();
  const ok = tokensFollowText(line.text, line.tokens);
  return (
    <div className="rv-tokens">
      <div className="rv-tokens-head">
        <span className="tiny muted">{t("کلمه‌به‌کلمه", "Word by word")}</span>
        {!ok ? <Badge tone="bad">{t("کلمه‌ها با متن جمله نمی‌خوانند", "tokens do not follow the text")}</Badge> : null}
        <Button
          size="sm"
          icon={Wand2}
          onClick={() => onChange(tokensFromText(line.text, line.tokens))}
          title={t("کلمه‌ها را از متن جمله دوباره می‌سازد؛ معنی کلمه‌های تکراری حفظ می‌شود", "Rebuilds tokens from the text; meanings of known words are kept")}
        >
          {t("ساخت از متن", "From text")}
        </Button>
      </div>
      <div className="rv-token-grid">
        {line.tokens.map((token, index) => (
          <div key={index} className="rv-token">
            <input
              className="input mono"
              dir="ltr"
              value={token.surface}
              onChange={(event) => onChange(line.tokens.map((item, at) => (at === index ? { ...item, surface: event.target.value } : item)))}
            />
            <input
              className="input"
              dir="rtl"
              value={token.translationFa}
              placeholder="فا"
              onChange={(event) => onChange(line.tokens.map((item, at) => (at === index ? { ...item, translationFa: event.target.value } : item)))}
            />
            <input
              className="input"
              dir="ltr"
              value={token.translationEn}
              placeholder="en"
              onChange={(event) => onChange(line.tokens.map((item, at) => (at === index ? { ...item, translationEn: event.target.value } : item)))}
            />
            <input
              className="input mono tiny"
              dir="ltr"
              value={token.lexemeId ?? ""}
              placeholder="lexemeId"
              onChange={(event) =>
                onChange(
                  line.tokens.map((item, at) =>
                    at === index ? { ...withoutLexeme(item), ...(event.target.value ? { lexemeId: event.target.value } : {}) } : item,
                  ),
                )
              }
            />
            <button className="rv-icon rv-danger" onClick={() => onChange(line.tokens.filter((_, at) => at !== index))} title={t("حذف", "Remove")}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        <button className="rv-add-token" onClick={() => onChange([...line.tokens, { surface: "…", translationFa: "…", translationEn: "…" }])}>
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}

function withoutLexeme(token: Token): Token {
  const { lexemeId: _drop, ...rest } = token;
  void _drop;
  return rest;
}

function LineIdPicker({
  card,
  value,
  onChange,
  single,
}: {
  card: ReeviewCard;
  value: string[];
  onChange: (ids: string[]) => void;
  single?: boolean;
}): React.ReactElement {
  return (
    <div className="rv-line-picks">
      {card.lines.map((line) => {
        const on = value.includes(line.id);
        return (
          <button
            key={line.id}
            className={`rv-pick${on ? " is-on" : ""}`}
            title={line.text}
            onClick={() =>
              onChange(
                single
                  ? on
                    ? []
                    : [line.id]
                  : on
                    ? value.filter((id) => id !== line.id)
                    : [...value, line.id].sort((a, b) => card.lines.findIndex((l) => l.id === a) - card.lines.findIndex((l) => l.id === b)),
              )
            }
          >
            {line.id.replace(`${card.id}-`, "")}
          </button>
        );
      })}
    </div>
  );
}

const newWord = (language: string, count: number): Word => ({
  lexemeId: `${language}:new-word-${count + 1}`,
  lemma: "…",
  normalizedKey: "…",
  translationFa: "…",
  translationEn: "…",
  example: { text: "…", translationFa: "…", translationEn: "…" },
});

const newGrammar = (card: ReeviewCard): GrammarItem => ({
  id: `${card.id}-g-${card.grammar.length + 1}`,
  tagFa: "…",
  tagEn: "…",
  titleFa: "…",
  titleEn: "…",
  bodyFa: "…",
  bodyEn: "…",
  example: { text: "…", translationFa: "…", translationEn: "…" },
  lineIds: card.lines[0] ? [card.lines[0].id] : [],
});

const newSentence = (card: ReeviewCard): Sentence => ({
  id: `${card.id}-s-${card.sentences.length + 1}`,
  kind: "idiom",
  text: "…",
  translationFa: "…",
  translationEn: "…",
  ...(card.lines[0] ? { lineId: card.lines[0].id } : {}),
});

const newNote = (card: ReeviewCard): Note => ({
  id: `${card.id}-n-${card.notes.length + 1}`,
  kind: "culture",
  titleFa: "…",
  titleEn: "…",
  bodyFa: "…",
  bodyEn: "…",
  lineIds: card.lines[0] ? [card.lines[0].id] : [],
});

const newQuestion = (card: ReeviewCard): Question => ({
  id: `${card.id}-q-${card.questions.length + 1}`,
  type: "choice",
  skillFa: "شنیدن",
  skillEn: "Listening",
  promptFa: "…",
  promptEn: "…",
  explanationFa: "…",
  explanationEn: "…",
  ...(card.lines[0] ? { lineId: card.lines[0].id } : {}),
  options: [
    { id: "a", fa: "…", en: "…" },
    { id: "b", fa: "…", en: "…" },
  ],
  correctId: "a",
});

export function ReeviewEditor({ rv, selected, onSelect }: { rv: ReeviewApi; selected: string; onSelect: (cardId: string) => void }): React.ReactElement | null {
  const { t } = useLang();
  const toast = useToast();
  const [part, setPart] = useState<Part>("lines");
  const [showFilm, setShowFilm] = useState(false);
  const { draft } = rv;
  if (!draft) return null;
  const card = draft.cards.find((item) => item.id === selected) ?? draft.cards[0];
  const set = <K extends keyof ReeviewCard>(key: K, value: ReeviewCard[K]): void => rv.updateCard(card.id, (current) => ({ ...current, [key]: value }));
  const setFilm = (change: (current: ReeviewDraft) => ReeviewDraft): void => rv.update(change);
  const issues = cardIssues(rv.issues, card.id);
  const speakerOptions = draft.speakers.map((speaker) => ({ value: speaker.id, label: speaker.nameFa ? `${speaker.name} (${speaker.nameFa})` : speaker.name }));

  /** `flagIndex`: a card made in the studio has guessed times, so it starts as «نیاز به اصلاح» (1.0.53). */
  const restructure = (next: ReeviewDraft, selectAfter: number, flagIndex?: number): void => {
    const { draft: renumbered, renamed } = renumberDraft(next);
    const flagged = flagIndex === undefined ? undefined : renumbered.cards[flagIndex]?.id;
    rv.update(() => renumbered, {
      renamed,
      history: "step",
      ...(flagged ? { timing: (value) => ({ ...value, needsFix: [...value.needsFix.filter((id) => id !== flagged), flagged] }) } : {}),
    });
    onSelect(renumbered.cards[Math.max(0, Math.min(renumbered.cards.length - 1, selectAfter))]?.id ?? "c-1");
  };

  const addCardAfter = (): void => {
    const index = draft.cards.findIndex((item) => item.id === card.id);
    const nextCard = draft.cards[index + 1];
    const startMs = card.endMs + 2000;
    const endMs = Math.min(nextCard ? nextCard.startMs - 1000 : startMs + 20_000, startMs + 20_000);
    if (endMs - startMs < 5000) {
      toast.push(t("بعد از این کارت جای کافی نیست (کارت‌ها به ترتیب فیلم‌اند)", "Not enough room after this card (cards follow the film order)"), "warn");
      return;
    }
    const blank: ReeviewCard = {
      id: `c-${index + 2}`,
      titleFa: "کارت تازه",
      titleEn: "New card",
      contextFa: "…",
      startMs,
      endMs,
      lines: [],
      vocabulary: [],
      grammar: [],
      sentences: [],
      notes: [],
      questions: [],
    };
    blank.lines = [emptyLine(blank, draft.speakers[0]?.id ?? "s-1", startMs + 600)];
    const cards = draft.cards.slice();
    cards.splice(index + 1, 0, blank);
    restructure({ ...draft, cards }, index + 1, index + 1);
  };

  const removeCard = (): void => {
    if (draft.cards.length <= 1) return;
    if (
      !window.confirm(
        t(
          `کارت ${card.id} «${card.titleFa}» حذف شود؟ کارت‌های بعدی دوباره شماره می‌خورند.`,
          `Delete card ${card.id} "${card.titleFa}"? Later cards are renumbered.`,
        ),
      )
    )
      return;
    const index = draft.cards.findIndex((item) => item.id === card.id);
    // 1.0.56: a speaker left with no sentence goes too (R-checks stay clean); renumbering moves clips, marks and reels.
    restructure(pruneSpeakers({ ...draft, cards: draft.cards.filter((item) => item.id !== card.id) }).draft, index);
  };

  const updateLine = (lineId: string, change: (line: ReeviewLine) => ReeviewLine): void =>
    set(
      "lines",
      card.lines.map((line) => (line.id === lineId ? change(line) : line)),
    );
  /** 1.0.56: the same cascade as censorship (vocabulary, grammar, notes, questions… of the sentence go too), without cutting the clip. */
  const removeLine = (lineId: string): void => {
    const { items } = pruneCardLines(card, new Set([lineId]));
    if (
      items.length > 0 &&
      !window.confirm(
        t(
          `با این جمله این‌ها هم حذف می‌شوند:\n${items.map((item) => `• ${item.fa}`).join("\n")}\nادامه؟ (واگرد برمی‌گرداند)`,
          `These go with the sentence:\n${items.map((item) => `• ${item.en}`).join("\n")}\nContinue? (undo brings them back)`,
        ),
      )
    )
      return;
    const index = draft.cards.findIndex((item) => item.id === card.id);
    restructure(pruneLines(draft, card.id, [lineId]), index);
  };
  const addLine = (): void => {
    const last = card.lines[card.lines.length - 1];
    const start = last ? last.endMs + 200 : card.startMs + 600;
    set("lines", [...card.lines, emptyLine(card, last?.speakerId ?? draft.speakers[0]?.id ?? "s-1", start)]);
  };
  const splitLine = (line: ReeviewLine): void => {
    const words = line.text.split(/\s+/);
    if (words.length < 2) return;
    const half = Math.ceil(words.length / 2);
    const middle = Math.round((line.startMs + line.endMs) / 2);
    const firstText = words.slice(0, half).join(" ");
    const secondText = words.slice(half).join(" ");
    const first: ReeviewLine = { ...line, text: firstText, endMs: middle, tokens: tokensFromText(firstText, line.tokens) };
    const second: ReeviewLine = {
      ...line,
      id: `${line.id}-b`,
      text: secondText,
      startMs: middle,
      tokens: tokensFromText(secondText, line.tokens),
      translationFa: "…",
      translationEn: "…",
    };
    delete second.subtitleText;
    delete second.noteFa;
    const index = draft.cards.findIndex((item) => item.id === card.id);
    const cards = draft.cards.map((item) =>
      item.id === card.id ? { ...item, lines: item.lines.flatMap((current) => (current.id === line.id ? [first, second] : [current])) } : item,
    );
    restructure({ ...draft, cards }, index);
  };

  const listPart = <T extends object>(
    key: "vocabulary" | "grammar" | "sentences" | "notes" | "questions",
    items: T[],
    render: (item: T, index: number, change: (next: T) => void) => React.ReactNode,
    title: (item: T) => React.ReactNode,
    make: () => T,
    idKey?: keyof T,
    badge?: (item: T) => React.ReactNode,
  ): React.ReactElement => (
    <div className="rv-items">
      {items.map((item, index) => {
        const change = (next: T): void => set(key, items.map((current, at) => (at === index ? next : current)) as never);
        return (
          <ItemShell
            key={index}
            title={title(item)}
            badge={badge?.(item)}
            onRemove={() => set(key, items.filter((_, at) => at !== index) as never)}
            onUp={index > 0 ? () => set(key, move(items, index, -1) as never) : undefined}
            onDown={index < items.length - 1 ? () => set(key, move(items, index, 1) as never) : undefined}
            json={<JsonBox value={item} onApply={change} idKey={idKey} />}
          >
            {render(item, index, change)}
          </ItemShell>
        );
      })}
      <Button size="sm" icon={Plus} onClick={() => set(key, [...items, make()] as never)}>
        {t("افزودن", "Add")}
      </Button>
    </div>
  );

  return (
    <div className="rv-editor">
      <aside className="rv-card-list">
        <button className={`rv-card-item rv-film-item${showFilm ? " is-on" : ""}`} onClick={() => setShowFilm(true)}>
          <span className="rv-card-id mono">🎬</span>
          <span className="rv-card-text">
            <strong>{t("مشخصات فیلم و شخصیت‌ها", "Film and characters")}</strong>
            <small>{draft.work.originalTitle}</small>
          </span>
        </button>
        {draft.cards.map((item) => {
          const bad = cardIssues(rv.issues, item.id).filter((issue) => issue.severity === "error").length;
          return (
            <button
              key={item.id}
              className={`rv-card-item${!showFilm && item.id === card.id ? " is-on" : ""}`}
              onClick={() => {
                setShowFilm(false);
                onSelect(item.id);
              }}
            >
              <span className="rv-card-id mono">{item.id}</span>
              <span className="rv-card-text">
                <strong>{item.titleFa}</strong>
                <small>
                  {item.lines.length} {t("جمله", "lines")} · {item.vocabulary.length} {t("واژه", "words")} · {item.questions.length} {t("سؤال", "q")}
                </small>
              </span>
              {bad ? <Badge tone="bad">{bad}</Badge> : null}
            </button>
          );
        })}
      </aside>

      {showFilm ? (
        <div className="rv-edit-body">
          <h3>{t("مشخصات فیلم", "Film details")}</h3>
          <div className="rv-grid-2">
            <Txt
              label={t("عنوان فارسی", "Persian title")}
              dir="rtl"
              value={draft.title.fa}
              onChange={(value) => setFilm((current) => ({ ...current, title: { ...current.title, fa: value } }))}
            />
            <Txt
              label={t("عنوان انگلیسی", "English title")}
              dir="ltr"
              value={draft.title.en}
              onChange={(value) => setFilm((current) => ({ ...current, title: { ...current.title, en: value } }))}
            />
            <Txt
              label={t("نام اصلی اثر", "Original title")}
              dir="ltr"
              value={draft.work.originalTitle}
              onChange={(value) => setFilm((current) => ({ ...current, work: { ...current.work, originalTitle: value } }))}
            />
            <label className="rv-field">
              <span>{t("نوع اثر", "Kind")}</span>
              <Select
                value={draft.work.kind}
                onChange={(value) => setFilm((current) => ({ ...current, work: { ...current.work, kind: value } }))}
                options={[
                  { value: "movie", label: t("فیلم", "Movie") },
                  { value: "animation", label: t("انیمیشن", "Animation") },
                  { value: "series", label: t("سریال", "Series") },
                ]}
              />
            </label>
          </div>
          <Txt
            label={t("خلاصهٔ فارسی (بدون لو دادن پایان)", "Persian summary (no spoilers)")}
            dir="rtl"
            rows={3}
            value={draft.summaryFa}
            onChange={(value) => setFilm((current) => ({ ...current, summaryFa: value }))}
          />
          <Txt
            label={t("خلاصهٔ انگلیسی", "English summary")}
            dir="ltr"
            rows={2}
            value={draft.summaryEn ?? ""}
            onChange={(value) => setFilm((current) => ({ ...current, ...(value ? { summaryEn: value } : { summaryEn: undefined }) }))}
          />
          <p className="tiny muted mono" dir="ltr">
            movieId {draft.movieId} · {draft.targetLanguage} · {draft.level} · subtitle {draft.subtitle.fileName} ({draft.subtitle.cueCount} cues,{" "}
            {draft.subtitle.kind ?? "regular"})
          </p>
          <h3>{t("شخصیت‌ها", "Characters")}</h3>
          <div className="rv-speakers">
            {draft.speakers.map((speaker, index) => (
              <div key={speaker.id} className="rv-speaker">
                <span className="mono tiny">{speaker.id}</span>
                <input
                  className="input"
                  dir="ltr"
                  value={speaker.name}
                  onChange={(event) =>
                    setFilm((current) => ({
                      ...current,
                      speakers: current.speakers.map((item, at) => (at === index ? { ...item, name: event.target.value } : item)),
                    }))
                  }
                />
                <input
                  className="input"
                  dir="rtl"
                  value={speaker.nameFa ?? ""}
                  placeholder="نام فارسی"
                  onChange={(event) =>
                    setFilm((current) => ({
                      ...current,
                      speakers: current.speakers.map((item, at) => (at === index ? { ...item, nameFa: event.target.value || undefined } : item)),
                    }))
                  }
                />
                <Select
                  value={speaker.gender ?? "unknown"}
                  onChange={(value) =>
                    setFilm((current) => ({ ...current, speakers: current.speakers.map((item, at) => (at === index ? { ...item, gender: value } : item)) }))
                  }
                  options={[
                    { value: "male", label: t("مرد", "male") },
                    { value: "female", label: t("زن", "female") },
                    { value: "unknown", label: t("نامشخص", "unknown") },
                  ]}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rv-edit-body">
          <div className="rv-edit-head">
            <h3>
              <span className="mono">{card.id}</span> ·{" "}
              <span dir="ltr" className="mono small">
                {formatTimecode(card.startMs)} – {formatTimecode(card.endMs)}
              </span>
            </h3>
            <span className="rv-item-actions">
              <Button size="sm" icon={Plus} onClick={addCardAfter}>
                {t("کارت بعد از این", "Card after this")}
              </Button>
              <Button size="sm" variant="danger" icon={Trash2} onClick={removeCard} disabled={draft.cards.length <= 1}>
                {t("حذف کارت", "Delete card")}
              </Button>
            </span>
          </div>
          <div className="rv-grid-2">
            <Txt label={t("عنوان فارسی کارت", "Card title (fa)")} dir="rtl" value={card.titleFa} onChange={(value) => set("titleFa", value)} />
            <Txt label={t("عنوان انگلیسی کارت", "Card title (en)")} dir="ltr" value={card.titleEn} onChange={(value) => set("titleEn", value)} />
          </div>
          <Txt
            label={t("زمینهٔ صحنه (فارسی): قبلش چه شده و اینجا چه می‌گذرد", "Scene context (fa)")}
            dir="rtl"
            rows={2}
            value={card.contextFa}
            onChange={(value) => set("contextFa", value)}
          />
          <Txt
            label={t("زمینهٔ صحنه (انگلیسی، اختیاری)", "Scene context (en, optional)")}
            dir="ltr"
            rows={2}
            value={card.contextEn ?? ""}
            onChange={(value) => rv.updateCard(card.id, (current) => ({ ...current, ...(value ? { contextEn: value } : { contextEn: undefined }) }))}
          />

          <Tabs<Part>
            active={part}
            onChange={setPart}
            tabs={[
              { id: "lines", label: t("جمله‌های فیلم", "Film lines"), badge: card.lines.length },
              { id: "vocabulary", label: t("واژگان", "Vocabulary"), badge: card.vocabulary.length },
              { id: "grammar", label: t("گرامر", "Grammar"), badge: card.grammar.length },
              { id: "sentences", label: t("جمله‌ها و اصطلاحات", "Sentences & expressions"), badge: card.sentences.length },
              { id: "notes", label: t("نکته‌ها", "Notes"), badge: card.notes.length },
              { id: "questions", label: t("تمرین", "Practice"), badge: card.questions.length },
            ]}
          />

          {part === "lines" ? (
            <div className="rv-items">
              {card.lines.map((line, index) => (
                <ItemShell
                  key={line.id}
                  title={
                    <>
                      <span className="mono tiny">{line.id}</span> {line.text}
                    </>
                  }
                  onRemove={() => removeLine(line.id)}
                  json={<JsonBox value={line} idKey="id" onApply={(next) => updateLine(line.id, () => next)} />}
                >
                  <div className="rv-line-edit">
                    <div className="rv-grid-3">
                      <label className="rv-field">
                        <span>{t("گوینده", "Speaker")}</span>
                        <Select
                          value={line.speakerId}
                          onChange={(value) => updateLine(line.id, (current) => ({ ...current, speakerId: value }))}
                          options={speakerOptions}
                        />
                      </label>
                      <span className="tiny muted mono rv-line-time" dir="ltr">
                        {formatTimecode(line.startMs)} – {formatTimecode(line.endMs)}
                      </span>
                      <span className="rv-item-actions">
                        <Button size="sm" icon={Scissors} onClick={() => splitLine(line)} disabled={line.text.trim().split(/\s+/).length < 2}>
                          {t("دو نیم", "Split")}
                        </Button>
                      </span>
                    </div>
                    <Txt
                      label={t("متن جمله (همان که گفته می‌شود)", "Sentence (as spoken)")}
                      dir="ltr"
                      value={line.text}
                      onChange={(value) => updateLine(line.id, (current) => ({ ...current, text: value }))}
                    />
                    <Txt
                      label={t("متن زیرنویس (فقط اگر با گفتار فرق دارد)", "Subtitle text (only when it differs from speech)")}
                      dir="ltr"
                      value={line.subtitleText ?? ""}
                      onChange={(value) =>
                        updateLine(line.id, (current) => ({ ...current, ...(value ? { subtitleText: value } : { subtitleText: undefined }) }))
                      }
                    />
                    <div className="rv-grid-2">
                      <Txt
                        label={t("ترجمهٔ فارسی", "Persian")}
                        dir="rtl"
                        value={line.translationFa}
                        onChange={(value) => updateLine(line.id, (current) => ({ ...current, translationFa: value }))}
                      />
                      <Txt
                        label={t("ترجمهٔ انگلیسی", "English")}
                        dir="ltr"
                        value={line.translationEn}
                        onChange={(value) => updateLine(line.id, (current) => ({ ...current, translationEn: value }))}
                      />
                    </div>
                    <Txt
                      label={t("نکتهٔ کوتاه زیر جمله (اختیاری)", "Short note under the sentence (optional)")}
                      dir="rtl"
                      value={line.noteFa ?? ""}
                      onChange={(value) => updateLine(line.id, (current) => ({ ...current, ...(value ? { noteFa: value } : { noteFa: undefined }) }))}
                    />
                    <TokensEditor line={line} onChange={(tokens) => updateLine(line.id, (current) => ({ ...current, tokens }))} />
                    {index === card.lines.length - 1 ? null : <hr className="rv-sep" />}
                  </div>
                </ItemShell>
              ))}
              <Button size="sm" icon={Plus} onClick={addLine} disabled={card.lines.length >= 16}>
                {t("افزودن جمله", "Add sentence")}
              </Button>
            </div>
          ) : part === "vocabulary" ? (
            listPart<Word>(
              "vocabulary",
              card.vocabulary,
              (word, _index, change) => (
                <div className="rv-grid-2">
                  <Txt label="lexemeId" mono dir="ltr" value={word.lexemeId} onChange={(value) => change({ ...word, lexemeId: value })} />
                  <Txt
                    label={t("واژه (پایه)", "Lemma")}
                    dir="ltr"
                    value={word.lemma}
                    onChange={(value) => change({ ...word, lemma: value, normalizedKey: value.toLowerCase().trim() })}
                  />
                  <Txt
                    label={t("معنی فارسی", "Persian")}
                    dir="rtl"
                    value={word.translationFa}
                    onChange={(value) => change({ ...word, translationFa: value })}
                  />
                  <Txt
                    label={t("معنی انگلیسی", "English")}
                    dir="ltr"
                    value={word.translationEn}
                    onChange={(value) => change({ ...word, translationEn: value })}
                  />
                  <Txt
                    label="IPA"
                    dir="ltr"
                    value={word.ipa ?? ""}
                    onChange={(value) => change({ ...word, ...(value ? { ipa: value } : { ipa: undefined }) })}
                  />
                  <Txt
                    label={t("تلفظ فارسی", "Persian reading")}
                    dir="rtl"
                    value={word.faReading ?? ""}
                    onChange={(value) => change({ ...word, ...(value ? { faReading: value } : { faReading: undefined }) })}
                  />
                  <Txt
                    label={t("مثال", "Example")}
                    dir="ltr"
                    value={word.example.text}
                    onChange={(value) => change({ ...word, example: { ...word.example, text: value } })}
                  />
                  <Txt
                    label={t("ترجمهٔ مثال", "Example (fa)")}
                    dir="rtl"
                    value={word.example.translationFa}
                    onChange={(value) => change({ ...word, example: { ...word.example, translationFa: value } })}
                  />
                </div>
              ),
              (word) => `${word.lemma} — ${word.translationFa}`,
              () => newWord(draft.targetLanguage, card.vocabulary.length),
            )
          ) : part === "grammar" ? (
            listPart<GrammarItem>(
              "grammar",
              card.grammar,
              (item, _index, change) => (
                <>
                  <div className="rv-grid-2">
                    <Txt label={t("برچسب فارسی", "Tag (fa)")} dir="rtl" value={item.tagFa} onChange={(value) => change({ ...item, tagFa: value })} />
                    <Txt label={t("برچسب انگلیسی", "Tag (en)")} dir="ltr" value={item.tagEn} onChange={(value) => change({ ...item, tagEn: value })} />
                    <Txt label={t("عنوان فارسی", "Title (fa)")} dir="rtl" value={item.titleFa} onChange={(value) => change({ ...item, titleFa: value })} />
                    <Txt label={t("عنوان انگلیسی", "Title (en)")} dir="ltr" value={item.titleEn} onChange={(value) => change({ ...item, titleEn: value })} />
                  </div>
                  <Txt label={t("توضیح فارسی", "Body (fa)")} dir="rtl" rows={3} value={item.bodyFa} onChange={(value) => change({ ...item, bodyFa: value })} />
                  <Txt
                    label={t("توضیح انگلیسی", "Body (en)")}
                    dir="ltr"
                    rows={2}
                    value={item.bodyEn}
                    onChange={(value) => change({ ...item, bodyEn: value })}
                  />
                  <div className="rv-grid-2">
                    <Txt
                      label={t("مثال", "Example")}
                      dir="ltr"
                      value={item.example.text}
                      onChange={(value) => change({ ...item, example: { ...item.example, text: value } })}
                    />
                    <Txt
                      label={t("ترجمهٔ مثال", "Example (fa)")}
                      dir="rtl"
                      value={item.example.translationFa}
                      onChange={(value) => change({ ...item, example: { ...item.example, translationFa: value } })}
                    />
                  </div>
                  <span className="tiny muted">{t("جمله‌های مربوط", "Related sentences")}</span>
                  <LineIdPicker card={card} value={item.lineIds ?? []} onChange={(ids) => change({ ...item, lineIds: ids })} />
                </>
              ),
              (item) => item.titleFa,
              () => newGrammar(card),
              "id",
            )
          ) : part === "sentences" ? (
            listPart<Sentence>(
              "sentences",
              card.sentences,
              (item, _index, change) => (
                <>
                  <div className="rv-grid-2">
                    <label className="rv-field">
                      <span>{t("نوع", "Kind")}</span>
                      <Select
                        value={item.kind}
                        onChange={(value) => change({ ...item, kind: value })}
                        options={SENTENCE_KINDS.map((kind) => ({ value: kind, label: t(SENTENCE_KIND_LABELS[kind].fa, SENTENCE_KIND_LABELS[kind].en) }))}
                      />
                    </label>
                    <Txt label={t("متن", "Text")} dir="ltr" value={item.text} onChange={(value) => change({ ...item, text: value })} />
                    <Txt
                      label={t("معنی فارسی", "Persian")}
                      dir="rtl"
                      value={item.translationFa}
                      onChange={(value) => change({ ...item, translationFa: value })}
                    />
                    <Txt
                      label={t("معنی انگلیسی", "English")}
                      dir="ltr"
                      value={item.translationEn}
                      onChange={(value) => change({ ...item, translationEn: value })}
                    />
                    <Txt
                      label={t("کاربرد (فارسی)", "Context (fa)")}
                      dir="rtl"
                      value={item.contextFa ?? ""}
                      onChange={(value) => change({ ...item, ...(value ? { contextFa: value } : { contextFa: undefined }) })}
                    />
                    <Txt
                      label={t("کاربرد (انگلیسی)", "Context (en)")}
                      dir="ltr"
                      value={item.contextEn ?? ""}
                      onChange={(value) => change({ ...item, ...(value ? { contextEn: value } : { contextEn: undefined }) })}
                    />
                    <Txt
                      label={t("معنی تحت‌اللفظی (اختیاری)", "Literal meaning (optional)")}
                      dir="rtl"
                      value={item.literalFa ?? ""}
                      onChange={(value) => change({ ...item, ...(value ? { literalFa: value } : { literalFa: undefined }) })}
                    />
                  </div>
                  <span className="tiny muted">{t("جملهٔ مربوط", "Related sentence")}</span>
                  <LineIdPicker
                    single
                    card={card}
                    value={item.lineId ? [item.lineId] : []}
                    onChange={(ids) => change({ ...item, ...(ids[0] ? { lineId: ids[0] } : { lineId: undefined }) })}
                  />
                </>
              ),
              (item) => `${item.text} — ${item.translationFa}`,
              () => newSentence(card),
              "id",
              (item) => <Badge tone="info">{t(SENTENCE_KIND_LABELS[item.kind].fa, SENTENCE_KIND_LABELS[item.kind].en)}</Badge>,
            )
          ) : part === "notes" ? (
            listPart<Note>(
              "notes",
              card.notes,
              (note, _index, change) => (
                <>
                  <div className="rv-grid-2">
                    <label className="rv-field">
                      <span>{t("نوع نکته", "Kind")}</span>
                      <Select
                        value={note.kind}
                        onChange={(value) => change({ ...note, kind: value })}
                        options={authoringNoteKinds(note.kind).map((kind) => ({ value: kind, label: t(NOTE_KIND_LABELS[kind].fa, NOTE_KIND_LABELS[kind].en) }))}
                      />
                    </label>
                    <Txt label={t("عنوان", "Title")} dir="rtl" value={note.titleFa} onChange={(value) => change({ ...note, titleFa: value })} />
                    <Txt
                      label={t("عنوان انگلیسی", "Title (en)")}
                      dir="ltr"
                      value={note.titleEn ?? ""}
                      onChange={(value) => change({ ...note, ...(value ? { titleEn: value } : { titleEn: undefined }) })}
                    />
                  </div>
                  <Txt label={t("متن فارسی", "Body (fa)")} dir="rtl" rows={3} value={note.bodyFa} onChange={(value) => change({ ...note, bodyFa: value })} />
                  <Txt
                    label={t("متن انگلیسی (اختیاری)", "Body (en, optional)")}
                    dir="ltr"
                    rows={2}
                    value={note.bodyEn ?? ""}
                    onChange={(value) => change({ ...note, ...(value ? { bodyEn: value } : { bodyEn: undefined }) })}
                  />
                  <span className="tiny muted">{t("جمله‌های مربوط (اختیاری؛ خالی = نکتهٔ کل صحنه)", "Related lines (optional; none = about the whole scene)")}</span>
                  <LineIdPicker card={card} value={note.lineIds ?? []} onChange={(ids) => change({ ...note, ...(ids.length ? { lineIds: ids } : { lineIds: undefined }) })} />
                </>
              ),
              (note) => note.titleFa,
              () => newNote(card),
              "id",
              (note) => <Badge tone="info">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</Badge>,
            )
          ) : (
            listPart<Question>(
              "questions",
              card.questions,
              (question, _index, change) => (
                <>
                  <div className="rv-grid-2">
                    <Txt
                      label={t("صورت سؤال (فارسی)", "Prompt (fa)")}
                      dir="rtl"
                      value={question.promptFa}
                      onChange={(value) => change({ ...question, promptFa: value })}
                    />
                    <Txt
                      label={t("صورت سؤال (انگلیسی)", "Prompt (en)")}
                      dir="ltr"
                      value={question.promptEn}
                      onChange={(value) => change({ ...question, promptEn: value })}
                    />
                    <Txt
                      label={t("توضیح پاسخ (فارسی)", "Explanation (fa)")}
                      dir="rtl"
                      value={question.explanationFa}
                      onChange={(value) => change({ ...question, explanationFa: value })}
                    />
                    <Txt
                      label={t("توضیح پاسخ (انگلیسی)", "Explanation (en)")}
                      dir="ltr"
                      value={question.explanationEn}
                      onChange={(value) => change({ ...question, explanationEn: value })}
                    />
                  </div>
                  {question.type === "choice" ? (
                    <div className="rv-options">
                      {question.options.map((option, at) => (
                        <div key={option.id} className={`rv-option${option.id === question.correctId ? " is-correct" : ""}`}>
                          <button className="rv-pick" onClick={() => change({ ...question, correctId: option.id })} title={t("پاسخ درست", "correct answer")}>
                            {option.id}
                          </button>
                          <input
                            className="input"
                            dir="auto"
                            value={option.fa}
                            onChange={(event) =>
                              change({
                                ...question,
                                options: question.options.map((item, index) => (index === at ? { ...item, fa: event.target.value } : item)),
                              })
                            }
                          />
                          <input
                            className="input"
                            dir="ltr"
                            value={option.en}
                            onChange={(event) =>
                              change({
                                ...question,
                                options: question.options.map((item, index) => (index === at ? { ...item, en: event.target.value } : item)),
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="tiny muted">
                      {t("جزئیات این نوع سؤال را با دکمهٔ JSON ویرایش کنید.", "Edit the details of this question type with the JSON button.")}
                    </p>
                  )}
                  <span className="tiny muted">{t("جملهٔ مربوط (برای پخش)", "Related sentence (for playback)")}</span>
                  <LineIdPicker
                    single
                    card={card}
                    value={question.lineId ? [question.lineId] : []}
                    onChange={(ids) => change({ ...question, ...(ids[0] ? { lineId: ids[0] } : { lineId: undefined }) } as Question)}
                  />
                </>
              ),
              (question) => question.promptFa,
              () => newQuestion(card),
              "id",
              (question) => <Badge tone="muted">{question.type}</Badge>,
            )
          )}

          {issues.length ? (
            <ul className="rv-issues">
              {issues.map((item, index) => (
                <li key={index} className={`is-${item.severity}`}>
                  <span className="mono tiny">{item.path.replace(`cards.${card.id}`, "").replace(/^\./, "") || card.id}</span> {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </div>
  );
}
