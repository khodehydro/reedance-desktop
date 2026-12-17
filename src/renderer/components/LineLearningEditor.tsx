import React, { useMemo, useState } from "react";
import type { DraftContent, GrammarItem, LyricLine, Note, Sentence } from "@shared/types";
import { alternateLineLanguage, NOTE_KIND_LABELS, SENTENCE_KIND_LABELS } from "@shared/types";
import { lineKey, lineSheet, lineSheetIndex, lineSheetStats } from "@shared/lineLearning";
import { useLang } from "../i18n";
import { languageName } from "../lineLanguage";
import { PlaySegment } from "./SegmentAudio";
import { Badge, Button, Callout, Mono, Section } from "./ui";
import { GrammarCard, newNote, newSentence, NoteCard, SentenceCard } from "./LearningTab";
import { HighlightStar } from "./HighlightsEditor";
import { followItemEdit } from "@shared/highlights";
import type { UpdateContent } from "./ProjectPage";

/** Schema limit of grammar[].lineIds. */
const MAX_LINE_IDS = 50;

/**
 * "By line" view: everything Android shows in the "Learn this line" bottom
 * sheet (Grammar / Notes / Sentences / Words) for each lyric line, computed
 * with the same rules (`@shared/lineLearning`). From here a grammar card or a
 * note can be linked to a line (and its repeats), a sentence/expression moved
 * onto a line, and a token
 * linked to an existing vocabulary card — without hunting through the lists.
 */
export function LineLearningEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t, lang } = useLang();
  const stats = useMemo(() => lineSheetStats(content), [content]);
  const index = useMemo(() => lineSheetIndex(content), [content]);
  const [selectedId, setSelectedId] = useState<string | null>(content.lyrics[0]?.id ?? null);
  const [onlyGaps, setOnlyGaps] = useState(false);

  const main = stats.filter((stat) => !stat.foreign);
  const covered = main.filter((stat) => stat.grammar + stat.notes + stat.sentences > 0).length;
  const withGrammar = main.filter((stat) => stat.grammar > 0).length;
  const glossOnly = main.reduce((sum, stat) => sum + stat.glossOnly, 0);
  const percent = main.length ? Math.round((covered / main.length) * 100) : 100;

  const selected = content.lyrics.find((line) => line.id === selectedId) ?? content.lyrics[0] ?? null;
  const visible = content.lyrics
    .map((line, position) => ({ line, position, stat: stats[position] }))
    .filter(({ stat }) => !onlyGaps || (!stat.foreign && stat.grammar + stat.notes + stat.sentences === 0));

  return (
    <Section
      title={t("برگهٔ یادگیری هر خط", "Per-line learning sheet")}
      description={t(
        "در اندروید با زدن روی هر خط آهنگ، برگه‌ای باز می‌شود که گرامر، نکته‌ها، جمله‌ها و اصطلاحات، و لغات همان خط را یکجا نشان می‌دهد. این نما همان محاسبه را انجام می‌دهد: گرامر و نکته از lineIds (گرامر همچنین از مثالِ برابر با متن خط)، جمله و اصطلاح از lineId، و لغات از توکن‌ها.",
        "On Android, tapping a lyric line opens a sheet with that line's grammar, notes, sentences & expressions and words. This view computes the same thing: grammar and notes from lineIds (grammar also from an example equal to the line), sentences from lineId, words from the tokens.",
      )}
    >
      <div className="line-learn-summary row wrap gap-sm">
        <Badge tone={percent >= 80 ? "ok" : "warn"} title={t("خط‌هایی که حداقل یک گرامر، نکته یا جمله دارند", "Lines with at least one grammar card, note or sentence")}>
          {t("پوشش", "Coverage")} {covered}/{main.length} ({percent}%)
        </Badge>
        <Badge tone="info">
          {t("خط با گرامر", "Lines with grammar")} {withGrammar}/{main.length}
        </Badge>
        <Badge tone={glossOnly ? "warn" : "ok"} title={t("کلمه‌هایی که کارت لغت ندارند و فقط ترجمهٔ توکن نشان داده می‌شود", "Words without a vocabulary card (only the token gloss is shown)")}>
          {t("کلمهٔ بدون کارت", "Words without card")} {glossOnly}
        </Badge>
        <label className="line-learn-filter">
          <input type="checkbox" checked={onlyGaps} onChange={(event) => setOnlyGaps(event.target.checked)} />
          {t("فقط خط‌های خالی", "Only empty lines")}
        </label>
      </div>

      <div className="line-learn">
        <ol className="line-learn-list" dir="ltr">
          {visible.length === 0 ? <li className="muted tiny">{t("همهٔ خط‌ها پوشش دارند.", "Every line is covered.")}</li> : null}
          {visible.map(({ line, position, stat }) => {
            const foreign = alternateLineLanguage(content.targetLanguage, line);
            const empty = !stat.foreign && stat.grammar + stat.notes + stat.sentences === 0;
            return (
              <li key={line.id}>
                <button
                  type="button"
                  className={`line-learn-item${selected?.id === line.id ? " is-selected" : ""}${empty ? " is-empty" : ""}${foreign ? " is-foreign" : ""}`}
                  onClick={() => setSelectedId(line.id)}
                >
                  <span className="line-learn-num">{position + 1}</span>
                  <span className="line-learn-text">{line.text || "—"}</span>
                  {foreign ? (
                    <span className="line-learn-lang">{languageName(foreign, lang)}</span>
                  ) : (
                    <span className="line-learn-counts">
                      <span className={stat.grammar ? "has" : ""} title={t("گرامر", "Grammar")}>G{stat.grammar}</span>
                      <span className={stat.notes ? "has" : ""} title={t("نکته‌ها", "Notes")}>N{stat.notes}</span>
                      <span className={stat.sentences ? "has" : ""} title={t("جمله‌ها و اصطلاحات", "Sentences & expressions")}>S{stat.sentences}</span>
                      <span className={stat.glossOnly ? "warn" : "has"} title={t("لغات (بدون کارت)", "Words (without card)")}>
                        W{stat.words}
                        {stat.glossOnly ? `·${stat.glossOnly}` : ""}
                      </span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="line-learn-detail">
          {selected ? (
            <LineDetail key={selected.id} content={content} line={selected} update={update} sheetIndex={index} />
          ) : (
            <p className="muted">{t("لیریکی وجود ندارد.", "No lyrics.")}</p>
          )}
        </div>
      </div>
    </Section>
  );
}

function nextId(used: Iterable<string>, prefix: string): string {
  const taken = new Set(used);
  let index = 1;
  while (taken.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

function LineDetail({
  content,
  line,
  update,
  sheetIndex,
}: {
  content: DraftContent;
  line: LyricLine;
  update: UpdateContent;
  sheetIndex: ReturnType<typeof lineSheetIndex>;
}): React.ReactElement {
  const { t, lang } = useLang();
  const sheet = lineSheet(sheetIndex, line);
  const [editing, setEditing] = useState<string | null>(null);
  const order = new Map(content.lyrics.map((item, position) => [item.id, position]));
  const numberOf = (id: string | undefined): string => (id && order.has(id) ? String((order.get(id) as number) + 1) : "?");
  const key = lineKey(line.text, content.locale);
  const repeats = content.lyrics.filter(
    (item) => key.length > 0 && !alternateLineLanguage(content.targetLanguage, item) && lineKey(item.text, content.locale) === key,
  );
  const [allRepeats, setAllRepeats] = useState(true);
  const targets = allRepeats ? repeats.map((item) => item.id) : [line.id];
  const sortIds = (ids: string[]): string[] => [...new Set(ids)].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
  const foreign = alternateLineLanguage(content.targetLanguage, line);

  if (foreign) {
    return (
      <div className="stack">
        <LineHead line={line} number={numberOf(line.id)} />
        <Callout tone="info" title={`${languageName(foreign, lang)} — ${t("آموزش داده نمی‌شود", "not taught")}`}>
          {t(
            "این خط به زبان دیگری است؛ اندروید برای آن برگهٔ یادگیری خالی نشان می‌دهد. فقط ترجمهٔ جمله لازم است.",
            "This line is in another language; Android shows an empty learning sheet for it. Only the sentence translation is needed.",
          )}
        </Callout>
      </div>
    );
  }

  /* ---------------- grammar ---------------- */
  const linkGrammar = (id: string): void =>
    update((draft) => {
      const item = draft.grammar.find((entry) => entry.id === id);
      if (item) item.lineIds = sortIds([...(item.lineIds ?? []), ...targets]).slice(0, MAX_LINE_IDS);
    });
  const unlinkGrammar = (id: string): void =>
    update((draft) => {
      const item = draft.grammar.find((entry) => entry.id === id);
      if (!item) return;
      const next = (item.lineIds ?? []).filter((lineId) => !targets.includes(lineId));
      item.lineIds = next.length ? next : undefined;
    });
  const addGrammar = (): void => {
    const id = nextId(content.grammar.map((item) => item.id), "grammar");
    update((draft) => {
      draft.grammar.push({
        id,
        lineIds: sortIds(targets).slice(0, MAX_LINE_IDS),
        tagFa: "گرامر",
        tagEn: "Grammar",
        titleFa: "",
        titleEn: "",
        bodyFa: "",
        bodyEn: "",
        example: { text: line.text, translationFa: line.translationFa, translationEn: line.translationEn },
        tone: "blue",
        tables: [],
      });
    });
    setEditing(`grammar:${id}`);
  };
  const otherGrammar = content.grammar.filter((item) => !sheet.grammar.includes(item));

  /* ---------------- notes ---------------- */
  const linkNote = (id: string): void =>
    update((draft) => {
      const note = draft.notes.find((entry) => entry.id === id);
      if (!note) return;
      note.lineIds = sortIds([...(note.lineIds ?? []), ...targets]).slice(0, MAX_LINE_IDS);
    });
  const unlinkNote = (id: string): void =>
    update((draft) => {
      const note = draft.notes.find((entry) => entry.id === id);
      if (!note) return;
      const kept = (note.lineIds ?? []).filter((lineId) => !targets.includes(lineId));
      note.lineIds = kept.length ? kept : undefined;
    });
  const addNote = (): void => {
    const note = newNote(content.notes.map((item) => item.id), "culture", sortIds(targets).slice(0, MAX_LINE_IDS));
    update((draft) => {
      draft.notes.push(note);
    });
    setEditing(`note:${note.id}`);
  };
  const otherNotes = content.notes.filter((item) => !sheet.notes.includes(item));

  /* ---------------- sentences & expressions ---------------- */
  const linkSentence = (id: string): void =>
    update((draft) => {
      const item = draft.sentences.find((entry) => entry.id === id);
      if (item) item.lineId = line.id;
    });
  const unlinkSentence = (id: string): void =>
    update((draft) => {
      const item = draft.sentences.find((entry) => entry.id === id);
      if (item) item.lineId = undefined;
    });
  const addSentence = (kind: Sentence["kind"]): void => {
    const item = { ...newSentence(content.sentences.map((entry) => entry.id), kind), lineId: line.id };
    update((draft) => {
      draft.sentences.push(item);
    });
    setEditing(`sentence:${item.id}`);
  };
  const otherSentences = content.sentences.filter((item) => !sheet.sentences.includes(item));

  /* ---------------- words ---------------- */
  const vocabularyIds = new Set(content.vocabulary.map((word) => word.lexemeId));
  const linkToken = (tokenIndex: number, lexemeId: string): void =>
    update((draft) => {
      const target = draft.lyrics.find((entry) => entry.id === line.id);
      const token = target?.tokens[tokenIndex];
      if (token) token.lexemeId = lexemeId || undefined;
    });

  const grammarIndex = (id: string): number => content.grammar.findIndex((item) => item.id === id);
  const noteIndex = (id: string): number => content.notes.findIndex((item) => item.id === id);
  const sentenceIndex = (id: string): number => content.sentences.findIndex((item) => item.id === id);

  return (
    <div className="stack">
      <LineHead line={line} number={numberOf(line.id)} />
      {repeats.length > 1 ? (
        <div className="line-learn-repeats row wrap gap-sm">
          <span className="tiny muted">
            {t("این خط تکرار شده است در خط‌های", "This line repeats on lines")} {repeats.map((item) => numberOf(item.id)).join("، ")}
          </span>
          <label className="line-learn-filter">
            <input type="checkbox" checked={allRepeats} onChange={(event) => setAllRepeats(event.target.checked)} />
            {t("پیوند/برداشتن گرامر و نکته برای همهٔ تکرارها", "Link/unlink grammar and notes on every repeat")}
          </label>
        </div>
      ) : null}

      {/* Grammar */}
      <div className="line-learn-block">
        <header className="row between wrap gap-sm">
          <strong>
            {t("گرامر", "Grammar")} <Badge tone={sheet.grammar.length ? "ok" : "warn"}>{sheet.grammar.length}</Badge>
          </strong>
          <div className="row wrap gap-sm">
            <select className="input line-learn-select" value="" onChange={(event) => event.target.value && linkGrammar(event.target.value)}>
              <option value="">+ {t("پیوند یک نکتهٔ گرامری موجود…", "Link an existing grammar card…")}</option>
              {otherGrammar.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.titleFa || item.titleEn || item.id} ({item.id})
                </option>
              ))}
            </select>
            <Button size="sm" variant="primary" onClick={addGrammar}>
              {t("نکتهٔ گرامری جدید برای این خط", "New grammar card for this line")}
            </Button>
          </div>
        </header>
        {sheet.grammar.length === 0 ? <p className="muted tiny">{t("هیچ نکتهٔ گرامری به این خط وصل نیست.", "No grammar card is linked to this line.")}</p> : null}
        {sheet.grammar.map((item) => {
          const viaLineIds = (item.lineIds ?? []).includes(line.id);
          const open = editing === `grammar:${item.id}`;
          const position = grammarIndex(item.id);
          return (
            <div key={item.id} className="line-learn-entry">
              <div className="row between wrap gap-sm">
                <div className="row wrap gap-sm">
                  <PlaySegment playKey={`grammar:${item.id}`} ids={item.lineIds ?? []} compact />
                  <span className="line-learn-tag">{item.tagFa}</span>
                  <strong>{item.titleFa || item.titleEn || "—"}</strong>
                  <Mono>{item.id}</Mono>
                  {viaLineIds ? null : (
                    <Badge tone="muted" title={t("فقط چون مثالِ کارت دقیقاً همین خط است", "Only because the card's example equals this line")}>
                      {t("از طریق مثال", "via example")}
                    </Badge>
                  )}
                </div>
                <div className="row gap-sm">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(open ? null : `grammar:${item.id}`)}>
                    {open ? t("بستن", "Close") : t("ویرایش", "Edit")}
                  </Button>
                  {viaLineIds ? (
                    <Button size="sm" variant="ghost" onClick={() => unlinkGrammar(item.id)}>
                      {t("برداشتن از این خط", "Unlink")}
                    </Button>
                  ) : null}
                </div>
              </div>
              {open && position >= 0 ? (
                <GrammarCard
                  item={item}
                  star={<HighlightStar content={content} update={update} kind="grammar" id={item.id} />}
                  onChange={(next: GrammarItem) =>
                    update((draft) => {
                      const before = draft.grammar[position].id;
                      draft.grammar[position] = next;
                      followItemEdit(draft, "grammar", before, next.id);
                    })
                  }
                  onRemove={() => {
                    setEditing(null);
                    update((draft) => {
                      const [removed] = draft.grammar.splice(position, 1);
                      if (removed) followItemEdit(draft, "grammar", removed.id, null);
                    });
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Notes */}
      <div className="line-learn-block">
        <header className="row between wrap gap-sm">
          <strong>
            {t("نکته‌ها", "Notes")} <Badge tone={sheet.notes.length ? "ok" : "muted"}>{sheet.notes.length}</Badge>
          </strong>
          <div className="row wrap gap-sm">
            <select className="input line-learn-select" value="" onChange={(event) => event.target.value && linkNote(event.target.value)}>
              <option value="">+ {t("پیوند یک نکتهٔ موجود…", "Link an existing note…")}</option>
              {otherNotes.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(NOTE_KIND_LABELS[item.kind].fa, NOTE_KIND_LABELS[item.kind].en)}: {item.titleFa || item.id}
                </option>
              ))}
            </select>
            <Button size="sm" variant="primary" onClick={addNote}>
              {t("نکتهٔ جدید برای این خط", "New note for this line")}
            </Button>
          </div>
        </header>
        <p className="tiny muted">
          {t(
            "نکته گرامر نیست و فقط آموزشی است: تلفظ، شنیدن، محاوره، کاربرد، اشتباه رایج، فرهنگِ به‌کاربردن زبان یا شوخی؛ نه دربارهٔ خواننده یا آهنگ.",
            "A note is not grammar and only teaches: pronunciation, listening, colloquial speech, usage, a common mistake, the culture of using the language, or humor; never the artist or the song.",
          )}
        </p>
        {sheet.notes.length === 0 ? <p className="muted tiny">{t("هیچ نکته‌ای به این خط وصل نیست.", "No note is linked to this line.")}</p> : null}
        {sheet.notes.map((item) => {
          const open = editing === `note:${item.id}`;
          const position = noteIndex(item.id);
          return (
            <div key={item.id} className="line-learn-entry">
              <div className="row between wrap gap-sm">
                <div className="row wrap gap-sm">
                  <span className="line-learn-tag">{t(NOTE_KIND_LABELS[item.kind].fa, NOTE_KIND_LABELS[item.kind].en)}</span>
                  <strong>{item.titleFa || item.titleEn || "—"}</strong>
                  <Mono>{item.id}</Mono>
                </div>
                <div className="row gap-sm">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(open ? null : `note:${item.id}`)}>
                    {open ? t("بستن", "Close") : t("ویرایش", "Edit")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => unlinkNote(item.id)}>
                    {t("برداشتن از این خط", "Unlink")}
                  </Button>
                </div>
              </div>
              {open && position >= 0 ? (
                <NoteCard
                  note={item}
                  onChange={(next: Note) =>
                    update((draft) => {
                      draft.notes[position] = next;
                    })
                  }
                  onRemove={() => {
                    setEditing(null);
                    update((draft) => {
                      draft.notes.splice(position, 1);
                    });
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Sentences & expressions */}
      <div className="line-learn-block">
        <header className="row between wrap gap-sm">
          <strong>
            {t("جمله‌ها و اصطلاحات", "Sentences & expressions")} <Badge tone={sheet.sentences.length ? "ok" : "muted"}>{sheet.sentences.length}</Badge>
          </strong>
          <div className="row wrap gap-sm">
            <select className="input line-learn-select" value="" onChange={(event) => event.target.value && linkSentence(event.target.value)}>
              <option value="">+ {t("انتقال یک جمله/اصطلاح موجود به این خط…", "Move an existing sentence/expression here…")}</option>
              {otherSentences.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(SENTENCE_KIND_LABELS[item.kind].fa, SENTENCE_KIND_LABELS[item.kind].en)}: {item.text || item.id}
                  {item.lineId ? ` (${t("الان روی خط", "now on line")} ${numberOf(item.lineId)})` : ""}
                </option>
              ))}
            </select>
            <Button size="sm" variant="primary" onClick={() => addSentence("idiom")}>
              {t("اصطلاح جدید", "New idiom")}
            </Button>
            <Button size="sm" onClick={() => addSentence("sentence")}>
              {t("جملهٔ جدید", "New sentence")}
            </Button>
          </div>
        </header>
        {repeats.length > 1 ? (
          <p className="tiny muted">
            {t(
              "هر جمله/اصطلاح فقط یک lineId دارد؛ در اندروید فقط در برگهٔ همان یک خط دیده می‌شود (مگر اینکه lineId نداشته باشد و متنش دقیقاً برابر متن خط باشد).",
              "A sentence/expression has a single lineId; Android shows it only on that line's sheet (unless it has no lineId and its text equals the line exactly).",
            )}
          </p>
        ) : null}
        {sheet.sentences.length === 0 ? <p className="muted tiny">{t("هیچ جمله یا اصطلاحی به این خط وصل نیست.", "No sentence or expression is linked to this line.")}</p> : null}
        {sheet.sentences.map((item) => {
          const open = editing === `sentence:${item.id}`;
          const position = sentenceIndex(item.id);
          return (
            <div key={item.id} className="line-learn-entry">
              <div className="row between wrap gap-sm">
                <div className="row wrap gap-sm">
                  <span className="line-learn-tag">{t(SENTENCE_KIND_LABELS[item.kind].fa, SENTENCE_KIND_LABELS[item.kind].en)}</span>
                  <strong dir="ltr">{item.text || "—"}</strong>
                  <span className="muted tiny">{item.translationFa}</span>
                  {item.lineId ? null : <Badge tone="muted">{t("بدون lineId (هم‌متن)", "no lineId (same text)")}</Badge>}
                </div>
                <div className="row gap-sm">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(open ? null : `sentence:${item.id}`)}>
                    {open ? t("بستن", "Close") : t("ویرایش", "Edit")}
                  </Button>
                  {item.lineId ? (
                    <Button size="sm" variant="ghost" onClick={() => unlinkSentence(item.id)}>
                      {t("برداشتن از این خط", "Unlink")}
                    </Button>
                  ) : null}
                </div>
              </div>
              {open && position >= 0 ? (
                <SentenceCard
                  sentence={item}
                  star={<HighlightStar content={content} update={update} kind="sentences" id={item.id} />}
                  onChange={(next: Sentence) =>
                    update((draft) => {
                      const before = draft.sentences[position].id;
                      draft.sentences[position] = next;
                      followItemEdit(draft, "sentences", before, next.id);
                    })
                  }
                  onRemove={() => {
                    setEditing(null);
                    update((draft) => {
                      const [removed] = draft.sentences.splice(position, 1);
                      if (removed) followItemEdit(draft, "sentences", removed.id, null);
                    });
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Words */}
      <div className="line-learn-block">
        <header className="row between wrap gap-sm">
          <strong>
            {t("لغات", "Words")} <Badge tone="info">{sheet.words.length}</Badge>
          </strong>
          <span className="tiny muted">
            {t("هر توکن با lexemeId کارت لغتش را نشان می‌دهد؛ بقیه فقط ترجمهٔ توکن.", "A token with a lexemeId shows its word card; others only the token gloss.")}
          </span>
        </header>
        <div className="line-learn-tokens">
          {line.tokens.map((token, tokenIndex) => {
            const card = token.lexemeId ? sheetIndex.vocabulary.get(token.lexemeId) : undefined;
            const isWord = lineKey(token.surface).length > 0;
            const missingCard = !!token.lexemeId && !vocabularyIds.has(token.lexemeId);
            return (
              <div key={tokenIndex} className={`line-learn-token${card ? " has-card" : isWord ? " is-gloss" : " is-punct"}`}>
                <bdi dir="ltr" className="line-learn-surface">
                  {token.surface}
                </bdi>
                {card ? (
                  <span className="line-learn-card">
                    <bdi dir="ltr">{card.lemma}</bdi> · {card.translationFa}
                    {card.partFa ? <span className="muted"> · {card.partFa}</span> : null}
                    {card.synonyms?.length || card.antonyms?.length ? (
                      <span className="line-learn-related" title={t("مترادف / متضاد", "Synonyms / antonyms")}>
                        ≈{card.synonyms?.length ?? 0} ≠{card.antonyms?.length ?? 0}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="line-learn-card muted">{token.translationFa || "—"}</span>
                )}
                {isWord && !card ? (
                  <select className="input line-learn-select small" dir="ltr" value="" onChange={(event) => event.target.value && linkToken(tokenIndex, event.target.value)}>
                    <option value="">{missingCard ? `⚠ ${token.lexemeId} — ${t("کارت ندارد", "no card")}` : `+ ${t("وصل به کارت…", "link to card…")}`}</option>
                    {content.vocabulary.map((word) => (
                      <option key={word.lexemeId} value={word.lexemeId}>
                        {word.lemma} — {word.lexemeId}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LineHead({ line, number }: { line: LyricLine; number: string }): React.ReactElement {
  return (
    <div className="line-learn-head">
      <div className="row gap-sm">
        <PlaySegment playKey={`line:${line.id}`} ids={[line.id]} />
        <span className="line-learn-num">{number}</span>
        <Mono>{line.id}</Mono>
      </div>
      <div className="line-learn-head-text" dir="ltr">
        {line.text}
      </div>
      <div className="muted">{line.translationFa}</div>
    </div>
  );
}
