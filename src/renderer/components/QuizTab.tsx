import React from "react";
import { X } from "lucide-react";
import { alternateLineLanguage } from "@shared/types";
import type {
  ChoiceQuestion,
  DraftContent,
  MatchQuestion,
  OrderQuestion,
  Question,
  SpeakQuestion,
  TypingQuestion,
} from "@shared/types";
import { LISTEN_MAX_LINES, SUGGESTED_LISTENING, suggestListeningQuestions } from "@shared/practice";
import { ListeningGamesEditor } from "./ListeningGamesEditor";
import { useLang } from "../i18n";
import { PlaySegment, UnitLinker } from "./SegmentAudio";
import { Badge, Button, Callout, Field, Mono, Section, Select, TextArea, TextInput } from "./ui";
import type { UpdateContent } from "./ProjectPage";

type QuestionType = Question["type"];

const TYPE_LABEL: Record<QuestionType, { fa: string; en: string }> = {
  choice: { fa: "چهارگزینه‌ای", en: "choice" },
  match: { fa: "وصل‌کردن", en: "match" },
  order: { fa: "ساخت سطر", en: "order" },
  typing: { fa: "تایپ واژه", en: "typing" },
  speak: { fa: "گفتاری", en: "speak" },
};

/** Types that can play lyric lines as a listening question (practice v2, 1.0.61). */
const LISTENABLE = new Set<QuestionType>(["choice", "order", "typing"]);

function newId(prefix: string, used: Set<string>): string {
  let index = 1;
  while (used.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

function makeQuestion(type: QuestionType, content: DraftContent): Question {
  const used = new Set(content.questions.map((question) => question.id));
  const id = newId(`q-${type}`, used);
  const base = {
    id,
    skillFa: "تمرین",
    skillEn: "Practice",
    promptFa: "",
    promptEn: "",
    explanationFa: "",
    explanationEn: "",
    lineId: content.lyrics.find((line) => !alternateLineLanguage(content.targetLanguage, line))?.id,
  };
  if (type === "choice") {
    const question: ChoiceQuestion = {
      ...base,
      type: "choice",
      options: [
        { id: "a", fa: "", en: "" },
        { id: "b", fa: "", en: "" },
      ],
      correctId: "a",
    };
    return question;
  }
  if (type === "match") {
    const first = content.vocabulary[0]?.lexemeId ?? `${content.targetLanguage}:word`;
    const second = content.vocabulary[1]?.lexemeId ?? first;
    const question: MatchQuestion = {
      ...base,
      type: "match",
      pairs: [
        { id: "p1", text: content.vocabulary[0]?.lemma ?? "", fa: content.vocabulary[0]?.translationFa ?? "", en: content.vocabulary[0]?.translationEn ?? "", lexemeId: first },
        { id: "p2", text: content.vocabulary[1]?.lemma ?? "", fa: content.vocabulary[1]?.translationFa ?? "", en: content.vocabulary[1]?.translationEn ?? "", lexemeId: second },
      ],
    };
    return question;
  }
  if (type === "order") {
    const question: OrderQuestion = {
      ...base,
      type: "order",
      chunks: [
        { id: "c1", text: "" },
        { id: "c2", text: "" },
      ],
    };
    return question;
  }
  if (type === "speak") {
    const line = content.lyrics.find((item) => item.id === base.lineId);
    const question: SpeakQuestion = {
      ...base,
      skillFa: "تلفظ",
      skillEn: "Speaking",
      promptFa: "این خط رو بلند بگو.",
      promptEn: "Say this line out loud.",
      type: "speak",
      text: line?.text ?? "",
    };
    return question;
  }
  const question: TypingQuestion = {
    ...base,
    type: "typing",
    context: "",
    accepted: [""],
  };
  return question;
}

export function QuizTab({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="tab-body">
      <Section
        title={t("سؤال‌های آزمون", "Quiz questions")}
        description={t(
          "پنج قالب: چهارگزینه‌ای، وصل‌کردن، ساخت سطر، تایپ و گفتاری. هر چهارگزینه‌ای، ساخت سطر یا تایپ می‌تواند «شنیداری» باشد: خط‌هایش را انتخاب کنید تا اپ همان تکهٔ آهنگ را پخش کند. اپ از این نسخه هیچ سؤالی خودش نمی‌سازد؛ همهٔ سؤال‌ها همین‌هایند.",
          "Five types: choice, match, order, typing and speaking. A choice, order or typing question can be a listening one: pick its lines and the app plays exactly that part of the song. From this version the app makes no question of its own; these are all the questions.",
        )}
        actions={
          <div className="row gap-sm">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                update((draft) => {
                  draft.questions.push(...suggestListeningQuestions(draft, SUGGESTED_LISTENING));
                })
              }
            >
              + {t(`پیشنهاد ${SUGGESTED_LISTENING} سؤال شنیداری`, `Suggest ${SUGGESTED_LISTENING} listening questions`)}
            </Button>
            {(["choice", "match", "order", "typing", "speak"] as QuestionType[]).map((type) => (
              <Button
                key={type}
                size="sm"
                variant="ghost"
                onClick={() =>
                  update((draft) => {
                    draft.questions.push(makeQuestion(type, draft));
                  })
                }
              >
                + {t(TYPE_LABEL[type].fa, TYPE_LABEL[type].en)}
              </Button>
            ))}
          </div>
        }
      >
        {content.questions.length === 0 ? (
          <Callout tone="warn" title={t("سؤالی وجود ندارد", "No questions yet")}>
            {t("بستهٔ نهایی به حداقل یک سؤال نیاز دارد.", "The published pack needs at least one question.")}
          </Callout>
        ) : (
          <div className="card-list">
            {content.questions.map((question, index) => (
              <QuestionCard
                key={question.id + index}
                question={question}
                content={content}
                onChange={(next) =>
                  update((draft) => {
                    draft.questions[index] = next;
                  })
                }
                onRemove={() =>
                  update((draft) => {
                    draft.questions.splice(index, 1);
                  })
                }
              />
            ))}
          </div>
        )}
      </Section>
      <ListeningGamesEditor content={content} update={update} />
    </div>
  );
}

function QuestionCard({
  question,
  content,
  onChange,
  onRemove,
}: {
  question: Question;
  content: DraftContent;
  onChange: (question: Question) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const patch = (next: Partial<Question>): void => onChange({ ...question, ...next } as Question);

  return (
    <article className="card">
      <header>
        <div className="row gap-sm">
          <PlaySegment playKey={`question:${question.id}`} ids={question.listen?.lineIds ?? (question.lineId ? [question.lineId] : [])} />
          <Badge tone="info">{t(TYPE_LABEL[question.type].fa, TYPE_LABEL[question.type].en)}</Badge>
          {question.listen ? <Badge tone="ok">{t("شنیداری", "listening")}</Badge> : null}
          <Mono>{question.id}</Mono>
        </div>
        <Button size="sm" variant="danger" onClick={onRemove}>
          {t("حذف", "Remove")}
        </Button>
      </header>

      <div className="form-grid">
        <Field label="id">
          <TextInput value={question.id} mono dir="ltr" onChange={(value) => patch({ id: value })} />
        </Field>
        <div className="field field-wide">
          <UnitLinker
            value={question.lineId ? [question.lineId] : []}
            onChange={(ids) => patch({ lineId: ids[0] })}
            label={t("سطر مربوط (lineId) — پخش ▶ از همین سطر", "Linked line (lineId) — ▶ plays this line")}
          />
        </div>
        <Field label="skillFa">
          <TextInput value={question.skillFa} dir="rtl" onChange={(value) => patch({ skillFa: value })} />
        </Field>
        <Field label="skillEn">
          <TextInput value={question.skillEn} dir="ltr" onChange={(value) => patch({ skillEn: value })} />
        </Field>
        <Field label="promptFa">
          <TextArea value={question.promptFa} rows={2} dir="rtl" onChange={(value) => patch({ promptFa: value })} />
        </Field>
        <Field label="promptEn">
          <TextArea value={question.promptEn} rows={2} dir="ltr" onChange={(value) => patch({ promptEn: value })} />
        </Field>
        <Field label="explanationFa">
          <TextArea value={question.explanationFa} rows={2} dir="rtl" onChange={(value) => patch({ explanationFa: value })} />
        </Field>
        <Field label="explanationEn">
          <TextArea value={question.explanationEn} rows={2} dir="ltr" onChange={(value) => patch({ explanationEn: value })} />
        </Field>
        <Field
          label="relatedLexemeIds"
          hint={t("با کاما جدا کنید", "comma separated")}
          wide
        >
          <TextInput
            value={(question.relatedLexemeIds ?? []).join(", ")}
            mono
            dir="ltr"
            onChange={(value) =>
              patch({
                relatedLexemeIds: value
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
      </div>

      {question.type === "choice" ? <ChoiceEditor question={question} onChange={onChange} /> : null}
      {question.type === "match" ? <MatchEditor question={question} content={content} onChange={onChange} /> : null}
      {LISTENABLE.has(question.type) ? <ListenEditor question={question} content={content} onChange={onChange} /> : null}
      {question.type === "order" ? <OrderEditor question={question} onChange={onChange} /> : null}
      {question.type === "typing" ? <TypingEditor question={question} onChange={onChange} /> : null}
      {question.type === "speak" ? <SpeakEditor question={question} onChange={onChange} /> : null}

      <p className="tiny">
        {t("ارجاع واژگان باید در جدول واژگان بسته موجود باشد.", "Referenced lexemes must exist in this pack's vocabulary.")}
      </p>
    </article>
  );
}

function ChoiceEditor({ question, onChange }: { question: ChoiceQuestion; onChange: (question: Question) => void }): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="sub-block">
      <div className="row between">
        <strong>{t("گزینه‌ها", "Options")}</strong>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onChange({
              ...question,
              options: [...question.options, { id: `opt-${question.options.length + 1}`, fa: "", en: "" }],
            })
          }
        >
          {t("افزودن گزینه", "Add option")}
        </Button>
      </div>
      {question.options.map((option, index) => (
        <div key={index} className="option-row">
          <label className="row gap-sm tiny">
            <input
              type="radio"
              checked={question.correctId === option.id}
              onChange={() => onChange({ ...question, correctId: option.id })}
            />
            {t("درست", "correct")}
          </label>
          <TextInput
            value={option.id}
            mono
            dir="ltr"
            onChange={(value) => {
              const options = question.options.map((item) => ({ ...item }));
              const previous = options[index].id;
              options[index].id = value;
              onChange({
                ...question,
                options,
                correctId: question.correctId === previous ? value : question.correctId,
              });
            }}
          />
          <TextInput
            value={option.fa}
            dir="rtl"
            onChange={(value) => {
              const options = question.options.map((item) => ({ ...item }));
              options[index].fa = value;
              onChange({ ...question, options });
            }}
          />
          <TextInput
            value={option.en}
            dir="ltr"
            onChange={(value) => {
              const options = question.options.map((item) => ({ ...item }));
              options[index].en = value;
              onChange({ ...question, options });
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={question.options.length <= 2}
            onClick={() => onChange({ ...question, options: question.options.filter((_, position) => position !== index) })}
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function MatchEditor({
  question,
  content,
  onChange,
}: {
  question: MatchQuestion;
  content: DraftContent;
  onChange: (question: Question) => void;
}): React.ReactElement {
  const { t } = useLang();
  const lexemes = content.vocabulary.map((word) => ({ value: word.lexemeId, label: word.lexemeId }));
  return (
    <div className="sub-block">
      <div className="row between">
        <strong>{t("جفت‌های واژه–معنی", "Word/meaning pairs")}</strong>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onChange({
              ...question,
              pairs: [
                ...question.pairs,
                {
                  id: `p${question.pairs.length + 1}`,
                  text: "",
                  fa: "",
                  en: "",
                  lexemeId: content.vocabulary[0]?.lexemeId ?? `${content.targetLanguage}:word`,
                },
              ],
            })
          }
        >
          {t("افزودن جفت", "Add pair")}
        </Button>
      </div>
      {question.pairs.map((pair, index) => (
        <div key={index} className="pair-row">
          <TextInput
            value={pair.id}
            mono
            dir="ltr"
            onChange={(value) => {
              const pairs = question.pairs.map((item) => ({ ...item }));
              pairs[index].id = value;
              onChange({ ...question, pairs });
            }}
          />
          <TextInput
            value={pair.text}
            dir="ltr"
            onChange={(value) => {
              const pairs = question.pairs.map((item) => ({ ...item }));
              pairs[index].text = value;
              onChange({ ...question, pairs });
            }}
          />
          <TextInput
            value={pair.fa}
            dir="rtl"
            onChange={(value) => {
              const pairs = question.pairs.map((item) => ({ ...item }));
              pairs[index].fa = value;
              onChange({ ...question, pairs });
            }}
          />
          <TextInput
            value={pair.en}
            dir="ltr"
            onChange={(value) => {
              const pairs = question.pairs.map((item) => ({ ...item }));
              pairs[index].en = value;
              onChange({ ...question, pairs });
            }}
          />
          <Select
            value={pair.lexemeId}
            onChange={(value) => {
              const pairs = question.pairs.map((item) => ({ ...item }));
              pairs[index].lexemeId = value;
              onChange({ ...question, pairs });
            }}
            options={lexemes.length ? lexemes : [{ value: pair.lexemeId, label: pair.lexemeId }]}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={question.pairs.length <= 2}
            onClick={() => onChange({ ...question, pairs: question.pairs.filter((_, position) => position !== index) })}
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      ))}
    </div>
  );
}

function OrderEditor({ question, onChange }: { question: OrderQuestion; onChange: (question: Question) => void }): React.ReactElement {
  const { t } = useLang();
  const persian = question.chunksLanguage === "fa";
  const extras = question.extraChunks ?? [];
  const setExtras = (next: OrderQuestion["extraChunks"]): void => {
    const copy: OrderQuestion = { ...question, extraChunks: next };
    if (!next?.length) delete copy.extraChunks;
    else delete copy.presentationOrder;
    onChange(copy);
  };
  return (
    <div className="sub-block">
      <div className="form-grid">
        <Field label="chunksLanguage" hint={t("زبان تکه‌ها", "language of the pieces")}>
          <Select
            value={persian ? "fa" : "target"}
            onChange={(value) => {
              const copy: OrderQuestion = { ...question };
              if (value === "fa") copy.chunksLanguage = "fa";
              else delete copy.chunksLanguage;
              onChange(copy);
            }}
            options={[
              { value: "target", label: t("زبان آهنگ (ساخت جمله)", "Song language (build the sentence)") },
              { value: "fa", label: t("فارسی (ساخت معنی)", "Persian (build the meaning)") },
            ]}
          />
        </Field>
        {!persian ? (
          <Field label="translationFa" hint={t("معنی فارسی جمله؛ بعد از پاسخ نشان داده می‌شود", "Persian meaning, shown after the answer")}>
            <TextInput value={question.translationFa ?? ""} dir="rtl" onChange={(value) => onChange({ ...question, translationFa: value })} />
          </Field>
        ) : null}
      </div>
      <div className="row between">
        <strong>{t("تکه‌ها به ترتیب درست", "Chunks in the correct order")}</strong>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            onChange({
              ...question,
              chunks: [...question.chunks, { id: `c${question.chunks.length + 1}`, text: "" }],
            })
          }
        >
          {t("افزودن تکه", "Add chunk")}
        </Button>
      </div>
      {question.chunks.map((chunk, index) => (
        <div key={index} className="chunk-row">
          <span className="line-number">{index + 1}</span>
          <TextInput
            value={chunk.id}
            mono
            dir="ltr"
            onChange={(value) => {
              const chunks = question.chunks.map((item) => ({ ...item }));
              chunks[index].id = value;
              onChange({ ...question, chunks });
            }}
          />
          <TextInput
            value={chunk.text}
            dir={persian ? "rtl" : "ltr"}
            onChange={(value) => {
              const chunks = question.chunks.map((item) => ({ ...item }));
              chunks[index].text = value;
              onChange({ ...question, chunks });
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={question.chunks.length <= 2}
            onClick={() => onChange({ ...question, chunks: question.chunks.filter((_, position) => position !== index) })}
          >
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div className="row between">
        <strong>{t("تکه‌های غلط (extraChunks)", "Wrong pieces (extraChunks)")}</strong>
        <Button
          size="sm"
          variant="ghost"
          disabled={extras.length >= 6}
          onClick={() => setExtras([...extras, { id: `extra-${extras.length + 1}`, text: "" }])}
        >
          {t("افزودن تکهٔ غلط", "Add a wrong piece")}
        </Button>
      </div>
      {extras.length === 0 ? (
        <p className="tiny muted">{t("بدون تکهٔ غلط؛ اپ چیزی اضافه نمی‌کند.", "No wrong piece; the app adds none.")}</p>
      ) : null}
      {extras.map((extra, index) => (
        <div key={index} className="chunk-row">
          <span className="line-number">×</span>
          <TextInput
            value={extra.id}
            mono
            dir="ltr"
            onChange={(value) => setExtras(extras.map((item, position) => (position === index ? { ...item, id: value } : item)))}
          />
          <TextInput
            value={extra.text}
            dir={persian ? "rtl" : "ltr"}
            onChange={(value) => setExtras(extras.map((item, position) => (position === index ? { ...item, text: value } : item)))}
          />
          <Button size="sm" variant="ghost" onClick={() => setExtras(extras.filter((_, position) => position !== index))}>
            <X size={14} aria-hidden="true" />
          </Button>
        </div>
      ))}
    </div>
  );
}

/**
 * Listening (practice v2): the consecutive lyric lines the app plays for this
 * question. Their text stays hidden in the app until the answer.
 */
function ListenEditor({ question, content, onChange }: { question: Question; content: DraftContent; onChange: (question: Question) => void }): React.ReactElement {
  const { t } = useLang();
  const on = !!question.listen;
  const order = new Map(content.lyrics.map((line, index) => [line.id, index]));
  const first = content.lyrics.find((line) => !alternateLineLanguage(content.targetLanguage, line))?.id;
  return (
    <div className="sub-block">
      <label className="row gap-sm">
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => {
            const copy = { ...question } as Question;
            if (event.target.checked) {
              const start = question.lineId ?? first;
              copy.listen = { lineIds: start ? [start] : [] };
              if (copy.type === "order") delete copy.context;
            } else delete copy.listen;
            onChange(copy);
          }}
        />
        <strong>{t("سؤال شنیداری", "Listening question")}</strong>
        <span className="tiny muted">
          {t(
            `اپ فقط همین خط‌ها (۱ تا ${LISTEN_MAX_LINES} خط پشت‌سرهم) را از آهنگ پخش می‌کند و متنشان را تا پاسخ نشان نمی‌دهد؛ زمان کلیپ در خروجی از سینک لیریک نوشته می‌شود.`,
            `The app plays exactly these lines (1–${LISTEN_MAX_LINES} consecutive) and hides their text until the answer; the clip time is written from the lyric sync at export.`,
          )}
        </span>
      </label>
      {on ? (
        <div className="row gap-sm">
          <PlaySegment playKey={`listen:${question.id}`} ids={question.listen?.lineIds ?? []} />
          <div className="field field-wide">
            <UnitLinker
              multiple
              value={question.listen?.lineIds ?? []}
              onChange={(ids) =>
                onChange({
                  ...question,
                  listen: { lineIds: [...new Set(ids)].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)).slice(0, LISTEN_MAX_LINES) },
                } as Question)
              }
              label={t("خط‌های شنیداری (listen.lineIds)", "Listening lines (listen.lineIds)")}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SpeakEditor({ question, onChange }: { question: SpeakQuestion; onChange: (question: Question) => void }): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="sub-block">
      <div className="form-grid">
        <Field label="text" hint={t("جمله‌ای که زبان‌آموز می‌گوید", "the sentence the learner says")} wide>
          <TextInput value={question.text} dir="ltr" onChange={(value) => onChange({ ...question, text: value })} />
        </Field>
        <Field label="accepted" hint={t("صورت‌های دیگرِ قابل قبول، هر خط یکی (اختیاری)", "other accepted forms, one per line (optional)")} wide>
          <TextArea
            value={(question.accepted ?? []).join("\n")}
            rows={2}
            dir="ltr"
            onChange={(value) => {
              const accepted = value
                .split("\n")
                .map((item) => item.trim())
                .filter(Boolean);
              const copy: SpeakQuestion = { ...question, accepted };
              if (!accepted.length) delete copy.accepted;
              onChange(copy);
            }}
          />
        </Field>
        <Field label="minScore" hint={t("نمرهٔ قبولی ۳۰ تا ۱۰۰؛ خالی = ۷۰", "pass mark 30–100; empty = 70")}>
          <TextInput
            value={question.minScore === undefined ? "" : String(question.minScore)}
            mono
            dir="ltr"
            onChange={(value) => {
              const copy: SpeakQuestion = { ...question };
              const number = Number.parseInt(value, 10);
              if (Number.isFinite(number)) copy.minScore = number;
              else delete copy.minScore;
              onChange(copy);
            }}
          />
        </Field>
      </div>
    </div>
  );
}

function TypingEditor({ question, onChange }: { question: TypingQuestion; onChange: (question: Question) => void }): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="sub-block">
      <div className="form-grid">
        <Field label="context" hint={t("جمله با جای خالی", "sentence with a gap")} wide>
          <TextInput value={question.context} dir="ltr" onChange={(value) => onChange({ ...question, context: value })} />
        </Field>
        <Field label="accepted" hint={t("پاسخ‌های پذیرفته‌شده، هر خط یکی", "accepted answers, one per line")} wide>
          <TextArea
            value={question.accepted.join("\n")}
            rows={3}
            dir="ltr"
            onChange={(value) =>
              onChange({
                ...question,
                accepted: value
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}
