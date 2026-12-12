import React from "react";
import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2, UserRound } from "lucide-react";
import {
  VOICE_CHECK_LABELS,
  VOICE_CHECK_TYPES,
  VOICE_FOCUS,
  VOICE_FOCUS_LABELS,
  VOICE_TARGET,
  boxPath,
  estimateBoxMs,
  formatDuration,
  newVoiceBox,
  newVoiceCheck,
  nextVoiceBoxId,
  renumberCheck,
  scriptCharsFor,
  type SongVoices,
  type VoiceBox,
  type VoiceCheck,
  type VoiceCheckType,
  type VoiceFocus,
  type VoiceLinks,
  type VoiceOption,
} from "@shared/songVoices";
import type { DraftContent, Issue } from "@shared/types";
import { useLang } from "../../i18n";
import { PlaySegment } from "../SegmentAudio";
import { Badge, Button, Field, TextArea, TextInput } from "../ui";

/**
 * Voices editor (voices guide §5): the teacher, then every box with its
 * point, lines, examples, links, the teacher's script and 1–3 questions.
 * Every field writes straight into `content.voices` (the single song JSON).
 */

export type VoicesSelection = { kind: "teacher" } | { kind: "box"; id: string };
export type VoicesMutate = (mutator: (voices: SongVoices) => void) => void;

function issuesAt(issues: readonly Issue[], path: string): Issue[] {
  return issues.filter((item) => item.path === path || item.path.startsWith(`${path}.`));
}

function IssueList({ issues }: { issues: readonly Issue[] }): React.ReactElement | null {
  if (!issues.length) return null;
  return (
    <ul className="ve-issues">
      {issues.map((item, index) => (
        <li key={`${item.path}-${index}`} className={item.severity === "error" ? "is-error" : "is-warn"}>
          <CircleAlert size={13} aria-hidden="true" /> <span dir="ltr">{item.message}</span>
        </li>
      ))}
    </ul>
  );
}

function shortLine(text: string, max = 48): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/* ------------------------------------------------------------------ */
/* Outline                                                              */
/* ------------------------------------------------------------------ */

export function VoicesOutline({
  voices,
  issues,
  durations,
  selection,
  onSelect,
  mutate,
  content,
}: {
  voices: SongVoices;
  issues: readonly Issue[];
  durations: Readonly<Record<string, number>>;
  selection: VoicesSelection;
  onSelect: (next: VoicesSelection) => void;
  mutate: VoicesMutate;
  content: DraftContent;
}): React.ReactElement {
  const { t, lang } = useLang();
  const nextId = nextVoiceBoxId(voices);
  const teacherIssues = issuesAt(issues, "voices.teacher");
  return (
    <nav className="ve-outline" aria-label={t("فهرست ویس‌ها", "Voices outline")}>
      <button type="button" className={`ve-item${selection.kind === "teacher" ? " is-on" : ""}`} onClick={() => onSelect({ kind: "teacher" })}>
        <UserRound size={15} aria-hidden="true" />
        <span className="ve-item-text">
          <strong>{t("مدرس", "Teacher")}</strong>
          <small>{voices.teacher?.nameFa?.trim() || t("نام تعیین نشده", "no name yet")}</small>
        </span>
        {teacherIssues.length ? <Badge tone="warn">{teacherIssues.length}</Badge> : null}
      </button>
      {voices.boxes.map((box, index) => {
        const own = issuesAt(issues, boxPath(box.id));
        const errors = own.filter((item) => item.severity === "error").length;
        const ms = durations[box.id] ?? estimateBoxMs(box);
        return (
          <button
            type="button"
            key={box.id}
            className={`ve-item${selection.kind === "box" && selection.id === box.id ? " is-on" : ""}`}
            onClick={() => onSelect({ kind: "box", id: box.id })}
          >
            <span className="ve-num">{index + 1}</span>
            <span className="ve-item-text">
              <strong dir="rtl">{box.titleFa || t("باکس بی‌عنوان", "Untitled box")}</strong>
              <small>
                <span className="mono-inline">{box.id}</span> · {lang === "fa" ? VOICE_FOCUS_LABELS[box.focus]?.fa : VOICE_FOCUS_LABELS[box.focus]?.en} ·{" "}
                {durations[box.id] ? formatDuration(ms) : `~${formatDuration(ms)}`} · {box.checks.length} {t("سؤال", "q")}
                {index === 0 ? ` · ${t("رایگان", "free")}` : ""}
              </small>
            </span>
            {errors ? <Badge tone="bad">{errors}</Badge> : own.length ? <Badge tone="warn">{own.length}</Badge> : null}
          </button>
        );
      })}
      <Button
        size="sm"
        icon={Plus}
        disabled={!nextId}
        title={nextId ? undefined : t("حداکثر ۶ باکس", "At most 6 boxes")}
        onClick={() => {
          if (!nextId) return;
          mutate((draft) => {
            draft.boxes.push(newVoiceBox(nextId, content.lyrics[0]?.id));
          });
          onSelect({ kind: "box", id: nextId });
        }}
      >
        {t("باکس تازه", "New box")}
      </Button>
      <p className="tiny muted">
        {t(
          `هدف: ${VOICE_TARGET.boxesMin} تا ${VOICE_TARGET.boxesMax} باکس، هرکدام ۱٫۵ تا ۳ دقیقه، روی هم ۸ تا ۱۲ دقیقه. باکس اول رایگان است.`,
          `Target: ${VOICE_TARGET.boxesMin}–${VOICE_TARGET.boxesMax} boxes of 1.5–3 min, 8–12 min in total. The first box is free.`,
        )}
      </p>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Teacher                                                              */
/* ------------------------------------------------------------------ */

export function TeacherEditor({
  voices,
  issues,
  mutate,
  onRemoveAll,
}: {
  voices: SongVoices;
  issues: readonly Issue[];
  mutate: VoicesMutate;
  onRemoveAll: () => void;
}): React.ReactElement {
  const { t } = useLang();
  const teacher = voices.teacher ?? {};
  return (
    <div className="stack">
      <h3 className="ve-title">{t("مدرس این آهنگ", "Teacher of this song")}</h3>
      <p className="tiny muted">
        {t(
          "نام و عکس مدرس بالای تب «ویس‌ها» در اپ دیده می‌شود. جنسیت، صدای پیش‌فرض Gemini را تعیین می‌کند (در پنجرهٔ ساخت صدا عوض‌شدنی است).",
          "The teacher's name and photo head the Voices tab in the app. The gender sets the default Gemini voice (changeable in the generate dialog).",
        )}
      </p>
      <Field label={t("نام مدرس (فارسی)", "Teacher name (Persian)")}>
        <TextInput
          value={teacher.nameFa ?? ""}
          dir="rtl"
          onChange={(value) =>
            mutate((draft) => {
              draft.teacher = { ...(draft.teacher ?? {}), nameFa: value };
            })
          }
        />
      </Field>
      <div className="field">
        <span className="field-label">{t("جنسیت صدا", "Voice gender")}</span>
        <div className="row gap-sm" role="radiogroup" aria-label={t("جنسیت صدا", "Voice gender")}>
          {(["woman", "man"] as const).map((gender) => (
            <Button
              key={gender}
              size="sm"
              variant={teacher.gender === gender ? "primary" : "default"}
              onClick={() =>
                mutate((draft) => {
                  draft.teacher = { ...(draft.teacher ?? {}), gender };
                })
              }
            >
              {gender === "woman" ? t("زن", "Woman") : t("مرد", "Man")}
            </Button>
          ))}
        </div>
      </div>
      <IssueList issues={issuesAt(issues, "voices.teacher")} />
      <IssueList issues={issues.filter((item) => item.path === "voices" || item.path === "voices.boxes")} />
      <div className="ve-danger">
        <Button variant="danger" size="sm" icon={Trash2} onClick={onRemoveAll}>
          {t("حذف کل بخش ویس‌ها از JSON", "Remove the whole voices section from the JSON")}
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Box                                                                  */
/* ------------------------------------------------------------------ */

type LinkKey = keyof VoiceLinks;
const LINK_LIMIT: Record<LinkKey, number> = { lexemeIds: 8, grammarIds: 4, idiomIds: 4, sentenceIds: 4 };

export function BoxEditor({
  boxId,
  voices,
  content,
  issues,
  durationMs,
  mutate,
  onSelect,
}: {
  boxId: string;
  voices: SongVoices;
  content: DraftContent;
  issues: readonly Issue[];
  /** Real length of the box audio, when there is one. */
  durationMs?: number;
  mutate: VoicesMutate;
  onSelect: (next: VoicesSelection) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const index = voices.boxes.findIndex((box) => box.id === boxId);
  const box = voices.boxes[index];
  if (!box) return <p className="muted">{t("این باکس دیگر نیست.", "This box no longer exists.")}</p>;
  const path = boxPath(box.id);
  const own = issuesAt(issues, path);
  const edit = (mutator: (draft: VoiceBox) => void): void =>
    mutate((draft) => {
      const target = draft.boxes.find((item) => item.id === boxId);
      if (target) mutator(target);
    });
  const move = (delta: number): void =>
    mutate((draft) => {
      const from = draft.boxes.findIndex((item) => item.id === boxId);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= draft.boxes.length) return;
      const [item] = draft.boxes.splice(from, 1);
      draft.boxes.splice(to, 0, item);
    });
  const lines = box.lineIds ?? [];
  const scriptChars = [...(box.scriptFa ?? "").trim()].length;
  const estimate = estimateBoxMs(box);
  const linkSources: { key: LinkKey; label: string; items: { id: string; label: string }[] }[] = [
    {
      key: "lexemeIds",
      label: t("واژه‌ها", "Words"),
      items: (content.vocabulary ?? []).map((word) => ({ id: word.lexemeId, label: `${word.lemma} · ${word.translationFa}` })),
    },
    { key: "grammarIds", label: t("گرامر", "Grammar"), items: (content.grammar ?? []).map((item) => ({ id: item.id, label: item.titleFa })) },
    { key: "idiomIds", label: t("اصطلاح‌ها", "Idioms"), items: (content.idioms ?? []).map((item) => ({ id: item.id, label: item.text })) },
    { key: "sentenceIds", label: t("جمله‌ها", "Sentences"), items: (content.sentences ?? []).map((item) => ({ id: item.id, label: item.text })) },
  ];
  const toggleLink = (key: LinkKey, id: string): void =>
    edit((draft) => {
      const links: VoiceLinks = { ...(draft.links ?? {}) };
      const current = links[key] ?? [];
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, LINK_LIMIT[key]);
      if (next.length) links[key] = next;
      else delete links[key];
      if (Object.keys(links).length) draft.links = links;
      else delete draft.links;
    });

  return (
    <div className="stack ve-box">
      <div className="row between wrap gap-sm">
        <h3 className="ve-title">
          {t("باکس", "Box")} {index + 1} <span className="mono-inline">{box.id}</span>
          {index === 0 ? <Badge tone="ok">{t("رایگان", "free")}</Badge> : <Badge tone="muted">{t("اشتراکی", "subscribers")}</Badge>}
        </h3>
        <div className="row gap-sm">
          <Button size="sm" variant="ghost" icon={ArrowUp} disabled={index === 0} onClick={() => move(-1)} title={t("بالاتر", "Move up")} />
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowDown}
            disabled={index === voices.boxes.length - 1}
            onClick={() => move(1)}
            title={t("پایین‌تر", "Move down")}
          />
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            disabled={voices.boxes.length <= 1}
            title={voices.boxes.length <= 1 ? t("دست‌کم یک باکس لازم است", "At least one box is needed") : undefined}
            onClick={() => {
              if (!window.confirm(t(`باکس ${box.id} حذف شود؟`, `Delete box ${box.id}?`))) return;
              const fallback = voices.boxes[index - 1]?.id ?? voices.boxes[index + 1]?.id;
              mutate((draft) => {
                draft.boxes = draft.boxes.filter((item) => item.id !== boxId);
              });
              onSelect(fallback ? { kind: "box", id: fallback } : { kind: "teacher" });
            }}
          >
            {t("حذف باکس", "Delete box")}
          </Button>
        </div>
      </div>
      <IssueList issues={own.filter((item) => item.path === path)} />

      <Field label={t("عنوان (کوتاه، مثل یک تیتر)", "Title (short, like a headline)")}>
        <TextInput value={box.titleFa} dir="rtl" onChange={(value) => edit((draft) => void (draft.titleFa = value))} />
      </Field>

      <div className="field">
        <span className="field-label">{t("نوع نکته (کدام ارزش افزوده را می‌دهد؟)", "Kind of point (which added value?)")}</span>
        <div className="ve-focus" role="radiogroup">
          {VOICE_FOCUS.map((focus: VoiceFocus) => (
            <button
              type="button"
              key={focus}
              role="radio"
              aria-checked={box.focus === focus}
              className={`ve-focus-item${box.focus === focus ? " is-on" : ""}`}
              onClick={() => edit((draft) => void (draft.focus = focus))}
              title={VOICE_FOCUS_LABELS[focus].hintFa}
            >
              <strong>{lang === "fa" ? VOICE_FOCUS_LABELS[focus].fa : VOICE_FOCUS_LABELS[focus].en}</strong>
              <small dir="rtl">{VOICE_FOCUS_LABELS[focus].hintFa}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">{t("سطرهای آهنگ (۱ تا ۴)", "Song lines (1–4)")}</span>
        <div className="stack-sm">
          {lines.map((lineId, lineIndex) => (
            <div className="row gap-sm" key={`${lineId}-${lineIndex}`}>
              <select
                className="input select"
                value={lineId}
                onChange={(event) =>
                  edit((draft) => {
                    const next = [...(draft.lineIds ?? [])];
                    next[lineIndex] = event.target.value;
                    draft.lineIds = next;
                  })
                }
              >
                {content.lyrics.map((line, position) => (
                  <option key={line.id} value={line.id}>
                    {position + 1}. {shortLine(line.text)}
                  </option>
                ))}
              </select>
              <PlaySegment playKey={`voice-${box.id}-${lineId}`} ids={[lineId]} compact />
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                title={t("حذف سطر", "Remove line")}
                onClick={() =>
                  edit((draft) => {
                    const next = (draft.lineIds ?? []).filter((_, position) => position !== lineIndex);
                    if (next.length) draft.lineIds = next;
                    else delete draft.lineIds;
                  })
                }
              />
            </div>
          ))}
          {lines.length < 4 && content.lyrics.length ? (
            <Button
              size="sm"
              icon={Plus}
              onClick={() =>
                edit((draft) => {
                  const used = new Set(draft.lineIds ?? []);
                  const free = content.lyrics.find((line) => !used.has(line.id)) ?? content.lyrics[0];
                  draft.lineIds = [...(draft.lineIds ?? []), free.id];
                })
              }
            >
              {t("افزودن سطر", "Add a line")}
            </Button>
          ) : null}
        </div>
      </div>

      <Field label={t("نکتهٔ کلیدی (۱ تا ۳ خط، روی کارت دیده می‌شود)", "Key point (1–3 lines, shown on the card)")} hint={`${[...box.noteFa].length}/400`}>
        <TextArea value={box.noteFa} rows={3} dir="rtl" onChange={(value) => edit((draft) => void (draft.noteFa = value))} />
      </Field>

      <div className="field">
        <span className="field-label">{t("مثال‌ها (۱ تا ۳؛ متن به زبان آهنگ + معنی فارسی)", "Examples (1–3; text in the song language + Persian)")}</span>
        <div className="stack-sm">
          {(box.examples ?? []).map((example, exampleIndex) => (
            <div className="ve-example" key={exampleIndex}>
              <TextInput
                value={example.text}
                dir="ltr"
                placeholder={t("مثال", "Example")}
                onChange={(value) =>
                  edit((draft) => {
                    if (draft.examples?.[exampleIndex]) draft.examples[exampleIndex].text = value;
                  })
                }
              />
              <TextInput
                value={example.meaningFa}
                dir="rtl"
                placeholder={t("معنی فارسی", "Persian meaning")}
                onChange={(value) =>
                  edit((draft) => {
                    if (draft.examples?.[exampleIndex]) draft.examples[exampleIndex].meaningFa = value;
                  })
                }
              />
              <Button
                size="sm"
                variant="ghost"
                icon={Trash2}
                title={t("حذف مثال", "Remove example")}
                onClick={() =>
                  edit((draft) => {
                    const next = (draft.examples ?? []).filter((_, position) => position !== exampleIndex);
                    if (next.length) draft.examples = next;
                    else delete draft.examples;
                  })
                }
              />
            </div>
          ))}
          {(box.examples ?? []).length < 3 ? (
            <Button size="sm" icon={Plus} onClick={() => edit((draft) => void (draft.examples = [...(draft.examples ?? []), { text: "", meaningFa: "" }]))}>
              {t("افزودن مثال", "Add an example")}
            </Button>
          ) : null}
        </div>
      </div>

      <details className="ve-links">
        <summary>
          {t("پیوند به بقیهٔ درس (اختیاری)", "Links to the rest of the lesson (optional)")}{" "}
          <span className="muted tiny">
            {Object.values(box.links ?? {}).reduce((sum, list) => sum + (list?.length ?? 0), 0)} {t("پیوند", "links")}
          </span>
        </summary>
        <p className="tiny muted">
          {t(
            "اگر نکته از تب دیگری وام گرفته شده، همان مورد را این‌جا وصل کنید؛ باکس باید دست‌کم به یک سطر یا یک پیوند وصل باشد.",
            "If the point is borrowed from another tab, link that item here; a box needs at least one line or one link.",
          )}
        </p>
        {linkSources.map((source) =>
          source.items.length ? (
            <div key={source.key} className="ve-link-group">
              <span className="field-label">
                {source.label} <span className="muted tiny">(≤{LINK_LIMIT[source.key]})</span>
              </span>
              <div className="ve-chips">
                {source.items.map((item) => {
                  const on = (box.links?.[source.key] ?? []).includes(item.id);
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`ve-chip${on ? " is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => toggleLink(source.key, item.id)}
                    >
                      <span dir="auto">{shortLine(item.label, 36)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null,
        )}
      </details>

      <Field
        label={t("متن معلم (scriptFa؛ فقط در پیش‌نویس)", "Teacher script (scriptFa; draft only)")}
        hint={t(
          `${scriptChars} حرف ≈ ${formatDuration(estimate)}${durationMs ? ` · صدای واقعی ${formatDuration(durationMs)}` : ""} · هدف ${scriptCharsFor(VOICE_TARGET.boxMinMs)} تا ${scriptCharsFor(VOICE_TARGET.boxMaxMs)} حرف. همین متن به Gemini می‌رود، در برگهٔ ضبط می‌آید و مرجع Whisper است.`,
          `${scriptChars} characters ≈ ${formatDuration(estimate)}${durationMs ? ` · real audio ${formatDuration(durationMs)}` : ""} · target ${scriptCharsFor(VOICE_TARGET.boxMinMs)}–${scriptCharsFor(VOICE_TARGET.boxMaxMs)} characters. This text goes to Gemini, onto the recording sheet and is Whisper's reference.`,
        )}
      >
        <TextArea value={box.scriptFa ?? ""} rows={9} dir="rtl" onChange={(value) => edit((draft) => void (draft.scriptFa = value))} />
      </Field>

      <div className="field">
        <span className="field-label">
          {t("سؤال‌های باکس (۱ تا ۳؛ بعد از پایان صدا یا «متوجه شدم» باز می‌شوند)", "Box questions (1–3; open after the voice or «متوجه شدم»)")}
        </span>
        <div className="stack">
          {box.checks.map((check, checkIndex) => (
            <CheckEditor
              key={checkIndex}
              check={check}
              index={checkIndex}
              count={box.checks.length}
              content={content}
              issues={issuesAt(issues, `${path}.checks.${checkIndex}`)}
              onChange={(next) => edit((draft) => void (draft.checks[checkIndex] = next))}
              onRemove={() => edit((draft) => void (draft.checks = draft.checks.filter((_, position) => position !== checkIndex)))}
              onMove={(delta) =>
                edit((draft) => {
                  const to = checkIndex + delta;
                  if (to < 0 || to >= draft.checks.length) return;
                  const [item] = draft.checks.splice(checkIndex, 1);
                  draft.checks.splice(to, 0, item);
                })
              }
            />
          ))}
          {box.checks.length < VOICE_TARGET.checksMax ? (
            <div className="row gap-sm wrap">
              <span className="tiny muted">{t("سؤال تازه:", "New question:")}</span>
              {VOICE_CHECK_TYPES.map((type) => (
                <Button
                  key={type}
                  size="sm"
                  icon={Plus}
                  onClick={() => edit((draft) => void draft.checks.push(newVoiceCheck(type, draft.lineIds?.[0] ?? content.lyrics[0]?.id)))}
                >
                  {lang === "fa" ? VOICE_CHECK_LABELS[type].fa : VOICE_CHECK_LABELS[type].en}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <IssueList issues={own.filter((item) => item.path !== path && !item.path.startsWith(`${path}.checks.`))} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Check                                                                */
/* ------------------------------------------------------------------ */

function OptionsEditor({
  options,
  correctId,
  onChange,
}: {
  options: VoiceOption[];
  correctId: string;
  onChange: (options: VoiceOption[], correctId: string) => void;
}): React.ReactElement {
  const { t } = useLang();
  const apply = (next: VoiceOption[], correct: string): void => {
    const check = renumberCheck({ type: "choice", questionFa: "", explainFa: "", options: next, correctId: correct });
    if (check.type === "choice") onChange(check.options, check.correctId);
  };
  return (
    <div className="stack-sm">
      {options.map((option, index) => (
        <div className="row gap-sm" key={option.id}>
          <input
            type="radio"
            checked={option.id === correctId}
            onChange={() => onChange(options, option.id)}
            aria-label={t("گزینهٔ درست", "Correct option")}
            title={t("گزینهٔ درست", "Correct option")}
          />
          <TextInput
            value={option.text}
            dir="auto"
            onChange={(value) =>
              onChange(
                options.map((item, position) => (position === index ? { ...item, text: value } : item)),
                correctId,
              )
            }
          />
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            disabled={options.length <= 2}
            title={t("حذف گزینه", "Remove option")}
            onClick={() =>
              apply(
                options.filter((_, position) => position !== index),
                correctId === option.id ? options[0].id : correctId,
              )
            }
          />
        </div>
      ))}
      {options.length < 4 ? (
        <Button size="sm" icon={Plus} onClick={() => apply([...options, { id: `o-${options.length + 1}`, text: "" }], correctId)}>
          {t("گزینهٔ تازه", "New option")}
        </Button>
      ) : null}
    </div>
  );
}

function ListEditor({
  values,
  min,
  max,
  dir,
  onChange,
  addLabel,
}: {
  values: string[];
  min: number;
  max: number;
  dir: "ltr" | "rtl" | "auto";
  onChange: (values: string[]) => void;
  addLabel: string;
}): React.ReactElement {
  const { t } = useLang();
  return (
    <div className="stack-sm">
      {values.map((value, index) => (
        <div className="row gap-sm" key={index}>
          <TextInput value={value} dir={dir} onChange={(next) => onChange(values.map((item, position) => (position === index ? next : item)))} />
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            disabled={values.length <= min}
            title={t("حذف", "Remove")}
            onClick={() => onChange(values.filter((_, position) => position !== index))}
          />
        </div>
      ))}
      {values.length < max ? (
        <Button size="sm" icon={Plus} onClick={() => onChange([...values, ""])}>
          {addLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function CheckEditor({
  check,
  index,
  count,
  content,
  issues,
  onChange,
  onRemove,
  onMove,
}: {
  check: VoiceCheck;
  index: number;
  count: number;
  content: DraftContent;
  issues: readonly Issue[];
  onChange: (next: VoiceCheck) => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const set = (patch: Partial<VoiceCheck>): void => onChange({ ...check, ...patch } as VoiceCheck);
  const changeType = (type: VoiceCheckType): void => {
    if (type === check.type) return;
    const fresh = newVoiceCheck(type, check.type === "listen" ? check.lineId : content.lyrics[0]?.id);
    onChange({ ...fresh, questionFa: check.questionFa, explainFa: check.explainFa } as VoiceCheck);
  };
  return (
    <div className="ve-check">
      <div className="row between wrap gap-sm">
        <div className="row gap-sm">
          <b>
            {t("سؤال", "Question")} {index + 1}
          </b>
          <select className="input select ve-type" value={check.type} onChange={(event) => changeType(event.target.value as VoiceCheckType)}>
            {VOICE_CHECK_TYPES.map((type) => (
              <option key={type} value={type}>
                {lang === "fa" ? VOICE_CHECK_LABELS[type].fa : VOICE_CHECK_LABELS[type].en}
              </option>
            ))}
          </select>
        </div>
        <div className="row gap-sm">
          <Button size="sm" variant="ghost" icon={ArrowUp} disabled={index === 0} onClick={() => onMove(-1)} title={t("بالاتر", "Move up")} />
          <Button size="sm" variant="ghost" icon={ArrowDown} disabled={index === count - 1} onClick={() => onMove(1)} title={t("پایین‌تر", "Move down")} />
          <Button size="sm" variant="ghost" icon={Trash2} disabled={count <= 1} onClick={onRemove} title={t("حذف سؤال", "Remove question")} />
        </div>
      </div>
      <Field label={t("صورت سؤال (فارسی)", "Question (Persian)")}>
        <TextInput value={check.questionFa} dir="rtl" onChange={(value) => set({ questionFa: value })} />
      </Field>

      {check.type === "listen" ? (
        <div className="field">
          <span className="field-label">{t("سطری که شنیده می‌شود", "Line that is played")}</span>
          <div className="row gap-sm">
            <select className="input select" value={check.lineId} onChange={(event) => set({ lineId: event.target.value })}>
              {!check.lineId ? <option value="">{t("انتخاب سطر…", "Pick a line…")}</option> : null}
              {content.lyrics.map((line, position) => (
                <option key={line.id} value={line.id}>
                  {position + 1}. {shortLine(line.text)}
                </option>
              ))}
            </select>
            {check.lineId ? <PlaySegment playKey={`voice-check-${check.lineId}`} ids={[check.lineId]} compact /> : null}
          </div>
        </div>
      ) : null}

      {check.type === "choice" || check.type === "listen" ? (
        <div className="field">
          <span className="field-label">{t("گزینه‌ها (۲ تا ۴؛ دکمهٔ گرد = جواب درست)", "Options (2–4; the round button = correct)")}</span>
          <OptionsEditor options={check.options} correctId={check.correctId} onChange={(options, correctId) => set({ options, correctId })} />
        </div>
      ) : check.type === "truefalse" ? (
        <>
          <Field label={t("جمله‌ای که درست یا غلط است", "Statement that is true or false")}>
            <TextInput value={check.statement} dir="auto" onChange={(value) => set({ statement: value })} />
          </Field>
          <div className="row gap-sm">
            <span className="field-label">{t("جواب:", "Answer:")}</span>
            <Button size="sm" variant={check.answer ? "primary" : "default"} onClick={() => set({ answer: true })}>
              {t("درست", "True")}
            </Button>
            <Button size="sm" variant={!check.answer ? "primary" : "default"} onClick={() => set({ answer: false })}>
              {t("غلط", "False")}
            </Button>
          </div>
        </>
      ) : check.type === "blank" ? (
        <>
          <Field label={t("جمله با یک ___", "Sentence with one ___")}>
            <TextInput value={check.text} dir="auto" onChange={(value) => set({ text: value })} />
          </Field>
          <div className="field">
            <span className="field-label">{t("جواب‌های پذیرفته (اولی جواب اصلی)", "Accepted answers (the first is the main one)")}</span>
            <ListEditor
              values={check.answers}
              min={1}
              max={5}
              dir="auto"
              addLabel={t("جواب دیگر", "Another answer")}
              onChange={(answers) => set({ answers })}
            />
          </div>
          <div className="field">
            <span className="field-label">{t("گزینه‌ها (اختیاری؛ بدون گزینه = تایپی)", "Options (optional; none = typed)")}</span>
            {check.options ? (
              <>
                <ListEditor
                  values={check.options}
                  min={2}
                  max={4}
                  dir="auto"
                  addLabel={t("گزینهٔ تازه", "New option")}
                  onChange={(options) => set({ options })}
                />
                <Button size="sm" variant="ghost" onClick={() => onChange({ ...check, options: undefined })}>
                  {t("تایپی شود (بدون گزینه)", "Make it typed (no options)")}
                </Button>
              </>
            ) : (
              <Button size="sm" icon={Plus} onClick={() => set({ options: [check.answers[0] ?? "", ""] })}>
                {t("گزینه‌دار شود", "Give it options")}
              </Button>
            )}
          </div>
        </>
      ) : check.type === "match" ? (
        <div className="field">
          <span className="field-label">{t("جفت‌ها (۳ تا ۵؛ اپ ستون راست را به‌هم می‌ریزد)", "Pairs (3–5; the app shuffles the right column)")}</span>
          <div className="stack-sm">
            {check.pairs.map((pair, pairIndex) => (
              <div className="ve-example" key={pair.id}>
                <TextInput
                  value={pair.left}
                  dir="auto"
                  onChange={(value) => set({ pairs: check.pairs.map((item, position) => (position === pairIndex ? { ...item, left: value } : item)) })}
                />
                <TextInput
                  value={pair.right}
                  dir="auto"
                  onChange={(value) => set({ pairs: check.pairs.map((item, position) => (position === pairIndex ? { ...item, right: value } : item)) })}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Trash2}
                  disabled={check.pairs.length <= 3}
                  title={t("حذف جفت", "Remove pair")}
                  onClick={() => onChange(renumberCheck({ ...check, pairs: check.pairs.filter((_, position) => position !== pairIndex) }))}
                />
              </div>
            ))}
            {check.pairs.length < 5 ? (
              <Button size="sm" icon={Plus} onClick={() => set({ pairs: [...check.pairs, { id: `p-${check.pairs.length + 1}`, left: "", right: "" }] })}>
                {t("جفت تازه", "New pair")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="field">
          <span className="field-label">{t("تکه‌ها به ترتیب درست (۳ تا ۸؛ اپ به‌هم می‌ریزد)", "Chunks in the correct order (3–8; the app shuffles)")}</span>
          <div className="stack-sm">
            {check.chunks.map((chunk, chunkIndex) => (
              <div className="row gap-sm" key={chunk.id}>
                <span className="ve-num">{chunkIndex + 1}</span>
                <TextInput
                  value={chunk.text}
                  dir="auto"
                  onChange={(value) => set({ chunks: check.chunks.map((item, position) => (position === chunkIndex ? { ...item, text: value } : item)) })}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={ArrowUp}
                  disabled={chunkIndex === 0}
                  title={t("بالاتر", "Move up")}
                  onClick={() => {
                    const next = [...check.chunks];
                    [next[chunkIndex - 1], next[chunkIndex]] = [next[chunkIndex], next[chunkIndex - 1]];
                    onChange(renumberCheck({ ...check, chunks: next }));
                  }}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Trash2}
                  disabled={check.chunks.length <= 3}
                  title={t("حذف تکه", "Remove chunk")}
                  onClick={() => onChange(renumberCheck({ ...check, chunks: check.chunks.filter((_, position) => position !== chunkIndex) }))}
                />
              </div>
            ))}
            {check.chunks.length < 8 ? (
              <Button size="sm" icon={Plus} onClick={() => set({ chunks: [...check.chunks, { id: `c-${check.chunks.length + 1}`, text: "" }] })}>
                {t("تکهٔ تازه", "New chunk")}
              </Button>
            ) : null}
          </div>
        </div>
      )}

      <Field label={t("توضیح یک‌خطی (بعد از جواب، درست یا غلط)", "One-line explanation (after the answer, right or wrong)")}>
        <TextInput value={check.explainFa} dir="rtl" onChange={(value) => set({ explainFa: value })} />
      </Field>
      <IssueList issues={issues} />
    </div>
  );
}
