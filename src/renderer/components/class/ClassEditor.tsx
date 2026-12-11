import React, { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Braces, Copy, Play, Plus, Trash2 } from "lucide-react";
import {
  BANK_KEYS,
  BANK_LABELS,
  BANK_MIN,
  BOARD_OPS,
  CHAPTER_KINDS,
  CHAPTER_KIND_LABELS,
  CHECK_TYPES,
  CHECK_TYPE_LABELS,
  ELEMENT_TYPES,
  ELEMENT_TYPE_LABELS,
  LINE_ROLES,
  LINE_ROLE_LABELS,
  TEACH_KINDS,
  TEACH_KIND_LABELS,
  applyBoardOps,
  boardAtStepStart,
  emptyBoard,
  estimateClass,
  formatClock,
  isCheckStep,
  nextChapterId,
  nextElementId,
  nextStepId,
  segmentUses,
  type BoardState,
  type ClassBoardOp,
  type ClassChapter,
  type ClassCheck,
  type ClassCheckStep,
  type ClassCheckType,
  type ClassCue,
  type ClassElement,
  type ClassElementType,
  type ClassStep,
  type ClassTeachKind,
  type ClassTeachStep,
  type ClassTrack,
  type SongClass,
} from "@shared/songClass";
import type { Issue } from "@shared/types";
import { useLang } from "../../i18n";
import { Badge, Button, Callout, Toggle } from "../ui";
import { ClassBoard } from "./ClassBoard";
import { LinePicker, ObjectFields, SegmentPicker, SegmentTextArea, TimingDot, shortText, useClassEdit, ValueEditor } from "./ClassFields";

/* ------------------------------------------------------------------ */
/* Selection                                                            */
/* ------------------------------------------------------------------ */

export type ClassSelection =
  | { kind: "meta" }
  | { kind: "bank" }
  | { kind: "roles" }
  | { kind: "segments"; focus?: string }
  | { kind: "chapter"; id: string }
  | { kind: "step"; id: string };

export function findStep(cls: SongClass, id: string): { chapter: ClassChapter; chapterIndex: number; index: number; step: ClassStep } | null {
  for (const [chapterIndex, chapter] of cls.chapters.entries()) {
    const index = (chapter.steps ?? []).findIndex((step) => step.id === id);
    if (index >= 0) return { chapter, chapterIndex, index, step: chapter.steps[index] };
  }
  return null;
}

function kindLabel(step: ClassStep, lang: "fa" | "en"): string {
  if (isCheckStep(step)) {
    const type = CHECK_TYPE_LABELS[step.check?.type];
    return `${lang === "fa" ? "سؤال" : "Check"} · ${type ? (lang === "fa" ? type.fa : type.en) : step.check?.type}`;
  }
  const label = TEACH_KIND_LABELS[step.kind];
  return label ? (lang === "fa" ? label.fa : label.en) : step.kind;
}

function stepPreviewText(cls: SongClass, step: ClassStep): string {
  const segments = new Map(cls.segments.map((segment) => [segment.id, segment]));
  if (isCheckStep(step)) return step.check?.questionFa ?? "";
  for (const cue of step.cues ?? []) if (cue.say) return segments.get(cue.say)?.text ?? "";
  const element = (step.board ?? [])[0];
  if (element && "text" in element) return element.text;
  return "";
}

/* ------------------------------------------------------------------ */
/* Templates                                                            */
/* ------------------------------------------------------------------ */

function elementTemplate(type: ClassElementType, id: string, lineId: string): ClassElement {
  switch (type) {
    case "lyric":
      return { id, type, lineId };
    case "text":
      return { id, type, text: "", lang: "fa", style: "body" };
    case "word":
      return { id, type, text: "", meaningFa: "" };
    case "example":
      return { id, type, text: "", meaningFa: "" };
    case "rewrite":
      return { id, type, from: [{ id: "w-1", text: "" }], to: [{ id: "w-1", text: "" }] };
    case "table":
      return { id, type, columns: ["", ""], rows: [["", ""]] };
    case "compare":
      return {
        id,
        type,
        items: [
          { text: "", correct: true },
          { text: "", correct: false },
        ],
      };
    case "dialogue":
      return {
        id,
        type,
        lines: [
          { speaker: "a", text: "", meaningFa: "" },
          { speaker: "b", text: "", meaningFa: "" },
        ],
      };
    case "sound":
      return { id, type, written: "", spoken: "" };
  }
}

function checkTemplate(type: ClassCheckType, prompt: string, listen: string): ClassCheck {
  const base = { questionFa: "", prompt, explainFa: "" };
  switch (type) {
    case "choice":
      return {
        ...base,
        type,
        options: [
          { id: "o-1", text: "" },
          { id: "o-2", text: "" },
          { id: "o-3", text: "" },
        ],
        correctId: "o-1",
      };
    case "listen":
      return {
        ...base,
        type,
        listen,
        options: [
          { id: "o-1", text: "" },
          { id: "o-2", text: "" },
          { id: "o-3", text: "" },
        ],
        correctId: "o-1",
      };
    case "truefalse":
      return { ...base, type, statement: "", answer: true };
    case "blank":
      return { ...base, type, text: "___", answers: [""] };
    case "match":
      return {
        ...base,
        type,
        pairs: [
          { id: "p-1", left: "", right: "" },
          { id: "p-2", left: "", right: "" },
          { id: "p-3", left: "", right: "" },
        ],
      };
    case "order":
      return {
        ...base,
        type,
        chunks: [
          { id: "c-1", text: "" },
          { id: "c-2", text: "" },
          { id: "c-3", text: "" },
        ],
      };
  }
}

/** The teach step a new check replays by default: the nearest one before `index`. */
function previousTeachStep(cls: SongClass, chapterIndex: number, index: number): ClassTeachStep | null {
  const flat: { step: ClassStep; c: number; i: number }[] = [];
  cls.chapters.forEach((chapter, c) => (chapter.steps ?? []).forEach((step, i) => flat.push({ step, c, i })));
  let best: ClassTeachStep | null = null;
  for (const entry of flat) {
    if (entry.c > chapterIndex || (entry.c === chapterIndex && entry.i >= index)) break;
    if (!isCheckStep(entry.step)) best = entry.step;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Outline                                                              */
/* ------------------------------------------------------------------ */

function issueCount(issues: readonly Issue[], needle: string): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const issue of issues) {
    if (!issue.path.includes(needle)) continue;
    if (issue.severity === "error") errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}

function IssueBadge({ count }: { count: { errors: number; warnings: number } }): React.ReactElement | null {
  if (count.errors) return <span className="ce-issue is-error">{count.errors}</span>;
  if (count.warnings) return <span className="ce-issue is-warn">{count.warnings}</span>;
  return null;
}

export function ClassOutline({
  issues,
  selection,
  onSelect,
}: {
  issues: readonly Issue[];
  selection: ClassSelection;
  onSelect: (selection: ClassSelection) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const cls = ctx.cls;
  const [adding, setAdding] = useState<string | null>(null);
  const selected = (candidate: ClassSelection): boolean =>
    JSON.stringify(candidate) === JSON.stringify(selection.kind === "segments" ? { kind: "segments" } : selection);

  const addStep = (chapterIndex: number, kind: ClassTeachKind | ClassCheckType, check: boolean): void => {
    let id = "";
    ctx.mutate((draft) => {
      id = nextStepId(draft);
      const chapter = draft.chapters[chapterIndex];
      if (!chapter) return;
      let step: ClassStep;
      if (check) {
        const prompt = ctx.newSegment(draft, "teacher");
        const listen = kind === "listen" ? ctx.newSegment(draft, "model") : "";
        const previous = previousTeachStep(draft, chapterIndex, chapter.steps.length);
        step = { id, kind: "check", check: checkTemplate(kind as ClassCheckType, prompt, listen), replay: previous ? [{ step: previous.id }] : [] };
      } else {
        const say = ctx.newSegment(draft, "teacher");
        step = { id, kind: kind as ClassTeachKind, board: [], cues: [{ say }] };
      }
      chapter.steps.push(step);
    });
    setAdding(null);
    if (id) onSelect({ kind: "step", id });
  };

  const moveChapter = (index: number, delta: number): void =>
    ctx.mutate((draft) => {
      const target = index + delta;
      if (target < 0 || target >= draft.chapters.length) return;
      [draft.chapters[index], draft.chapters[target]] = [draft.chapters[target], draft.chapters[index]];
    });

  return (
    <nav className="ce-outline" aria-label={t("ساختار کلاس", "Class outline")}>
      <div className="ce-outline-group">
        <button type="button" className={`ce-node${selected({ kind: "meta" }) ? " is-on" : ""}`} onClick={() => onSelect({ kind: "meta" })}>
          {t("مشخصات کلاس", "Class details")}
          <IssueBadge count={issueCount(issues, "class.meta")} />
        </button>
        <button type="button" className={`ce-node${selected({ kind: "bank" }) ? " is-on" : ""}`} onClick={() => onSelect({ kind: "bank" })}>
          {t("بانک جمله‌های معلم", "Teacher phrase bank")}
          <IssueBadge count={issueCount(issues, "class.bank")} />
        </button>
        <button type="button" className={`ce-node${selected({ kind: "roles" }) ? " is-on" : ""}`} onClick={() => onSelect({ kind: "roles" })}>
          {t("نقش سطرها", "Line roles")} <span className="ce-count">{cls.lineRoles.length}</span>
          <IssueBadge count={issueCount(issues, "class.lineRoles")} />
        </button>
        <button type="button" className={`ce-node${selected({ kind: "segments" }) ? " is-on" : ""}`} onClick={() => onSelect({ kind: "segments" })}>
          {t("تکه‌های صدا", "Audio segments")} <span className="ce-count">{cls.segments.length}</span>
          <IssueBadge count={issueCount(issues, "class.segments")} />
        </button>
      </div>
      {cls.chapters.map((chapter, chapterIndex) => (
        <div key={chapter.id} className="ce-outline-group">
          <div className={`ce-chapter${selected({ kind: "chapter", id: chapter.id }) ? " is-on" : ""}`}>
            <button type="button" className="ce-chapter-title" onClick={() => onSelect({ kind: "chapter", id: chapter.id })}>
              <span className="ce-chapter-num">{chapterIndex + 1}</span>
              <span>{chapter.titleFa || t("(بی‌عنوان)", "(untitled)")}</span>
              <Badge tone="muted">
                {lang === "fa" ? (CHAPTER_KIND_LABELS[chapter.kind]?.fa ?? chapter.kind) : (CHAPTER_KIND_LABELS[chapter.kind]?.en ?? chapter.kind)}
              </Badge>
              <IssueBadge count={issueCount(issues, `class.chapters.${chapter.id}`)} />
            </button>
            <span className="ce-chapter-actions">
              <button
                type="button"
                className="cf-icon"
                disabled={chapterIndex === 0}
                onClick={() => moveChapter(chapterIndex, -1)}
                title={t("فصل بالاتر", "Move up")}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="cf-icon"
                disabled={chapterIndex === cls.chapters.length - 1}
                onClick={() => moveChapter(chapterIndex, 1)}
                title={t("فصل پایین‌تر", "Move down")}
              >
                <ArrowDown size={13} />
              </button>
              <button type="button" className="cf-icon" onClick={() => setAdding(adding === chapter.id ? null : chapter.id)} title={t("قدم تازه", "New step")}>
                <Plus size={13} />
              </button>
            </span>
          </div>
          {adding === chapter.id ? (
            <div className="ce-add-menu">
              <span className="tiny">{t("قدم آموزشی", "Teaching step")}</span>
              <div className="ce-add-grid">
                {TEACH_KINDS.map((kind) => (
                  <button type="button" key={kind} className="chip" onClick={() => addStep(chapterIndex, kind, false)}>
                    {lang === "fa" ? TEACH_KIND_LABELS[kind].fa : TEACH_KIND_LABELS[kind].en}
                  </button>
                ))}
              </div>
              <span className="tiny">{t("سؤال", "Check")}</span>
              <div className="ce-add-grid">
                {CHECK_TYPES.map((type) => (
                  <button type="button" key={type} className="chip" onClick={() => addStep(chapterIndex, type, true)}>
                    {lang === "fa" ? CHECK_TYPE_LABELS[type].fa : CHECK_TYPE_LABELS[type].en}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <ol className="ce-steps">
            {(chapter.steps ?? []).map((step) => (
              <li key={step.id}>
                <button
                  type="button"
                  className={`ce-step${selected({ kind: "step", id: step.id }) ? " is-on" : ""}${isCheckStep(step) ? " is-check" : ""}`}
                  onClick={() => onSelect({ kind: "step", id: step.id })}
                >
                  <span className="ce-step-top">
                    <code>{step.id}</code>
                    <span className="ce-step-kind">{kindLabel(step, lang)}</span>
                    {step.optional ? <span className="ce-flag">{t("اختیاری", "optional")}</span> : null}
                    <IssueBadge count={issueCount(issues, `class.steps.${step.id}`)} />
                  </span>
                  <span className="ce-step-text" dir="auto">
                    {shortText(stepPreviewText(cls, step), 60) || "—"}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        icon={Plus}
        onClick={() => {
          let id = "";
          ctx.mutate((draft) => {
            id = nextChapterId(draft);
            const outro = draft.chapters.findIndex((chapter) => chapter.kind === "outro");
            const chapter: ClassChapter = { id, kind: "section", titleFa: "", steps: [] };
            if (outro >= 0) draft.chapters.splice(outro, 0, chapter);
            else draft.chapters.push(chapter);
          });
          if (id) onSelect({ kind: "chapter", id });
        }}
      >
        {t("فصل تازه", "New chapter")}
      </Button>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Raw JSON of a node                                                   */
/* ------------------------------------------------------------------ */

function RawJson({ value, onApply }: { value: unknown; onApply: (next: unknown) => void }): React.ReactElement {
  const { t } = useLang();
  const original = useMemo(() => JSON.stringify(value, null, 2), [value]);
  const [text, setText] = useState(original);
  const [error, setError] = useState<string | null>(null);
  React.useEffect(() => {
    setText(original);
    setError(null);
  }, [original]);
  return (
    <div className="stack ce-raw">
      <textarea
        className={`input textarea mono cf-json${error ? " is-bad" : ""}`}
        dir="ltr"
        rows={Math.min(30, Math.max(8, text.split("\n").length))}
        value={text}
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
      />
      {error ? <Callout tone="bad">{error}</Callout> : null}
      <div className="row gap-sm">
        <Button
          size="sm"
          variant="primary"
          disabled={text === original}
          onClick={() => {
            try {
              onApply(JSON.parse(text));
              setError(null);
            } catch (cause) {
              setError(`${t("JSON معتبر نیست", "Invalid JSON")}: ${cause instanceof Error ? cause.message : String(cause)}`);
            }
          }}
        >
          {t("اعمال", "Apply")}
        </Button>
        <Button size="sm" variant="ghost" disabled={text === original} onClick={() => setText(original)}>
          {t("برگرداندن", "Revert")}
        </Button>
      </div>
    </div>
  );
}

function NodeIssues({ issues, needle }: { issues: readonly Issue[]; needle: string }): React.ReactElement | null {
  const { t } = useLang();
  const list = issues.filter((issue) => issue.path.includes(needle));
  if (!list.length) return null;
  return (
    <ul className="inline-issues ce-node-issues">
      {list.slice(0, 12).map((issue, index) => (
        <li key={index} className={`inline-issue${issue.severity === "error" ? " is-error" : ""}`}>
          <code>{issue.path.replace(/^class\./, "")}</code> {issue.message}
        </li>
      ))}
      {list.length > 12 ? <li className="tiny">{t(`و ${list.length - 12} مورد دیگر`, `and ${list.length - 12} more`)}</li> : null}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Node editors                                                         */
/* ------------------------------------------------------------------ */

export function MetaEditor({ issues, onRemoveClass }: { issues: readonly Issue[]; onRemoveClass: () => void }): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  const cls = ctx.cls;
  const estimate = useMemo(() => estimateClass(cls, ctx.lyrics, null), [cls, ctx.lyrics]);
  return (
    <div className="stack">
      <NodeIssues issues={issues} needle="class.meta" />
      <div className="form-grid">
        <label className="field">
          <span className="field-label">{t("عنوان کلاس", "Class title")} (≤80)</span>
          <input
            className="input"
            dir="rtl"
            value={cls.titleFa}
            maxLength={80}
            onChange={(event) => ctx.mutate((draft) => void (draft.titleFa = event.target.value))}
          />
        </label>
        <label className="field">
          <span className="field-label">{t("صدای معلم", "Teacher voice")}</span>
          <select
            className="input select"
            value={cls.voices.teacher}
            onChange={(event) => ctx.mutate((draft) => void (draft.voices.teacher = event.target.value as "woman" | "man"))}
          >
            <option value="woman">{t("زن", "Woman")}</option>
            <option value="man">{t("مرد", "Man")}</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">{t("صدای نمونه (زبان مقصد)", "Model voice (target language)")}</span>
          <select
            className="input select"
            value={cls.voices.model}
            onChange={(event) => ctx.mutate((draft) => void (draft.voices.model = event.target.value as "woman" | "man"))}
          >
            <option value="woman">{t("زن", "Woman")}</option>
            <option value="man">{t("مرد", "Man")}</option>
          </select>
        </label>
      </div>
      <label className="field field-wide">
        <span className="field-label">{t("خلاصه", "Summary")} (≤300)</span>
        <textarea
          className="input textarea"
          dir="rtl"
          rows={3}
          maxLength={300}
          value={cls.summaryFa}
          onChange={(event) => ctx.mutate((draft) => void (draft.summaryFa = event.target.value))}
        />
      </label>
      <div className="field field-wide">
        <span className="field-label">{t("هدف‌ها (۲ تا ۵)", "Goals (2–5)")}</span>
        <ValueEditor name="goalsFa" value={cls.goalsFa} onChange={(next) => ctx.mutate((draft) => void (draft.goalsFa = (next as string[]) ?? []))} />
      </div>
      <div className="replace-stats">
        <div>
          <b>{formatClock(estimate.fullMs)}</b>
          <span>{t("کامل", "full")}</span>
        </div>
        <div>
          <b>{formatClock(estimate.quickMs)}</b>
          <span>{t("سریع", "quick")}</span>
        </div>
        <div>
          <b>{estimate.checks}</b>
          <span>{t("سؤال", "checks")}</span>
        </div>
        <div>
          <b>{estimate.pauseFor}</b>
          <span>{t("تکرار کن", "repeats")}</span>
        </div>
        <div>
          <b>{Math.round((100 * estimate.modelChars) / Math.max(1, estimate.modelChars + estimate.teacherChars))}%</b>
          <span>{t("سهم صدای نمونه", "model share")}</span>
        </div>
      </div>
      <Callout tone="warn" title={t("حذف کلاس", "Remove the class")}>
        <div className="row between wrap gap-sm">
          <span>
            {t(
              "کل بخش کلاس از JSON این آهنگ برداشته می‌شود (با «برگشت» قابل بازگشت است). صدا و زمان‌ها در استودیو می‌مانند.",
              "Removes the whole class from this song's JSON (undo brings it back). Audio and timings stay in the studio.",
            )}
          </span>
          <Button size="sm" variant="danger" icon={Trash2} onClick={onRemoveClass}>
            {t("حذف کلاس", "Remove class")}
          </Button>
        </div>
      </Callout>
    </div>
  );
}

export function BankEditor({ issues }: { issues: readonly Issue[] }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const cls = ctx.cls;
  const segments = new Map(cls.segments.map((segment) => [segment.id, segment]));
  const uses = segmentUses(cls);
  return (
    <div className="stack">
      <p className="muted tiny">
        {t(
          "جمله‌های کوتاهی که معلم در جواب سؤال‌ها و موقعیت‌های ثابت می‌گوید. اپ هر بار یکی را بدون تکرار پشت‌سرهم انتخاب می‌کند.",
          "Short phrases the teacher says after answers and at fixed moments. The app picks one each time, never the same twice in a row.",
        )}
      </p>
      <NodeIssues issues={issues} needle="class.bank" />
      {BANK_KEYS.map((key) => {
        const ids = cls.bank[key] ?? [];
        return (
          <div key={key} className="ce-bank">
            <div className="row between">
              <strong>
                {lang === "fa" ? BANK_LABELS[key].fa : BANK_LABELS[key].en} <code className="tiny">{key}</code>
              </strong>
              <Badge tone={ids.length >= BANK_MIN[key] ? "ok" : "warn"}>
                {ids.length} / {t(`حداقل ${BANK_MIN[key]}`, `min ${BANK_MIN[key]}`)}
              </Badge>
            </div>
            {ids.map((id, index) => {
              const segment = segments.get(id);
              return (
                <div key={`${id}-${index}`} className="ce-bank-row">
                  <code className="tiny">{id}</code>
                  <TimingDot timing={ctx.timings.get(id)} />
                  {segment ? <SegmentTextArea segment={segment} /> : <span className="warn-text">{t("تکه پیدا نشد", "segment missing")}</span>}
                  {ctx.playSegment && segment ? (
                    <button type="button" className="cf-icon" onClick={() => ctx.playSegment?.(id)} title={t("پخش", "Play")}>
                      <Play size={13} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="cf-icon"
                    onClick={() =>
                      ctx.mutate((draft) => {
                        draft.bank[key] = draft.bank[key].filter((_, at) => at !== index);
                        // A phrase only the bank used goes away with it.
                        if ((uses.get(id) ?? []).length <= 1) draft.segments = draft.segments.filter((item) => item.id !== id);
                      })
                    }
                    title={t("حذف", "Remove")}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="cf-add"
              onClick={() =>
                ctx.mutate((draft) => {
                  const id = ctx.newSegment(draft, "teacher");
                  draft.bank[key] = [...(draft.bank[key] ?? []), id];
                })
              }
            >
              <Plus size={13} /> {t("جملهٔ تازه", "New phrase")}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function RolesEditor({ issues }: { issues: readonly Issue[] }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const roles = new Map(ctx.cls.lineRoles.map((role) => [role.lineId, role]));
  return (
    <div className="stack">
      <p className="muted tiny">
        {t(
          "هر سطر آهنگ: «آموزش کامل»، «مرور سریع»، «تکراری» (به سطر اول اشاره می‌کند و آموزش ویژه نمی‌گیرد) یا «رد» (آواها و سطرهای زبان دیگر).",
          "Each lyric line: teach fully, quick, recall (points to its first occurrence, no special teaching) or skip (vocalisations and other-language lines).",
        )}
      </p>
      <NodeIssues issues={issues} needle="class.lineRoles" />
      <table className="grid-table ce-roles">
        <thead>
          <tr>
            <th>#</th>
            <th>{t("سطر", "Line")}</th>
            <th>{t("نقش", "Role")}</th>
            <th>{t("همان سطر", "Same as")}</th>
          </tr>
        </thead>
        <tbody>
          {ctx.lyrics.map((line, index) => {
            const role = roles.get(line.id);
            return (
              <tr key={line.id}>
                <td className="tiny">{index + 1}</td>
                <td>
                  <div dir="ltr">{line.text}</div>
                  <div className="tiny" dir="rtl">
                    {line.translationFa}
                  </div>
                </td>
                <td>
                  <select
                    className="input select"
                    value={role?.role ?? ""}
                    onChange={(event) =>
                      ctx.mutate((draft) => {
                        const value = event.target.value as (typeof LINE_ROLES)[number] | "";
                        draft.lineRoles = draft.lineRoles.filter((item) => item.lineId !== line.id);
                        if (!value) return;
                        const entry = { lineId: line.id, role: value, ...(value === "recall" && role?.sameAs ? { sameAs: role.sameAs } : {}) };
                        const order = ctx.lyrics.map((item) => item.id);
                        draft.lineRoles.push(entry);
                        draft.lineRoles.sort((a, b) => order.indexOf(a.lineId) - order.indexOf(b.lineId));
                      })
                    }
                  >
                    <option value="">{t("— بدون نقش —", "— none —")}</option>
                    {LINE_ROLES.map((value) => (
                      <option key={value} value={value}>
                        {lang === "fa" ? LINE_ROLE_LABELS[value].fa : LINE_ROLE_LABELS[value].en}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {role?.role === "recall" ? (
                    <LinePicker
                      value={role.sameAs}
                      allowNone
                      onChange={(id) =>
                        ctx.mutate((draft) => {
                          const target = draft.lineRoles.find((item) => item.lineId === line.id);
                          if (!target) return;
                          if (id) target.sameAs = id;
                          else delete target.sameAs;
                        })
                      }
                    />
                  ) : (
                    <span className="tiny">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function SegmentsEditor({
  issues,
  focus,
  onOpenStep,
}: {
  issues: readonly Issue[];
  focus?: string;
  onOpenStep: (id: string) => void;
}): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  const [track, setTrack] = useState<ClassTrack | "all">("all");
  const [query, setQuery] = useState("");
  const uses = useMemo(() => segmentUses(ctx.cls), [ctx.cls]);
  const unused = ctx.cls.segments.filter((segment) => !(uses.get(segment.id) ?? []).length);
  const list = ctx.cls.segments.filter(
    (segment) =>
      (track === "all" || segment.track === track) && (!query || segment.text.toLowerCase().includes(query.toLowerCase()) || segment.id.includes(query)),
  );
  React.useEffect(() => {
    if (focus) document.getElementById(`ce-seg-${focus}`)?.scrollIntoView({ block: "center" });
  }, [focus]);
  return (
    <div className="stack">
      <NodeIssues issues={issues} needle="class.segments" />
      <div className="row gap-sm wrap">
        {(["all", "teacher", "model"] as const).map((value) => (
          <button type="button" key={value} className={`chip${track === value ? " chip-active" : ""}`} onClick={() => setTrack(value)}>
            {value === "all" ? t("همه", "All") : value === "teacher" ? t("معلم (فارسی)", "Teacher (Persian)") : t("نمونه (زبان مقصد)", "Model (target)")}
          </button>
        ))}
        <input className="input search" value={query} placeholder={t("جست‌وجو…", "Search…")} onChange={(event) => setQuery(event.target.value)} />
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          onClick={() =>
            ctx.mutate((draft) => {
              ctx.newSegment(draft, track === "model" ? "model" : "teacher");
            })
          }
        >
          {t("تکهٔ تازه", "New segment")}
        </Button>
        {unused.length ? (
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={() => ctx.mutate((draft) => void (draft.segments = draft.segments.filter((segment) => (uses.get(segment.id) ?? []).length > 0)))}
          >
            {t(`حذف ${unused.length} تکهٔ بی‌استفاده`, `Remove ${unused.length} unused`)}
          </Button>
        ) : null}
      </div>
      <div className="ce-seg-table">
        {list.map((segment) => {
          const used = uses.get(segment.id) ?? [];
          return (
            <div
              key={segment.id}
              id={`ce-seg-${segment.id}`}
              className={`ce-seg-row${focus === segment.id ? " is-focus" : ""}${used.length ? "" : " is-unused"}`}
            >
              <div className="ce-seg-meta">
                <code>{segment.id}</code>
                <TimingDot timing={ctx.timings.get(segment.id)} />
                {ctx.playSegment ? (
                  <button type="button" className="cf-icon" onClick={() => ctx.playSegment?.(segment.id)} title={t("پخش", "Play")}>
                    <Play size={13} />
                  </button>
                ) : null}
              </div>
              <SegmentTextArea segment={segment} />
              <div className="ce-seg-flags">
                {segment.track === "model" ? (
                  <>
                    <label className="row gap-sm tiny">
                      <input
                        type="checkbox"
                        checked={!!segment.slow}
                        onChange={(event) =>
                          ctx.mutate((draft) => {
                            const target = draft.segments.find((item) => item.id === segment.id);
                            if (!target) return;
                            if (event.target.checked) target.slow = true;
                            else delete target.slow;
                          })
                        }
                      />
                      {t("آهسته", "slow")}
                    </label>
                    <select
                      className="input select ce-speaker"
                      value={segment.speaker ?? ""}
                      onChange={(event) =>
                        ctx.mutate((draft) => {
                          const target = draft.segments.find((item) => item.id === segment.id);
                          if (!target) return;
                          if (event.target.value) target.speaker = event.target.value as "a" | "b";
                          else delete target.speaker;
                        })
                      }
                    >
                      <option value="">{t("گوینده: پیش‌فرض", "speaker: default")}</option>
                      <option value="a">A</option>
                      <option value="b">B</option>
                    </select>
                  </>
                ) : null}
                <span className="ce-uses">
                  {used.length === 0 ? (
                    <span className="warn-text tiny">{t("بی‌استفاده", "unused")}</span>
                  ) : (
                    used.slice(0, 4).map((use, index) =>
                      use.stepId ? (
                        <button type="button" key={index} className="ce-use" onClick={() => onOpenStep(use.stepId!)}>
                          {use.stepId}
                        </button>
                      ) : (
                        <span key={index} className="ce-use">
                          {use.bank}
                        </span>
                      ),
                    )
                  )}
                  {used.length > 4 ? <span className="tiny">+{used.length - 4}</span> : null}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ChapterEditor({ chapterId, issues, onDeleted }: { chapterId: string; issues: readonly Issue[]; onDeleted: () => void }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const chapter = ctx.cls.chapters.find((item) => item.id === chapterId);
  if (!chapter) return <p className="muted">{t("این فصل دیگر وجود ندارد.", "This chapter no longer exists.")}</p>;
  const set = (mutator: (target: ClassChapter) => void): void =>
    ctx.mutate((draft) => {
      const target = draft.chapters.find((item) => item.id === chapterId);
      if (target) mutator(target);
    });
  return (
    <div className="stack">
      <NodeIssues issues={issues} needle={`class.chapters.${chapterId}`} />
      <div className="form-grid">
        <label className="field">
          <span className="field-label">{t("عنوان فصل", "Chapter title")}</span>
          <input className="input" dir="rtl" value={chapter.titleFa} onChange={(event) => set((target) => void (target.titleFa = event.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">{t("نوع", "Kind")}</span>
          <select
            className="input select"
            value={chapter.kind}
            onChange={(event) => set((target) => void (target.kind = event.target.value as ClassChapter["kind"]))}
          >
            {CHAPTER_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {lang === "fa" ? CHAPTER_KIND_LABELS[kind].fa : CHAPTER_KIND_LABELS[kind].en}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted tiny">
        {t(
          `${chapter.steps.length} قدم (۱ تا ۴۰). قدم تازه را از دکمهٔ + کنار فصل اضافه کنید.`,
          `${chapter.steps.length} steps (1–40). Add a step with the + next to the chapter.`,
        )}
      </p>
      <div className="row gap-sm">
        <Button
          size="sm"
          variant="danger"
          icon={Trash2}
          onClick={() => {
            ctx.mutate((draft) => void (draft.chapters = draft.chapters.filter((item) => item.id !== chapterId)));
            onDeleted();
          }}
        >
          {t("حذف فصل و قدم‌هایش", "Delete the chapter and its steps")}
        </Button>
      </div>
      <RawJson
        value={chapter}
        onApply={(next) =>
          ctx.mutate((draft) => {
            const index = draft.chapters.findIndex((item) => item.id === chapterId);
            if (index >= 0) draft.chapters[index] = next as ClassChapter;
          })
        }
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step editor                                                          */
/* ------------------------------------------------------------------ */

const CUE_KINDS = ["say", "song", "pauseMs", "pauseFor", "wait"] as const;
type CueKind = (typeof CUE_KINDS)[number];

function cueKind(cue: ClassCue): CueKind {
  if (cue.say) return "say";
  if (cue.song) return "song";
  if (typeof cue.pauseMs === "number") return "pauseMs";
  if (cue.pauseFor) return "pauseFor";
  return "wait";
}

const CUE_LABEL: Record<CueKind, { fa: string; en: string }> = {
  say: { fa: "گفتار", en: "Say" },
  song: { fa: "پخش آهنگ", en: "Song" },
  pauseMs: { fa: "مکث", en: "Pause" },
  pauseFor: { fa: "تکرار کن (نوبت تو)", en: "Repeat after me" },
  wait: { fa: "منتظر «ادامه»", en: "Wait for tap" },
};

function AboutEditor({ step, set }: { step: ClassStep; set: (mutator: (target: ClassStep) => void) => void }): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  const about = step.about ?? {};
  const field = (key: "lexemeIds" | "grammarIds" | "idiomIds" | "sentenceIds", label: string): React.ReactElement => (
    <label className="field">
      <span className="field-label">
        {label} <code>{key}</code>
      </span>
      <input
        className="input mono"
        dir="ltr"
        value={(about[key] ?? []).join(", ")}
        placeholder="id, id"
        onChange={(event) =>
          set((target) => {
            const values = event.target.value
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean);
            const next = { ...(target.about ?? {}) };
            if (values.length) next[key] = values;
            else delete next[key];
            if (Object.keys(next).length) target.about = next;
            else delete target.about;
          })
        }
      />
    </label>
  );
  const lines = about.lineIds ?? [];
  return (
    <details className="ce-about" open={!!lines.length}>
      <summary>{t("دربارهٔ (پیوند به سطرها، لغت‌ها و گرامر)", "About (links to lines, words and grammar)")}</summary>
      <div className="ce-line-chips">
        {ctx.lyrics.map((line, index) => (
          <button
            type="button"
            key={line.id}
            className={`chip${lines.includes(line.id) ? " chip-active" : ""}`}
            title={line.text}
            onClick={() =>
              set((target) => {
                const current = target.about?.lineIds ?? [];
                const nextLines = current.includes(line.id)
                  ? current.filter((id) => id !== line.id)
                  : ctx.lyrics.map((item) => item.id).filter((id) => id === line.id || current.includes(id));
                const next = { ...(target.about ?? {}) };
                if (nextLines.length) next.lineIds = nextLines;
                else delete next.lineIds;
                if (Object.keys(next).length) target.about = next;
                else delete target.about;
              })
            }
          >
            {index + 1}
          </button>
        ))}
      </div>
      <div className="form-grid">
        {field("lexemeIds", t("لغت‌ها", "Lexemes"))}
        {field("grammarIds", t("گرامر", "Grammar"))}
        {field("idiomIds", t("اصطلاح‌ها", "Idioms"))}
        {field("sentenceIds", t("جمله‌ها", "Sentences"))}
      </div>
    </details>
  );
}

function OpsEditor({
  ops,
  elements,
  onChange,
}: {
  ops: readonly ClassBoardOp[];
  elements: readonly ClassElement[];
  onChange: (ops: ClassBoardOp[]) => void;
}): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="ce-ops">
      {ops.map((op, index) => (
        <span key={index} className="ce-op">
          <select
            className="input select"
            value={op.op}
            onChange={(event) => onChange(ops.map((item, at) => (at === index ? { ...item, op: event.target.value as ClassBoardOp["op"] } : item)))}
          >
            {BOARD_OPS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {op.op !== "clear" && op.op !== "unfocus" ? (
            <select
              className="input select"
              value={op.el ?? ""}
              onChange={(event) => onChange(ops.map((item, at) => (at === index ? { ...item, el: event.target.value || undefined } : item)))}
            >
              <option value="">{t("عنصر…", "element…")}</option>
              {elements.map((element) => (
                <option key={element.id} value={element.id}>
                  {element.id} · {element.type}
                </option>
              ))}
            </select>
          ) : null}
          {op.op === "highlight" ? (
            <input
              className="input"
              dir="auto"
              value={op.text ?? ""}
              placeholder={t("متن برای ماژیک", "text to mark")}
              onChange={(event) => onChange(ops.map((item, at) => (at === index ? { ...item, text: event.target.value } : item)))}
            />
          ) : null}
          <button type="button" className="cf-icon" onClick={() => onChange(ops.filter((_, at) => at !== index))} title={t("حذف", "Remove")}>
            <Trash2 size={12} />
          </button>
        </span>
      ))}
      {ops.length < 8 ? (
        <button
          type="button"
          className="cf-add"
          onClick={() => onChange([...ops, { op: "show", el: elements.find((element) => !ops.some((item) => item.el === element.id))?.id }])}
        >
          <Plus size={12} /> {t("کار روی تخته", "Board op")}
        </button>
      ) : null}
    </div>
  );
}

function CueEditor({
  cue,
  index,
  count,
  elements,
  selected,
  onSelect,
  onChange,
  onMove,
  onRemove,
}: {
  cue: ClassCue;
  index: number;
  count: number;
  elements: readonly ClassElement[];
  selected: boolean;
  onSelect: () => void;
  onChange: (cue: ClassCue) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const kind = cueKind(cue);
  const board = cue.board;
  const withBoard = (next: ClassCue): ClassCue => (board?.length ? { ...next, board } : next);
  const changeKind = (next: CueKind): void => {
    let created: string | undefined;
    if (next === "say" || next === "pauseFor") {
      const existing = next === "pauseFor" ? ctx.cls.segments.find((segment) => segment.track === "model")?.id : undefined;
      if (!existing) {
        ctx.mutate((draft) => {
          created = ctx.newSegment(draft, next === "pauseFor" ? "model" : "teacher");
        });
      } else created = existing;
    }
    if (next === "say") onChange(withBoard({ say: created }));
    else if (next === "song") onChange(withBoard({ song: ctx.lyrics[0]?.id }));
    else if (next === "pauseMs") onChange(withBoard({ pauseMs: 1500 }));
    else if (next === "pauseFor") onChange(withBoard({ pauseFor: created }));
    else onChange(withBoard({ wait: "tap" }));
  };
  return (
    <div className={`ce-cue${selected ? " is-on" : ""}`} onClick={onSelect}>
      <div className="ce-cue-head">
        <span className="ce-cue-num">{index}</span>
        <select className="input select ce-cue-kind" value={kind} onChange={(event) => changeKind(event.target.value as CueKind)}>
          {CUE_KINDS.map((value) => (
            <option key={value} value={value}>
              {lang === "fa" ? CUE_LABEL[value].fa : CUE_LABEL[value].en}
            </option>
          ))}
        </select>
        <span className="cf-item-actions">
          <button type="button" className="cf-icon" disabled={index === 0} onClick={() => onMove(-1)} title={t("بالا", "Up")}>
            <ArrowUp size={13} />
          </button>
          <button type="button" className="cf-icon" disabled={index === count - 1} onClick={() => onMove(1)} title={t("پایین", "Down")}>
            <ArrowDown size={13} />
          </button>
          <button type="button" className="cf-icon" onClick={onRemove} title={t("حذف", "Remove")}>
            <Trash2 size={13} />
          </button>
        </span>
      </div>
      <div className="ce-cue-body">
        {kind === "say" ? <SegmentPicker value={cue.say} onChange={(id) => onChange(withBoard({ say: id }))} /> : null}
        {kind === "pauseFor" ? (
          <>
            <SegmentPicker value={cue.pauseFor} track="model" onChange={(id) => onChange(withBoard({ pauseFor: id }))} />
            <span className="tiny">
              {t(
                "مکث = ۱٫۵ برابر مدت این تکه + ۱ ثانیه (۲ تا ۱۲ ثانیه). تکه پخش نمی‌شود؛ فقط زمان مکث را می‌سازد.",
                "Pause = 1.5 × this segment + 1 s (2–12 s). The segment is not played; it only sets the pause length.",
              )}
            </span>
          </>
        ) : null}
        {kind === "song" ? (
          <div className="row gap-sm wrap">
            <LinePicker value={cue.song} onChange={(id) => onChange(withBoard({ song: id, ...(cue.songTo ? { songTo: cue.songTo } : {}) }))} />
            <span className="tiny">{t("تا", "to")}</span>
            <LinePicker value={cue.songTo} allowNone onChange={(id) => onChange(withBoard({ song: cue.song, ...(id ? { songTo: id } : {}) }))} />
          </div>
        ) : null}
        {kind === "pauseMs" ? (
          <label className="row gap-sm">
            <input
              className="input cf-num"
              type="number"
              min={300}
              max={15000}
              step={100}
              value={cue.pauseMs ?? 0}
              onChange={(event) => onChange(withBoard({ pauseMs: Number(event.target.value) }))}
            />
            <span className="tiny">ms (300–15000)</span>
          </label>
        ) : null}
        {kind === "wait" ? (
          <span className="tiny">{t("کلاس می‌ایستد تا کاربر «ادامه» را بزند.", "The class stops until the learner taps Continue.")}</span>
        ) : null}
        <OpsEditor
          ops={board ?? []}
          elements={elements}
          onChange={(ops) => {
            const next = { ...cue };
            if (ops.length) next.board = ops;
            else delete next.board;
            onChange(next);
          }}
        />
      </div>
    </div>
  );
}

function TeachEditor({ step, set }: { step: ClassTeachStep; set: (mutator: (target: ClassTeachStep) => void) => void }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const [cueIndex, setCueIndex] = useState<number>(Math.max(0, (step.cues ?? []).length - 1));
  const [newType, setNewType] = useState<ClassElementType>("word");
  const elements = step.board ?? [];
  const cues = step.cues ?? [];

  // Board preview after the selected cue (the step starts on a clean board unless keepBoard).
  const board: BoardState = useMemo(() => {
    let state = emptyBoard();
    for (const cue of cues.slice(0, Math.min(cueIndex, cues.length - 1) + 1)) state = applyBoardOps(state, cue.board);
    return state;
  }, [cues, cueIndex]);
  const keptPreview = useMemo(() => {
    if (!step.keepBoard) return [];
    const position = findStep(ctx.cls, step.id);
    if (!position || position.index === 0) return [];
    const previous = position.chapter.steps[position.index - 1];
    if (!previous || isCheckStep(previous)) return [];
    let state = emptyBoard();
    for (const cue of previous.cues ?? []) state = applyBoardOps(state, cue.board);
    return boardAtStepStart({ step: previous, state }, step).kept;
  }, [ctx.cls, step]);

  const addCue = (kind: CueKind): void => {
    ctx.mutate((draft) => {
      const position = findStep(draft, step.id);
      if (!position || isCheckStep(position.step)) return;
      const target = position.step;
      target.cues = target.cues ?? [];
      let cue: ClassCue;
      if (kind === "say") cue = { say: ctx.newSegment(draft, "teacher") };
      else if (kind === "pauseFor") {
        const lastModel = [...target.cues]
          .reverse()
          .find((item) => item.say && draft.segments.find((segment) => segment.id === item.say)?.track === "model")?.say;
        cue = { pauseFor: lastModel ?? ctx.newSegment(draft, "model") };
      } else if (kind === "song") cue = { song: target.about?.lineIds?.[0] ?? ctx.lyrics[0]?.id ?? "" };
      else if (kind === "pauseMs") cue = { pauseMs: 1500 };
      else cue = { wait: "tap" };
      target.cues.push(cue);
    });
    setCueIndex(cues.length);
  };

  return (
    <>
      <section className="ce-section">
        <div className="row between">
          <h4>
            {t("عنصرهای تخته", "Board elements")} <span className="ce-count">{elements.length}</span>
          </h4>
          <span className="row gap-sm">
            <select className="input select" value={newType} onChange={(event) => setNewType(event.target.value as ClassElementType)}>
              {ELEMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {lang === "fa" ? ELEMENT_TYPE_LABELS[type].fa : ELEMENT_TYPE_LABELS[type].en}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              icon={Plus}
              onClick={() =>
                set((target) => {
                  const id = nextElementId(target);
                  target.board = [...(target.board ?? []), elementTemplate(newType, id, target.about?.lineIds?.[0] ?? ctx.lyrics[0]?.id ?? "")];
                })
              }
            >
              {t("افزودن", "Add")}
            </Button>
          </span>
        </div>
        {elements.length === 0 ? <p className="muted tiny">{t("این قدم چیزی روی تخته نمی‌نویسد.", "This step writes nothing on the board.")}</p> : null}
        {elements.map((element, index) => (
          <div key={element.id} className="cf-item ce-element">
            <div className="cf-item-head">
              <strong>
                <code>{element.id}</code> {lang === "fa" ? ELEMENT_TYPE_LABELS[element.type]?.fa : ELEMENT_TYPE_LABELS[element.type]?.en}
              </strong>
              <span className="cf-item-actions">
                <button
                  type="button"
                  className="cf-icon"
                  disabled={index === 0}
                  onClick={() =>
                    set((target) => {
                      const list = target.board ?? [];
                      [list[index - 1], list[index]] = [list[index], list[index - 1]];
                    })
                  }
                  title={t("بالا", "Up")}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  className="cf-icon"
                  disabled={index === elements.length - 1}
                  onClick={() =>
                    set((target) => {
                      const list = target.board ?? [];
                      [list[index + 1], list[index]] = [list[index], list[index + 1]];
                    })
                  }
                  title={t("پایین", "Down")}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  className="cf-icon"
                  onClick={() =>
                    set((target) => {
                      target.board = (target.board ?? []).filter((item) => item.id !== element.id);
                      // Ops on a removed element go with it.
                      for (const cue of target.cues ?? []) {
                        if (!cue.board) continue;
                        cue.board = cue.board.filter((op) => op.el !== element.id);
                        if (!cue.board.length) delete cue.board;
                      }
                    })
                  }
                  title={t("حذف", "Remove")}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            </div>
            <ObjectFields
              value={element as unknown as Parameters<typeof ObjectFields>[0]["value"]}
              type="element"
              hide={["id"]}
              onChange={(next) =>
                set((target) => {
                  const list = target.board ?? [];
                  const at = list.findIndex((item) => item.id === element.id);
                  if (at >= 0) list[at] = next as unknown as ClassElement;
                })
              }
            />
          </div>
        ))}
      </section>

      <section className="ce-section">
        <div className="row between wrap gap-sm">
          <h4>
            {t("نشانه‌ها (ترتیب اجرا)", "Cues (in order)")} <span className="ce-count">{cues.length}</span>
          </h4>
          <span className="row gap-sm wrap">
            {CUE_KINDS.map((kind) => (
              <button type="button" key={kind} className="chip" onClick={() => addCue(kind)}>
                <Plus size={12} /> {lang === "fa" ? CUE_LABEL[kind].fa : CUE_LABEL[kind].en}
              </button>
            ))}
          </span>
        </div>
        <div className="ce-cues-layout">
          <div className="ce-cues">
            {cues.map((cue, index) => (
              <CueEditor
                key={index}
                cue={cue}
                index={index}
                count={cues.length}
                elements={elements}
                selected={index === cueIndex}
                onSelect={() => setCueIndex(index)}
                onChange={(next) =>
                  set((target) => {
                    target.cues[index] = next;
                  })
                }
                onMove={(delta) =>
                  set((target) => {
                    const other = index + delta;
                    if (other < 0 || other >= target.cues.length) return;
                    [target.cues[index], target.cues[other]] = [target.cues[other], target.cues[index]];
                  })
                }
                onRemove={() =>
                  set((target) => {
                    target.cues = target.cues.filter((_, at) => at !== index);
                  })
                }
              />
            ))}
          </div>
          <div className="ce-board-preview">
            <span className="tiny">
              {t("تخته بعد از نشانهٔ", "Board after cue")} {Math.min(cueIndex, cues.length - 1)}
            </span>
            <div className="ce-board-frame">
              <ClassBoard step={step} state={{ ...board, kept: keptPreview }} lyrics={ctx.lyrics} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

function CheckEditor({ step, set }: { step: ClassCheckStep; set: (mutator: (target: ClassCheckStep) => void) => void }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const check = step.check;
  const teachSteps = ctx.cls.chapters.flatMap((chapter) => chapter.steps ?? []).filter((item): item is ClassTeachStep => !isCheckStep(item));
  const setCheck = (mutator: (target: ClassCheck & Record<string, unknown>) => void): void =>
    set((target) => mutator(target.check as ClassCheck & Record<string, unknown>));
  const options = check.type === "choice" || check.type === "listen" ? check.options : [];
  return (
    <>
      <section className="ce-section">
        <div className="form-grid">
          <label className="field">
            <span className="field-label">{t("نوع سؤال", "Check type")}</span>
            <select
              className="input select"
              value={check.type}
              onChange={(event) => {
                const type = event.target.value as ClassCheckType;
                ctx.mutate((draft) => {
                  const position = findStep(draft, step.id);
                  if (!position || !isCheckStep(position.step)) return;
                  const listen = type === "listen" ? ctx.newSegment(draft, "model") : "";
                  const next = checkTemplate(type, position.step.check.prompt, listen);
                  next.questionFa = position.step.check.questionFa;
                  next.explainFa = position.step.check.explainFa;
                  position.step.check = next;
                });
              }}
            >
              {CHECK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {lang === "fa" ? CHECK_TYPE_LABELS[type].fa : CHECK_TYPE_LABELS[type].en}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">{t("متن سؤال روی کارت", "Question on the card")}</span>
            <input
              className="input"
              dir="rtl"
              value={check.questionFa}
              onChange={(event) => setCheck((target) => void (target.questionFa = event.target.value))}
            />
          </label>
        </div>
        <div className="field field-wide">
          <span className="field-label">{t("سؤال با صدای معلم", "Spoken prompt (teacher)")}</span>
          <SegmentPicker value={check.prompt} track="teacher" onChange={(id) => setCheck((target) => void (target.prompt = id ?? ""))} />
        </div>
        {check.type === "listen" ? (
          <div className="field field-wide">
            <span className="field-label">{t("چیزی که کاربر می‌شنود (صدای نمونه)", "What the learner hears (model)")}</span>
            <SegmentPicker value={check.listen} track="model" onChange={(id) => setCheck((target) => void (target.listen = id ?? ""))} />
          </div>
        ) : null}
        {check.type === "choice" || check.type === "listen" ? (
          <div className="field field-wide">
            <span className="field-label">{t("گزینه‌ها (۲ تا ۴) · دایره = جواب درست", "Options (2–4) · circle = correct")}</span>
            {options.map((option, index) => (
              <div key={option.id} className="cf-list-row">
                <input
                  type="radio"
                  name={`correct-${step.id}`}
                  checked={check.correctId === option.id}
                  onChange={() => setCheck((target) => void (target.correctId = option.id))}
                />
                <code className="tiny">{option.id}</code>
                <input
                  className="input"
                  dir="auto"
                  value={option.text}
                  onChange={(event) =>
                    setCheck((target) => {
                      (target.options as { id: string; text: string }[])[index].text = event.target.value;
                    })
                  }
                />
                <button
                  type="button"
                  className="cf-icon"
                  disabled={options.length <= 2}
                  onClick={() =>
                    setCheck((target) => {
                      const list = (target.options as { id: string; text: string }[]).filter((_, at) => at !== index);
                      target.options = list;
                      if (target.correctId === option.id) target.correctId = list[0]?.id ?? "";
                    })
                  }
                  title={t("حذف", "Remove")}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            {options.length < 4 ? (
              <button
                type="button"
                className="cf-add"
                onClick={() =>
                  setCheck((target) => {
                    const list = target.options as { id: string; text: string }[];
                    const free = ["o-1", "o-2", "o-3", "o-4"].find((id) => !list.some((option) => option.id === id)) ?? "o-4";
                    list.push({ id: free, text: "" });
                  })
                }
              >
                <Plus size={13} /> {t("گزینه", "Option")}
              </button>
            ) : null}
          </div>
        ) : null}
        {check.type === "truefalse" ? (
          <div className="form-grid">
            <label className="field">
              <span className="field-label">{t("جمله", "Statement")}</span>
              <input
                className="input"
                dir="auto"
                value={check.statement}
                onChange={(event) => setCheck((target) => void (target.statement = event.target.value))}
              />
            </label>
            <div className="field">
              <span className="field-label">{t("جواب", "Answer")}</span>
              <Toggle
                checked={check.answer}
                onChange={(value) => setCheck((target) => void (target.answer = value))}
                label={check.answer ? t("درست است", "True") : t("غلط است", "False")}
              />
            </div>
          </div>
        ) : null}
        {check.type === "blank" || check.type === "match" || check.type === "order" ? (
          <ObjectFields
            value={check as unknown as Parameters<typeof ObjectFields>[0]["value"]}
            type={check.type}
            hide={["questionFa", "prompt", "explainFa"]}
            onChange={(next) => set((target) => void (target.check = next as unknown as ClassCheck))}
          />
        ) : null}
        {check.type === "blank" && !check.options ? (
          <button type="button" className="chip" onClick={() => setCheck((target) => void (target.options = [""]))}>
            <Plus size={12} /> {t("گزینه‌ها (به‌جای تایپ)", "Options (instead of typing)")}
          </button>
        ) : null}
        <label className="field field-wide">
          <span className="field-label">{t("توضیح بعد از جواب", "Explanation after the answer")}</span>
          <textarea
            className="input textarea"
            dir="rtl"
            rows={2}
            value={check.explainFa}
            onChange={(event) => setCheck((target) => void (target.explainFa = event.target.value))}
          />
        </label>
      </section>

      <section className="ce-section">
        <h4>{t("بازپخش بعد از جواب غلط (۱ تا ۳)", "Replay after a wrong answer (1–3)")}</h4>
        <p className="muted tiny">
          {t(
            "بعد از «بیشتر دقت کن» همین بخش‌ها دوباره پخش می‌شوند و سؤال دیگر تکرار نمی‌شود.",
            "After “look more closely” these parts play again; the question is never asked again.",
          )}
        </p>
        {step.replay.map((replay, index) => {
          const target = teachSteps.find((item) => item.id === replay.step);
          const max = Math.max(0, (target?.cues?.length ?? 1) - 1);
          return (
            <div key={index} className="cf-list-row ce-replay">
              <select
                className="input select"
                value={replay.step}
                onChange={(event) =>
                  set((entry) => {
                    entry.replay[index] = { step: event.target.value };
                  })
                }
              >
                {teachSteps.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id} · {kindLabel(item, lang)} · {shortText(stepPreviewText(ctx.cls, item), 36)}
                  </option>
                ))}
              </select>
              <span className="tiny">{t("از نشانه", "from cue")}</span>
              <input
                className="input cf-num"
                type="number"
                min={0}
                max={max}
                value={replay.fromCue ?? ""}
                placeholder="0"
                onChange={(event) =>
                  set((entry) => {
                    const value = event.target.value === "" ? undefined : Number(event.target.value);
                    const next = { ...entry.replay[index] };
                    if (value === undefined) delete next.fromCue;
                    else next.fromCue = value;
                    entry.replay[index] = next;
                  })
                }
              />
              <span className="tiny">{t("تا", "to")}</span>
              <input
                className="input cf-num"
                type="number"
                min={0}
                max={max}
                value={replay.toCue ?? ""}
                placeholder={String(max)}
                onChange={(event) =>
                  set((entry) => {
                    const value = event.target.value === "" ? undefined : Number(event.target.value);
                    const next = { ...entry.replay[index] };
                    if (value === undefined) delete next.toCue;
                    else next.toCue = value;
                    entry.replay[index] = next;
                  })
                }
              />
              <button
                type="button"
                className="cf-icon"
                onClick={() => set((entry) => void (entry.replay = entry.replay.filter((_, at) => at !== index)))}
                title={t("حذف", "Remove")}
              >
                <Trash2 size={13} />
              </button>
            </div>
          );
        })}
        {step.replay.length < 3 && teachSteps.length ? (
          <button type="button" className="cf-add" onClick={() => set((entry) => void entry.replay.push({ step: teachSteps[0].id }))}>
            <Plus size={13} /> {t("بازپخش", "Replay")}
          </button>
        ) : null}
      </section>

      <section className="ce-section">
        <h4>{t("جملهٔ ویژهٔ معلم بعد از جواب (اختیاری)", "Special teacher line after the answer (optional)")}</h4>
        <div className="form-grid">
          {(["correct", "wrong"] as const).map((key) => (
            <div key={key} className="field">
              <span className="field-label">
                {key === "correct" ? t("بعد از جواب درست", "After a correct answer") : t("بعد از جواب غلط", "After a wrong answer")}
              </span>
              <SegmentPicker
                value={step.feedback?.[key]}
                track="teacher"
                allowNone
                onChange={(id) =>
                  set((entry) => {
                    const next = { ...(entry.feedback ?? {}) };
                    if (id) next[key] = id;
                    else delete next[key];
                    if (Object.keys(next).length) entry.feedback = next;
                    else delete entry.feedback;
                  })
                }
              />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function StepEditor({
  stepId,
  issues,
  onDeleted,
  onSelectStep,
  onPlayFrom,
}: {
  stepId: string;
  issues: readonly Issue[];
  onDeleted: () => void;
  onSelectStep: (id: string) => void;
  onPlayFrom: (id: string) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const [raw, setRaw] = useState(false);
  const position = findStep(ctx.cls, stepId);
  if (!position) return <p className="muted">{t("این قدم دیگر وجود ندارد.", "This step no longer exists.")}</p>;
  const step = position.step;
  const set = <S extends ClassStep>(mutator: (target: S) => void): void =>
    ctx.mutate((draft) => {
      const found = findStep(draft, stepId);
      if (found) mutator(found.step as S);
    });
  const move = (delta: number): void =>
    ctx.mutate((draft) => {
      const found = findStep(draft, stepId);
      if (!found) return;
      const steps = found.chapter.steps;
      const other = found.index + delta;
      if (other >= 0 && other < steps.length) {
        [steps[found.index], steps[other]] = [steps[other], steps[found.index]];
        return;
      }
      // Past the chapter edge: into the neighbouring chapter.
      const neighbour = draft.chapters[found.chapterIndex + (delta < 0 ? -1 : 1)];
      if (!neighbour) return;
      steps.splice(found.index, 1);
      if (delta < 0) neighbour.steps.push(found.step);
      else neighbour.steps.unshift(found.step);
    });
  return (
    <div className="stack">
      <div className="row between wrap gap-sm">
        <div className="row gap-sm wrap">
          <code className="ce-big-id">{step.id}</code>
          {isCheckStep(step) ? (
            <Badge tone="info">{kindLabel(step, lang)}</Badge>
          ) : (
            <select
              className="input select"
              value={step.kind}
              onChange={(event) => set<ClassTeachStep>((target) => void (target.kind = event.target.value as ClassTeachKind))}
            >
              {TEACH_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {lang === "fa" ? TEACH_KIND_LABELS[kind].fa : TEACH_KIND_LABELS[kind].en}
                </option>
              ))}
            </select>
          )}
          <span className="tiny">
            {t("فصل", "Chapter")} {position.chapterIndex + 1} · {t("قدم", "step")} {position.index + 1}/{position.chapter.steps.length}
          </span>
        </div>
        <div className="row gap-sm wrap">
          <Button size="sm" variant="primary" icon={Play} onClick={() => onPlayFrom(step.id)}>
            {t("پخش از اینجا", "Play from here")}
          </Button>
          <Button size="sm" variant="ghost" icon={ArrowUp} onClick={() => move(-1)} title={t("قدم بالاتر", "Move up")} />
          <Button size="sm" variant="ghost" icon={ArrowDown} onClick={() => move(1)} title={t("قدم پایین‌تر", "Move down")} />
          <Button
            size="sm"
            variant="ghost"
            icon={Copy}
            onClick={() => {
              let id = "";
              ctx.mutate((draft) => {
                const found = findStep(draft, stepId);
                if (!found) return;
                id = nextStepId(draft);
                found.chapter.steps.splice(found.index + 1, 0, { ...structuredClone(found.step), id });
              });
              if (id) onSelectStep(id);
            }}
            title={t("کپی قدم (تکه‌های صدا مشترک می‌مانند)", "Duplicate (audio segments stay shared)")}
          />
          <Button
            size="sm"
            variant={raw ? "primary" : "ghost"}
            icon={Braces}
            onClick={() => setRaw(!raw)}
            title={t("ویرایش JSON همین قدم", "Edit this step as JSON")}
          >
            JSON
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => {
              ctx.mutate((draft) => {
                const found = findStep(draft, stepId);
                if (found) found.chapter.steps.splice(found.index, 1);
              });
              onDeleted();
            }}
            title={t("حذف قدم", "Delete step")}
          />
        </div>
      </div>
      <NodeIssues issues={issues} needle={`class.steps.${step.id}`} />
      {raw ? (
        <RawJson
          value={step}
          onApply={(next) =>
            ctx.mutate((draft) => {
              const found = findStep(draft, stepId);
              if (found) found.chapter.steps[found.index] = next as ClassStep;
            })
          }
        />
      ) : (
        <>
          <div className="row gap-sm wrap">
            <Toggle
              checked={!!step.optional}
              onChange={(value) =>
                set((target) => {
                  if (value) target.optional = true;
                  else delete target.optional;
                })
              }
              label={t("اختیاری (در حالت سریع رد می‌شود)", "Optional (skipped in quick mode)")}
            />
            {!isCheckStep(step) ? (
              <Toggle
                checked={!!step.keepBoard}
                onChange={(value) =>
                  set<ClassTeachStep>((target) => {
                    if (value) target.keepBoard = true;
                    else delete target.keepBoard;
                  })
                }
                label={t("تخته پاک نشود (ادامهٔ قدم قبل)", "Keep the board (continues the previous step)")}
              />
            ) : null}
          </div>
          <AboutEditor step={step} set={set} />
          {isCheckStep(step) ? <CheckEditor step={step} set={set} /> : <TeachEditor key={step.id} step={step} set={set} />}
        </>
      )}
    </div>
  );
}
