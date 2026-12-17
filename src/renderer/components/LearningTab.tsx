import React, { useState } from "react";
import { ArrowUp, Star, X } from "lucide-react";
import {
  NOTE_KIND_LABELS,
  authoringNoteKinds,
  SENTENCE_KIND_LABELS,
  SENTENCE_KINDS,
  type DraftContent,
  type GrammarItem,
  type LearningTable,
  type Note,
  type NoteKind,
  type RelatedWord,
  type Sentence,
  type SentenceKind,
  type Tone,
  type Word,
} from "@shared/types";
import { useLang } from "../i18n";
import { PlaySegment, UnitLinker } from "./SegmentAudio";
import { Badge, Button, Callout, Field, Mono, Section, Select, Tabs, TextArea, TextInput } from "./ui";
import type { UpdateContent } from "./ProjectPage";
import { LineLearningEditor } from "./LineLearningEditor";
import { HighlightStar, HighlightsEditor } from "./HighlightsEditor";
import { followItemEdit, highlightCount } from "@shared/highlights";

const TONES: Tone[] = ["blue", "mint", "amber", "coral", "rose", "apricot"];

type LearningTabId = "lines" | "highlights" | "vocabulary" | "grammar" | "sentences" | "notes" | "tables";

export function LearningTab({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  const [tab, setTab] = useState<LearningTabId>("lines");

  return (
    <div className="tab-body">
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "lines", label: t("بر اساس خط", "By line"), badge: content.lyrics.length },
          { id: "highlights", icon: Star, label: t("مهم‌ها", "Highlights"), badge: highlightCount(content) },
          { id: "vocabulary", label: t("واژگان", "Vocabulary"), badge: content.vocabulary.length },
          { id: "grammar", label: t("گرامر", "Grammar"), badge: content.grammar.length },
          { id: "sentences", label: t("جمله‌ها و اصطلاحات", "Sentences & expressions"), badge: content.sentences.length },
          { id: "notes", label: t("نکته‌ها", "Notes"), badge: content.notes.length },
          { id: "tables", label: t("جدول‌های واژه", "Vocabulary tables"), badge: content.vocabularyTables.length },
        ]}
      />

      {tab === "lines" ? <LineLearningEditor content={content} update={update} /> : null}
      {tab === "highlights" ? <HighlightsEditor content={content} update={update} /> : null}
      {tab === "vocabulary" ? <VocabularyEditor content={content} update={update} /> : null}
      {tab === "grammar" ? <GrammarEditor content={content} update={update} /> : null}
      {tab === "sentences" ? <SentenceEditor content={content} update={update} /> : null}
      {tab === "notes" ? <NoteEditor content={content} update={update} /> : null}
      {tab === "tables" ? (
        <Section
          title={t("جدول‌های واژگان درس", "Lesson vocabulary tables")}
          description={t(
            "جدول‌ها داده‌اند: ستون‌ها و ردیف‌ها فقط متن یا {fa,en}. هیچ HTML/JS در بسته مجاز نیست.",
            "Tables are data: columns and rows are text or {fa,en}. No HTML/JS is allowed inside a pack.",
          )}
          actions={
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                update((draft) => {
                  draft.vocabularyTables.push(emptyTable());
                })
              }
            >
              {t("افزودن جدول", "Add table")}
            </Button>
          }
        >
          {content.vocabularyTables.length === 0 ? (
            <p className="muted">{t("جدولی تعریف نشده است.", "No table defined.")}</p>
          ) : (
            content.vocabularyTables.map((table, index) => (
              <TableEditor
                key={index}
                table={table}
                onChange={(next) =>
                  update((draft) => {
                    draft.vocabularyTables[index] = next;
                  })
                }
                onRemove={() =>
                  update((draft) => {
                    draft.vocabularyTables.splice(index, 1);
                  })
                }
              />
            ))
          )}
        </Section>
      ) : null}
    </div>
  );
}

function emptyTable(): LearningTable {
  return {
    titleFa: "جدول تازه",
    titleEn: "New table",
    columns: ["ستون ۱", "Column 2"],
    rows: [["مقدار", "value"]],
    rowHeader: true,
  };
}

function TableEditor({
  table,
  onChange,
  onRemove,
}: {
  table: LearningTable;
  onChange: (table: LearningTable) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<LearningTable>): void => onChange({ ...table, ...next });

  const setCell = (rowIndex: number, cellIndex: number, value: string): void => {
    const rows = table.rows.map((row) => [...row]);
    rows[rowIndex][cellIndex] = value;
    onChange({ ...table, rows });
  };

  return (
    <div className="table-editor">
      <div className="row between">
        <strong>{t("جدول", "Table")}</strong>
        <Button size="sm" variant="ghost" onClick={onRemove}>
          {t("حذف جدول", "Remove table")}
        </Button>
      </div>
      <div className="form-grid">
        <Field label="titleFa">
          <TextInput value={table.titleFa} dir="rtl" onChange={(value) => patch({ titleFa: value })} />
        </Field>
        <Field label="titleEn">
          <TextInput value={table.titleEn} dir="ltr" onChange={(value) => patch({ titleEn: value })} />
        </Field>
        <Field label="footerFa" hint={t("اختیاری", "optional")}>
          <TextInput value={table.footerFa ?? ""} dir="rtl" onChange={(value) => patch({ footerFa: value })} />
        </Field>
        <Field label="footerEn" hint={t("اختیاری", "optional")}>
          <TextInput value={table.footerEn ?? ""} dir="ltr" onChange={(value) => patch({ footerEn: value })} />
        </Field>
      </div>

      <div className="table-scroll">
        <table className="grid-table">
          <thead>
            <tr>
              {table.columns.map((cell, cellIndex) => (
                <th key={cellIndex}>
                  <input
                    className="input grid-input"
                    value={asText(cell)}
                    onChange={(event) => {
                      const columns = [...table.columns];
                      columns[cellIndex] = event.target.value;
                      onChange({ ...table, columns });
                    }}
                  />
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {table.columns.map((_, cellIndex) => (
                  <td key={cellIndex}>
                    <input
                      className="input grid-input"
                      value={asText(row[cellIndex])}
                      onChange={(event) => setCell(rowIndex, cellIndex, event.target.value)}
                    />
                  </td>
                ))}
                <td>
                  <button
                    className="icon-btn"
                    onClick={() => onChange({ ...table, rows: table.rows.filter((_, index) => index !== rowIndex) })}
                    title="remove row"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="row gap-sm wrap">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange({ ...table, columns: [...table.columns, ""], rows: table.rows.map((row) => [...row, ""]) })}
        >
          {t("افزودن ستون", "Add column")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onChange({
              ...table,
              rows: [...table.rows, table.columns.map(() => "")],
            })
          }
        >
          {t("افزودن ردیف", "Add row")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={table.columns.length <= 1}
          onClick={() =>
            onChange({
              ...table,
              columns: table.columns.slice(0, -1),
              rows: table.rows.map((row) => row.slice(0, -1)),
            })
          }
        >
          {t("حذف ستون", "Remove column")}
        </Button>
        <label className="row gap-sm tiny">
          <input
            type="checkbox"
            checked={table.rowHeader !== false}
            onChange={(event) => onChange({ ...table, rowHeader: event.target.checked })}
          />
          rowHeader
        </label>
      </div>
    </div>
  );
}

function asText(cell: unknown): string {
  if (typeof cell === "string") return cell;
  if (cell && typeof cell === "object" && "fa" in (cell as Record<string, unknown>)) {
    return String((cell as { fa: unknown }).fa ?? "");
  }
  return "";
}

function VocabularyEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  return (
    <Section
      title={t("واژگان درس", "Lesson vocabulary")}
      description={t(
        "normalizedKey کلید شمارش واژهٔ یکتاست: NFC + حروف کوچک. lexemeId باید با پیشوند زبان شروع شود و پایدار بماند.",
        "normalizedKey is the unique-count key: NFC + lowercase. lexemeId must start with the target language and stay stable.",
      )}
      actions={
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            update((draft) => {
              const used = new Set(draft.vocabulary.map((word) => word.lexemeId));
              let index = 1;
              while (used.has(`${draft.targetLanguage}:new-word-${index}`)) index += 1;
              draft.vocabulary.push({
                lexemeId: `${draft.targetLanguage}:new-word-${index}`,
                lemma: "",
                normalizedKey: "",
                translationFa: "",
                translationEn: "",
                example: { text: "", translationFa: "", translationEn: "" },
                tone: "blue",
              });
            })
          }
        >
          {t("افزودن واژه", "Add word")}
        </Button>
      }
    >
      {content.vocabulary.length === 0 ? (
        <p className="muted">{t("واژه‌ای تعریف نشده است.", "No vocabulary defined.")}</p>
      ) : (
        <div className="card-list">
          {content.vocabulary.map((word, index) => (
            <WordCard
              key={word.lexemeId + index}
              word={word}
              heardIn={content.lyrics.filter((line) => line.tokens.some((token) => token.lexemeId === word.lexemeId)).map((line) => line.id)}
              vocabulary={content.vocabulary}
              star={<HighlightStar content={content} update={update} kind="vocabulary" id={word.lexemeId} />}
              onChange={(next) =>
                update((draft) => {
                  const before = draft.vocabulary[index].lexemeId;
                  draft.vocabulary[index] = next;
                  followItemEdit(draft, "vocabulary", before, next.lexemeId);
                })
              }
              onRemove={() =>
                update((draft) => {
                  const [removed] = draft.vocabulary.splice(index, 1);
                  if (removed) followItemEdit(draft, "vocabulary", removed.lexemeId, null);
                })
              }
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function WordCard({
  word,
  heardIn,
  vocabulary,
  star,
  onChange,
  onRemove,
}: {
  word: Word;
  /** Highlight toggle (★) rendered first in the header. */
  star?: React.ReactNode;
  /** Lines whose tokens point at this lexeme — what ▶ plays (Android derives the same). */
  heardIn: string[];
  /** All cards of the song: a synonym/antonym may link to one of them. */
  vocabulary: Word[];
  onChange: (word: Word) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<Word>): void => onChange({ ...word, ...next });
  return (
    <article className="card">
      <header>
        <div className="row gap-sm">
          {star}
          <PlaySegment playKey={`word:${word.lexemeId}`} ids={heardIn} />
          <Badge tone="info">{word.lemma || "—"}</Badge>
          <Mono>{word.lexemeId}</Mono>
          <span className="tiny muted">
            {heardIn.length
              ? t(`در ${heardIn.length} سطر (از توکن‌ها)`, `in ${heardIn.length} line(s) (from tokens)`)
              : t("هیچ توکنی به این واژه وصل نیست", "no token links to this word")}
          </span>
        </div>
        <div className="row gap-sm">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => patch({ normalizedKey: word.lemma.normalize("NFC").toLowerCase().trim() })}
            title="normalizeKey from lemma"
          >
            NFC key
          </Button>
          <Button size="sm" variant="danger" onClick={onRemove}>
            {t("حذف", "Remove")}
          </Button>
        </div>
      </header>
      <div className="form-grid">
        <Field label="lexemeId">
          <TextInput value={word.lexemeId} mono dir="ltr" onChange={(value) => patch({ lexemeId: value })} />
        </Field>
        <Field label="lemma">
          <TextInput value={word.lemma} dir="ltr" onChange={(value) => patch({ lemma: value })} />
        </Field>
        <Field label="normalizedKey">
          <TextInput value={word.normalizedKey} dir="ltr" mono onChange={(value) => patch({ normalizedKey: value })} />
        </Field>
        <Field label={t("تلفظ IPA", "IPA")}>
          <TextInput value={word.ipa ?? ""} dir="ltr" onChange={(value) => patch({ ipa: value })} />
        </Field>
        <Field label={t("خوانش فارسی", "Persian reading")}>
          <TextInput value={word.faReading ?? ""} dir="rtl" onChange={(value) => patch({ faReading: value })} />
        </Field>
        <Field label={t("نقش واژه (فارسی)", "part of speech (FA)")}>
          <TextInput value={word.partFa ?? ""} dir="rtl" onChange={(value) => patch({ partFa: value })} />
        </Field>
        <Field label={t("نقش واژه (انگلیسی)", "part of speech (EN)")}>
          <TextInput value={word.partEn ?? ""} dir="ltr" onChange={(value) => patch({ partEn: value })} />
        </Field>
        <Field label={t("حرف تعریف", "article")}>
          <TextInput value={word.article ?? ""} dir="ltr" onChange={(value) => patch({ article: value })} />
        </Field>
        <Field label={t("جنسیت (فارسی)", "gender (FA)")}>
          <TextInput value={word.genderFa ?? ""} dir="rtl" onChange={(value) => patch({ genderFa: value })} />
        </Field>
        <Field label={t("جنسیت (انگلیسی)", "gender (EN)")}>
          <TextInput value={word.genderEn ?? ""} dir="ltr" onChange={(value) => patch({ genderEn: value })} />
        </Field>
        <Field label={t("جمع", "plural")}>
          <TextInput value={word.plural ?? ""} dir="ltr" onChange={(value) => patch({ plural: value })} />
        </Field>
        <Field label="tone">
          <Select
            value={(word.tone ?? "blue") as Tone}
            onChange={(value) => patch({ tone: value })}
            options={TONES.map((tone) => ({ value: tone, label: tone }))}
          />
        </Field>
        <Field label={t("معنی فارسی", "meaning (FA)")}>
          <TextArea value={word.translationFa} rows={2} dir="rtl" onChange={(value) => patch({ translationFa: value })} />
        </Field>
        <Field label={t("معنی انگلیسی", "meaning (EN)")}>
          <TextArea value={word.translationEn} rows={2} dir="ltr" onChange={(value) => patch({ translationEn: value })} />
        </Field>
      </div>
      <div className="sub-block">
        <strong>{t("مثال", "Example")}</strong>
        <div className="form-grid">
          <Field label={t("جمله", "sentence")} wide>
            <TextInput
              value={word.example.text}
              dir="ltr"
              onChange={(value) => patch({ example: { ...word.example, text: value } })}
            />
          </Field>
          <Field label="translationFa">
            <TextArea
              value={word.example.translationFa}
              rows={2}
              dir="rtl"
              onChange={(value) => patch({ example: { ...word.example, translationFa: value } })}
            />
          </Field>
          <Field label="translationEn">
            <TextArea
              value={word.example.translationEn}
              rows={2}
              dir="ltr"
              onChange={(value) => patch({ example: { ...word.example, translationEn: value } })}
            />
          </Field>
        </div>
      </div>
      <RelatedWordsEditor
        kind="synonyms"
        word={word}
        vocabulary={vocabulary}
        onChange={(list) => patch({ synonyms: list.length ? list : undefined })}
      />
      <RelatedWordsEditor
        kind="antonyms"
        word={word}
        vocabulary={vocabulary}
        onChange={(list) => patch({ antonyms: list.length ? list : undefined })}
      />
    </article>
  );
}

const RELATED_MAX = 8;
const NO_LINK = "__none__";

/** Synonyms or antonyms of one word card (docs/interop/SYNONYMS_ANTONYMS_FA.md). */
function RelatedWordsEditor({
  kind,
  word,
  vocabulary,
  onChange,
}: {
  kind: "synonyms" | "antonyms";
  word: Word;
  vocabulary: Word[];
  onChange: (list: RelatedWord[]) => void;
}): React.ReactElement {
  const { t } = useLang();
  const list = word[kind] ?? [];
  const title = kind === "synonyms" ? t("مترادف‌ها", "Synonyms") : t("متضادها", "Antonyms");
  const others = vocabulary.filter((other) => other.lexemeId !== word.lexemeId);
  const set = (index: number, next: Partial<RelatedWord>): void => {
    const copy = list.map((item) => ({ ...item }));
    const merged: RelatedWord = { ...copy[index], ...next };
    for (const key of ["faReading", "noteFa", "noteEn", "lexemeId"] as const) {
      if (merged[key] !== undefined && merged[key]!.trim() === "") delete merged[key];
    }
    copy[index] = merged;
    onChange(copy);
  };
  /** Picking a card fills the empty fields from it, so linking is one click. */
  const link = (index: number, lexemeId: string): void => {
    if (lexemeId === NO_LINK) {
      set(index, { lexemeId: undefined });
      return;
    }
    const target = others.find((other) => other.lexemeId === lexemeId);
    const current = list[index];
    set(index, {
      lexemeId,
      text: current.text || target?.lemma || "",
      translationFa: current.translationFa || target?.translationFa || "",
      translationEn: current.translationEn || target?.translationEn || "",
      faReading: current.faReading || target?.faReading,
    });
  };
  return (
    <div className="sub-block related-words" data-kind={kind}>
      <div className="row gap-sm related-head">
        <strong>{title}</strong>
        <span className="tiny muted">
          {list.length}/{RELATED_MAX}
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={list.length >= RELATED_MAX}
          onClick={() => onChange([...list, { text: "", translationFa: "", translationEn: "" }])}
        >
          {kind === "synonyms" ? t("+ مترادف", "+ Synonym") : t("+ متضاد", "+ Antonym")}
        </Button>
      </div>
      {list.length === 0 ? (
        <p className="tiny muted">
          {kind === "synonyms"
            ? t("مترادفی ثبت نشده. فقط مترادف واقعی و رایج اضافه کنید.", "No synonym yet. Add only real, common synonyms.")
            : t("متضادی ثبت نشده. فقط متضاد واقعی اضافه کنید.", "No antonym yet. Add only real antonyms.")}
        </p>
      ) : (
        list.map((item, index) => (
          <div key={index} className="related-row form-grid">
            <Field label={t("واژه", "word")}>
              <TextInput value={item.text} dir="ltr" onChange={(value) => set(index, { text: value })} />
            </Field>
            <Field label={t("معنی فارسی", "meaning (FA)")}>
              <TextInput value={item.translationFa} dir="rtl" onChange={(value) => set(index, { translationFa: value })} />
            </Field>
            <Field label={t("معنی انگلیسی", "meaning (EN)")}>
              <TextInput value={item.translationEn} dir="ltr" onChange={(value) => set(index, { translationEn: value })} />
            </Field>
            <Field label={t("خوانش فارسی", "Persian reading")}>
              <TextInput value={item.faReading ?? ""} dir="rtl" onChange={(value) => set(index, { faReading: value })} />
            </Field>
            <Field label={t("تفاوت ظریف (فارسی)", "nuance (FA)")}>
              <TextInput value={item.noteFa ?? ""} dir="rtl" onChange={(value) => set(index, { noteFa: value })} />
            </Field>
            <Field label={t("تفاوت ظریف (انگلیسی)", "nuance (EN)")}>
              <TextInput value={item.noteEn ?? ""} dir="ltr" onChange={(value) => set(index, { noteEn: value })} />
            </Field>
            <Field label={t("کارت همین آهنگ (اختیاری)", "card in this song (optional)")}>
              <Select
                value={item.lexemeId ?? NO_LINK}
                onChange={(value) => link(index, value)}
                options={[
                  { value: NO_LINK, label: t("— بدون پیوند —", "— no link —") },
                  ...others.map((other) => ({ value: other.lexemeId, label: `${other.lemma} · ${other.lexemeId}` })),
                ]}
              />
            </Field>
            <div className="related-actions">
              <Button
                size="sm"
                variant="ghost"
                disabled={index === 0}
                onClick={() => {
                  const copy = [...list];
                  [copy[index - 1], copy[index]] = [copy[index], copy[index - 1]];
                  onChange(copy);
                }}
                title={t("بالا", "Up")}
              >
                <ArrowUp size={14} aria-hidden="true" />
              </Button>
              <Button size="sm" variant="danger" onClick={() => onChange(list.filter((_, other) => other !== index))}>
                {t("حذف", "Remove")}
              </Button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function GrammarEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  return (
    <Section
      title={t("کارت‌های گرامر", "Grammar cards")}
      description={t(
        "هر کارت یک نکتهٔ آموزشی است؛ conceptId اختیاری برای شمارش مفاهیم یکتا. جدول‌ها داخل کارت داده‌اند.",
        "Each card is one grammar item; the optional conceptId enables unique-concept counting. Tables inside cards are data.",
      )}
      actions={
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            update((draft) => {
              let index = 1;
              const used = new Set(draft.grammar.map((item) => item.id));
              while (used.has(`grammar-${index}`)) index += 1;
              draft.grammar.push({
                id: `grammar-${index}`,
                tagFa: "گرامر",
                tagEn: "Grammar",
                titleFa: "",
                titleEn: "",
                bodyFa: "",
                bodyEn: "",
                example: { text: "", translationFa: "", translationEn: "" },
                tone: "blue",
                tables: [],
              });
            })
          }
        >
          {t("افزودن نکته", "Add card")}
        </Button>
      }
    >
      {content.grammar.length === 0 ? (
        <p className="muted">{t("نکته‌ای تعریف نشده است.", "No grammar card yet.")}</p>
      ) : (
        <div className="card-list">
          {content.grammar.map((item, index) => (
            <GrammarCard
              key={item.id + index}
              item={item}
              star={<HighlightStar content={content} update={update} kind="grammar" id={item.id} />}
              onChange={(next) =>
                update((draft) => {
                  const before = draft.grammar[index].id;
                  draft.grammar[index] = next;
                  followItemEdit(draft, "grammar", before, next.id);
                })
              }
              onRemove={() =>
                update((draft) => {
                  const [removed] = draft.grammar.splice(index, 1);
                  if (removed) followItemEdit(draft, "grammar", removed.id, null);
                })
              }
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function GrammarCard({
  item,
  star,
  onChange,
  onRemove,
}: {
  item: GrammarItem;
  star?: React.ReactNode;
  onChange: (item: GrammarItem) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<GrammarItem>): void => onChange({ ...item, ...next });
  return (
    <article className="card">
      <header>
        <div className="row gap-sm">
          {star}
          <PlaySegment playKey={`grammar:${item.id}`} ids={item.lineIds ?? []} />
          <Badge tone="info">{item.titleFa || item.titleEn || "—"}</Badge>
          <Mono>{item.id}</Mono>
        </div>
        <Button size="sm" variant="danger" onClick={onRemove}>
          {t("حذف", "Remove")}
        </Button>
      </header>
      <UnitLinker
        multiple
        value={item.lineIds ?? []}
        onChange={(ids) => patch({ lineIds: ids.length ? ids : undefined })}
        label={t("سطرهایی که این گرامر در آن‌ها شنیده می‌شود (برای دکمهٔ ▶ در استودیو و برگهٔ هر خط در اندروید)", "Lines where this is heard (▶ in the studio and Android 0.1.1+)")}
      />
      <div className="form-grid">
        <Field label="id">
          <TextInput value={item.id} mono dir="ltr" onChange={(value) => patch({ id: value })} />
        </Field>
        <Field label="conceptId" hint={t("اختیاری، مثل en:present-continuous", "optional, e.g. en:present-continuous")}>
          <TextInput value={item.conceptId ?? ""} mono dir="ltr" onChange={(value) => patch({ conceptId: value || undefined })} />
        </Field>
        <Field label="tagFa">
          <TextInput value={item.tagFa} dir="rtl" onChange={(value) => patch({ tagFa: value })} />
        </Field>
        <Field label="tagEn">
          <TextInput value={item.tagEn} dir="ltr" onChange={(value) => patch({ tagEn: value })} />
        </Field>
        <Field label="titleFa">
          <TextInput value={item.titleFa} dir="rtl" onChange={(value) => patch({ titleFa: value })} />
        </Field>
        <Field label="titleEn">
          <TextInput value={item.titleEn} dir="ltr" onChange={(value) => patch({ titleEn: value })} />
        </Field>
        <Field label="bodyFa">
          <TextArea value={item.bodyFa} rows={3} dir="rtl" onChange={(value) => patch({ bodyFa: value })} />
        </Field>
        <Field label="bodyEn">
          <TextArea value={item.bodyEn} rows={3} dir="ltr" onChange={(value) => patch({ bodyEn: value })} />
        </Field>
        <Field label="takeawayFa">
          <TextInput value={item.takeawayFa ?? ""} dir="rtl" onChange={(value) => patch({ takeawayFa: value || undefined })} />
        </Field>
        <Field label="takeawayEn">
          <TextInput value={item.takeawayEn ?? ""} dir="ltr" onChange={(value) => patch({ takeawayEn: value || undefined })} />
        </Field>
        <Field label="tone">
          <Select
            value={(item.tone ?? "blue") as Tone}
            onChange={(value) => patch({ tone: value })}
            options={TONES.map((tone) => ({ value: tone, label: tone }))}
          />
        </Field>
      </div>

      <div className="sub-block">
        <strong>{t("مثال", "Example")}</strong>
        <div className="form-grid">
          <Field label={t("جمله", "sentence")} wide>
            <TextInput value={item.example.text} dir="ltr" onChange={(value) => patch({ example: { ...item.example, text: value } })} />
          </Field>
          <Field label="translationFa">
            <TextArea
              value={item.example.translationFa}
              rows={2}
              dir="rtl"
              onChange={(value) => patch({ example: { ...item.example, translationFa: value } })}
            />
          </Field>
          <Field label="translationEn">
            <TextArea
              value={item.example.translationEn}
              rows={2}
              dir="ltr"
              onChange={(value) => patch({ example: { ...item.example, translationEn: value } })}
            />
          </Field>
        </div>
      </div>

      <div className="sub-block">
        <div className="row between">
          <strong>{t("پرسش کوتاه (اختیاری)", "Quick check (optional)")}</strong>
          {item.check ? (
            <Button size="sm" variant="ghost" onClick={() => patch({ check: undefined })}>
              {t("حذف پرسش", "Remove check")}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                patch({ check: { promptFa: "", promptEn: "", answerFa: "", answerEn: "" } })
              }
            >
              {t("افزودن پرسش", "Add check")}
            </Button>
          )}
        </div>
        {item.check ? (
          <div className="form-grid">
            <Field label="promptFa">
              <TextInput value={item.check.promptFa} dir="rtl" onChange={(value) => patch({ check: { ...item.check!, promptFa: value } })} />
            </Field>
            <Field label="promptEn">
              <TextInput value={item.check.promptEn} dir="ltr" onChange={(value) => patch({ check: { ...item.check!, promptEn: value } })} />
            </Field>
            <Field label="answerFa">
              <TextInput value={item.check.answerFa} dir="rtl" onChange={(value) => patch({ check: { ...item.check!, answerFa: value } })} />
            </Field>
            <Field label="answerEn">
              <TextInput value={item.check.answerEn} dir="ltr" onChange={(value) => patch({ check: { ...item.check!, answerEn: value } })} />
            </Field>
          </div>
        ) : null}
      </div>

      <div className="sub-block">
        <div className="row between">
          <strong>{t("جدول‌های این نکته", "Tables in this card")}</strong>
          <Button size="sm" variant="ghost" onClick={() => patch({ tables: [...(item.tables ?? []), emptyTable()] })}>
            {t("افزودن جدول", "Add table")}
          </Button>
        </div>
        {(item.tables ?? []).map((table, index) => (
          <TableEditor
            key={index}
            table={table}
            onChange={(next) => {
              const tables = [...(item.tables ?? [])];
              tables[index] = next;
              patch({ tables });
            }}
            onRemove={() => patch({ tables: (item.tables ?? []).filter((_, position) => position !== index) })}
          />
        ))}
      </div>
    </article>
  );
}

function nextId(used: Iterable<string>, prefix: string): string {
  const taken = new Set(used);
  let index = 1;
  while (taken.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

export function newSentence(used: Iterable<string>, kind: SentenceKind): Sentence {
  return { id: nextId(used, "s"), kind, text: "", translationFa: "", translationEn: "", tone: "mint" };
}

export function newNote(used: Iterable<string>, kind: NoteKind, lineIds?: string[]): Note {
  return { id: nextId(used, "n"), kind, titleFa: "", titleEn: "", bodyFa: "", bodyEn: "", ...(lineIds?.length ? { lineIds } : {}) };
}

/**
 * "Sentences & expressions" (1.0.74): ONE list — useful sentences, idioms,
 * fixed expressions, phrasal verbs and slang; `kind` tells them apart and the
 * chips filter the list (Android shows the same kinds as labels and filters).
 */
function SentenceEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  const [filter, setFilter] = useState<SentenceKind | "all">("all");
  const [addKind, setAddKind] = useState<SentenceKind>("sentence");
  const count = (kind: SentenceKind): number => content.sentences.filter((item) => item.kind === kind).length;
  const shown = content.sentences.map((item, index) => ({ item, index })).filter(({ item }) => filter === "all" || item.kind === filter);
  return (
    <Section
      title={t("جمله‌ها و اصطلاحات", "Sentences & expressions")}
      description={t(
        "یک فهرست برای جمله‌های کاربردی و اصطلاح‌ها، عبارت‌های ثابت، فعل‌های عبارتی و عامیانه‌ها. نوع هر مورد را انتخاب کنید؛ اپ با همین نوع برچسب و فیلتر می‌زند.",
        "One list for useful sentences and idioms, fixed expressions, phrasal verbs and slang. Pick each item's kind; the app labels and filters by it.",
      )}
      actions={
        <div className="row gap-sm">
          <Select value={addKind} onChange={setAddKind} options={SENTENCE_KINDS.map((kind) => ({ value: kind, label: t(SENTENCE_KIND_LABELS[kind].fa, SENTENCE_KIND_LABELS[kind].en) }))} />
          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              update((draft) => {
                draft.sentences.push(newSentence(draft.sentences.map((item) => item.id), addKind));
              })
            }
          >
            {t("افزودن", "Add")}
          </Button>
        </div>
      }
    >
      <div className="filter-chips" role="group" aria-label={t("فیلتر نوع", "Kind filter")}>
        <button type="button" className={`chip${filter === "all" ? " chip-active" : ""}`} onClick={() => setFilter("all")}>
          {t("همه", "All")} <span className="chip-count">{content.sentences.length}</span>
        </button>
        {SENTENCE_KINDS.map((kind) => (
          <button key={kind} type="button" className={`chip${filter === kind ? " chip-active" : ""}`} onClick={() => setFilter(kind)}>
            {t(SENTENCE_KIND_LABELS[kind].fa, SENTENCE_KIND_LABELS[kind].en)} <span className="chip-count">{count(kind)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="muted">{t("موردی نیست.", "Nothing here.")}</p>
      ) : (
        <div className="card-list">
          {shown.map(({ item, index }) => (
            <SentenceCard
              key={item.id + index}
              sentence={item}
              star={<HighlightStar content={content} update={update} kind="sentences" id={item.id} />}
              onChange={(next) =>
                update((draft) => {
                  const before = draft.sentences[index].id;
                  draft.sentences[index] = next;
                  followItemEdit(draft, "sentences", before, next.id);
                })
              }
              onRemove={() =>
                update((draft) => {
                  const [removed] = draft.sentences.splice(index, 1);
                  if (removed) followItemEdit(draft, "sentences", removed.id, null);
                })
              }
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function SentenceCard({
  sentence,
  star,
  onChange,
  onRemove,
}: {
  sentence: Sentence;
  star?: React.ReactNode;
  onChange: (sentence: Sentence) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<Sentence>): void => onChange({ ...sentence, ...next });
  return (
    <article className="card">
      <header>
        <div className="row gap-sm">
          {star}
          <PlaySegment playKey={`sentence:${sentence.id}`} ids={sentence.lineId ? [sentence.lineId] : []} />
          <Badge tone={sentence.kind === "sentence" ? "info" : "ok"}>{t(SENTENCE_KIND_LABELS[sentence.kind].fa, SENTENCE_KIND_LABELS[sentence.kind].en)}</Badge>
          <span dir="ltr">{sentence.text || "—"}</span>
          <Mono>{sentence.id}</Mono>
        </div>
        <Button size="sm" variant="danger" onClick={onRemove}>
          {t("حذف", "Remove")}
        </Button>
      </header>
      <div className="form-grid">
        <Field label="id">
          <TextInput value={sentence.id} mono dir="ltr" onChange={(value) => patch({ id: value })} />
        </Field>
        <Field label={t("نوع", "kind")}>
          <Select
            value={sentence.kind}
            onChange={(kind) => patch({ kind })}
            options={SENTENCE_KINDS.map((kind) => ({ value: kind, label: t(SENTENCE_KIND_LABELS[kind].fa, SENTENCE_KIND_LABELS[kind].en) }))}
          />
        </Field>
        <div className="field field-wide">
          <UnitLinker
            value={sentence.lineId ? [sentence.lineId] : []}
            onChange={(ids) => patch({ lineId: ids[0] })}
            label={t("سطر مربوط (lineId) — پخش ▶ از همین سطر", "Linked line (lineId) — ▶ plays this line")}
          />
        </div>
        <Field label={t("متن", "text")} wide>
          <TextInput value={sentence.text} dir="ltr" onChange={(value) => patch({ text: value })} />
        </Field>
        <Field label="translationFa">
          <TextArea value={sentence.translationFa} rows={2} dir="rtl" onChange={(value) => patch({ translationFa: value })} />
        </Field>
        <Field label="translationEn">
          <TextArea value={sentence.translationEn} rows={2} dir="ltr" onChange={(value) => patch({ translationEn: value })} />
        </Field>
        <Field label={t("معنی تحت‌اللفظی (literalFa)", "literalFa")} hint={t("وقتی با معنی واقعی فرق دارد (اصطلاح).", "When it differs from the real meaning (idioms).")}>
          <TextInput value={sentence.literalFa ?? ""} dir="rtl" onChange={(value) => patch({ literalFa: value || undefined })} />
        </Field>
        <Field label="literalEn">
          <TextInput value={sentence.literalEn ?? ""} dir="ltr" onChange={(value) => patch({ literalEn: value || undefined })} />
        </Field>
        <Field label="contextFa">
          <TextInput value={sentence.contextFa ?? ""} dir="rtl" onChange={(value) => patch({ contextFa: value || undefined })} />
        </Field>
        <Field label="contextEn">
          <TextInput value={sentence.contextEn ?? ""} dir="ltr" onChange={(value) => patch({ contextEn: value || undefined })} />
        </Field>
      </div>
    </article>
  );
}

/**
 * Notes (1.0.74): extra points that are NOT grammar — culture, background,
 * colloquial speech, pronunciation, usage, common mistakes, humor, listening.
 * Lines are optional: a note without lines is about the whole song.
 */
function NoteEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  const [addKind, setAddKind] = useState<NoteKind>("culture");
  return (
    <Section
      title={t("نکته‌ها", "Notes")}
      description={t(
        "نکته گرامر نیست: فقط نکتهٔ آموزشی و مطمئن دربارهٔ خود زبان: تلفظ، شنیدن، محاوره، کاربرد واقعی (مثلاً فرق منطقه‌ای)، اشتباه رایج، فرهنگِ به‌کاربردن زبان یا شوخی. دربارهٔ خواننده و داستان آهنگ نکته ننویسید. گرامر را در تب «گرامر» بنویسید. نکته‌ای که سطر دارد در برگهٔ همان سطرها هم دیده می‌شود.",
        "Only certain, educational points about the language itself: pronunciation, listening, colloquial speech, real usage (e.g. a regional difference), a common mistake, the culture of using the language, or humor. No notes about the artist or the story of the song. Grammar goes in the Grammar tab. A note with lines also shows on those lines.",
      )}
      actions={
        <div className="row gap-sm">
          <Select value={addKind} onChange={setAddKind} options={authoringNoteKinds().map((kind) => ({ value: kind, label: t(NOTE_KIND_LABELS[kind].fa, NOTE_KIND_LABELS[kind].en) }))} />
          <Button
            size="sm"
            variant="primary"
            onClick={() =>
              update((draft) => {
                draft.notes.push(newNote(draft.notes.map((item) => item.id), addKind));
              })
            }
          >
            {t("افزودن نکته", "Add note")}
          </Button>
        </div>
      }
    >
      {content.notes.length === 0 ? (
        <p className="muted">{t("نکته‌ای نوشته نشده است. هر آهنگ دست‌کم ۳ نکته لازم دارد.", "No note yet. Every song needs at least 3 notes.")}</p>
      ) : (
        <div className="card-list">
          {content.notes.map((item, index) => (
            <NoteCard
              key={item.id + index}
              note={item}
              onChange={(next) =>
                update((draft) => {
                  draft.notes[index] = next;
                })
              }
              onRemove={() =>
                update((draft) => {
                  draft.notes.splice(index, 1);
                })
              }
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function NoteCard({ note, onChange, onRemove }: { note: Note; onChange: (note: Note) => void; onRemove: () => void }): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<Note>): void => onChange({ ...note, ...next });
  return (
    <article className="card">
      <header>
        <div className="row gap-sm">
          <PlaySegment playKey={`note:${note.id}`} ids={note.lineIds ?? []} />
          <Badge tone="info">{t(NOTE_KIND_LABELS[note.kind].fa, NOTE_KIND_LABELS[note.kind].en)}</Badge>
          <span>{note.titleFa || "—"}</span>
          <Mono>{note.id}</Mono>
        </div>
        <Button size="sm" variant="danger" onClick={onRemove}>
          {t("حذف", "Remove")}
        </Button>
      </header>
      <div className="form-grid">
        <Field label="id">
          <TextInput value={note.id} mono dir="ltr" onChange={(value) => patch({ id: value })} />
        </Field>
        <Field label={t("نوع", "kind")}>
          <Select value={note.kind} onChange={(kind) => patch({ kind })} options={authoringNoteKinds(note.kind).map((kind) => ({ value: kind, label: t(NOTE_KIND_LABELS[kind].fa, NOTE_KIND_LABELS[kind].en) }))} />
        </Field>
        <div className="field field-wide">
          <UnitLinker
            multiple
            value={note.lineIds ?? []}
            onChange={(ids) => patch({ lineIds: ids.length ? ids : undefined })}
            label={t("سطرهای مربوط (اختیاری؛ بدون سطر = نکتهٔ کل آهنگ)", "Related lines (optional; none = about the whole song)")}
          />
        </div>
        <Field label="titleFa">
          <TextInput value={note.titleFa} dir="rtl" onChange={(value) => patch({ titleFa: value })} />
        </Field>
        <Field label="titleEn">
          <TextInput value={note.titleEn ?? ""} dir="ltr" onChange={(value) => patch({ titleEn: value || undefined })} />
        </Field>
        <Field label="bodyFa" wide>
          <TextArea value={note.bodyFa} rows={3} dir="rtl" onChange={(value) => patch({ bodyFa: value })} />
        </Field>
        <Field label="bodyEn" wide>
          <TextArea value={note.bodyEn ?? ""} rows={3} dir="ltr" onChange={(value) => patch({ bodyEn: value || undefined })} />
        </Field>
      </div>
    </article>
  );
}

export { TableEditor, GrammarCard, SentenceCard, NoteCard };
