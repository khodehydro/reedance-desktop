import React, { createContext, useContext, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Play, Plus, Trash2 } from "lucide-react";
import { CLASS_LOW_CONFIDENCE, type StoredClassTiming } from "@shared/classStore";
import { segmentUses, type ClassSegment, type ClassTrack, type SongClass } from "@shared/songClass";
import type { LyricLine } from "@shared/types";
import { useLang } from "../../i18n";
import { Toggle } from "../ui";

/**
 * Field editors of the class editor. Every part of the class is plain JSON;
 * these editors walk it and pick the right control from the key name
 * (segment references get a segment picker with inline text, line references
 * a lyric picker, enums a select), so nothing needs hand-written forms.
 */

export interface ClassEditContext {
  cls: SongClass;
  lyrics: readonly LyricLine[];
  timings: ReadonlyMap<string, StoredClassTiming>;
  /** Edit the class (one undo step per action). */
  mutate: (mutator: (cls: SongClass) => void) => void;
  /** New empty segment; returns its id (the caller references it in the same mutation). */
  newSegment: (cls: SongClass, track: ClassTrack, init?: Partial<ClassSegment>) => string;
  playSegment: ((segmentId: string) => void) | null;
}

export const ClassEditCtx = createContext<ClassEditContext | null>(null);

export function useClassEdit(): ClassEditContext {
  const value = useContext(ClassEditCtx);
  if (!value) throw new Error("ClassEditCtx missing");
  return value;
}

/* ------------------------------------------------------------------ */
/* Key hints                                                            */
/* ------------------------------------------------------------------ */

type Hint =
  | { kind: "segment"; track?: ClassTrack }
  | { kind: "line" }
  | { kind: "enum"; values: readonly string[]; optional?: boolean }
  | { kind: "text"; dir: "rtl" | "ltr" | "auto"; long?: boolean }
  | { kind: "readonly" };

const SEGMENT_KEYS: Record<string, ClassTrack | undefined> = {
  segment: "model",
  say: undefined,
  pauseFor: "model",
  prompt: "teacher",
  listen: "model",
  correct: "teacher",
  wrong: "teacher",
};

export function keyHint(key: string, parentType?: string): Hint {
  if (key === "id") return { kind: "readonly" };
  if (key in SEGMENT_KEYS && !(parentType === "compare-item" && key === "correct")) return { kind: "segment", track: SEGMENT_KEYS[key] };
  if (key === "lineId" || key === "song" || key === "songTo" || key === "sameAs") return { kind: "line" };
  if (key === "style") return { kind: "enum", values: ["title", "body", "note", "rule", "tip", "warning"] };
  if (key === "lang") return { kind: "enum", values: ["fa", "target"] };
  if (key === "mark") return { kind: "enum", values: ["", "added", "removed", "changed"], optional: true };
  if (key === "speaker") return { kind: "enum", values: ["a", "b"] };
  if (key === "tap") return { kind: "enum", values: ["", "song"], optional: true };
  if (/Fa$/.test(key)) return { kind: "text", dir: "rtl", long: /^(summaryFa|explainFa|noteFa)$/.test(key) };
  if (key === "ipa") return { kind: "text", dir: "ltr" };
  return { kind: "text", dir: "auto" };
}

export const KEY_LABEL: Record<string, { fa: string; en: string }> = {
  text: { fa: "متن", en: "Text" },
  meaningFa: { fa: "معنی فارسی", en: "Persian meaning" },
  noteFa: { fa: "یادداشت", en: "Note" },
  titleFa: { fa: "عنوان", en: "Title" },
  partFa: { fa: "نقش دستوری", en: "Part of speech" },
  ipa: { fa: "تلفظ IPA", en: "IPA" },
  lexemeId: { fa: "شناسهٔ واژه", en: "Lexeme id" },
  segment: { fa: "تکهٔ صدا", en: "Audio segment" },
  lineId: { fa: "سطر آهنگ", en: "Lyric line" },
  tap: { fa: "زدن = پخش آهنگ", en: "Tap plays the song" },
  style: { fa: "سبک", en: "Style" },
  lang: { fa: "زبان", en: "Language" },
  from: { fa: "شکل آهنگ", en: "As sung" },
  to: { fa: "شکل عادی", en: "Normal order" },
  columns: { fa: "ستون‌ها", en: "Columns" },
  rows: { fa: "ردیف‌ها", en: "Rows" },
  items: { fa: "موردها", en: "Items" },
  correct: { fa: "درست", en: "Correct" },
  lines: { fa: "سطرها", en: "Lines" },
  speaker: { fa: "گوینده", en: "Speaker" },
  written: { fa: "نوشتاری", en: "Written" },
  spoken: { fa: "گفتاری", en: "Spoken" },
  mark: { fa: "نشان", en: "Mark" },
  left: { fa: "چپ", en: "Left" },
  right: { fa: "راست", en: "Right" },
  replay: { fa: "بازپخش", en: "Replay" },
};

/* ------------------------------------------------------------------ */
/* Pickers                                                              */
/* ------------------------------------------------------------------ */

export function shortText(text: string, max = 46): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function TimingDot({ timing }: { timing: StoredClassTiming | undefined }): React.ReactElement {
  const { t } = useLang();
  if (!timing) return <span className="cf-dot is-none" title={t("زمان ندارد", "No timing")} />;
  const low = !timing.confirmed && timing.source !== "manual" && (timing.confidence ?? 1) < CLASS_LOW_CONFIDENCE;
  const tone = timing.confirmed || timing.source === "manual" ? "is-ok" : low ? "is-low" : "is-auto";
  const label =
    timing.confirmed || timing.source === "manual" ? t("تأییدشده", "confirmed") : low ? t("اطمینان کم", "low confidence") : t("خودکار", "automatic");
  return (
    <span
      className={`cf-dot ${tone}`}
      title={`${label} · ${timing.source}${timing.confidence !== undefined ? ` · ${Math.round(timing.confidence * 100)}%` : ""}`}
    />
  );
}

/** Choose a segment and edit its text in place (the text is shared by every use). */
export function SegmentPicker({
  value,
  onChange,
  track,
  allowNone,
  compact,
}: {
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  track?: ClassTrack;
  allowNone?: boolean;
  compact?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  const segments = ctx.cls.segments.filter((segment) => !track || segment.track === track);
  const current = ctx.cls.segments.find((segment) => segment.id === value);
  const uses = current ? (segmentUses(ctx.cls).get(current.id)?.length ?? 0) : 0;
  return (
    <div className={`cf-seg${compact ? " is-compact" : ""}`}>
      <div className="cf-seg-row">
        <select
          className="input select cf-seg-select"
          value={value ?? ""}
          onChange={(event) => {
            const next = event.target.value;
            if (next === "__new-teacher" || next === "__new-model") {
              const nextTrack: ClassTrack = next === "__new-teacher" ? "teacher" : "model";
              let created = "";
              ctx.mutate((cls) => {
                created = ctx.newSegment(cls, nextTrack);
              });
              onChange(created);
              return;
            }
            onChange(next || undefined);
          }}
        >
          {allowNone || !value ? <option value="">{allowNone ? t("— هیچ —", "— none —") : t("انتخاب تکه…", "Pick a segment…")}</option> : null}
          {segments.map((segment) => (
            <option key={segment.id} value={segment.id}>
              {segment.id}
              {segment.slow ? " 🐢" : ""}
              {segment.speaker ? ` (${segment.speaker})` : ""} · {shortText(segment.text) || t("(خالی)", "(empty)")}
            </option>
          ))}
          {!track || track === "teacher" ? <option value="__new-teacher">{t("+ تکهٔ تازهٔ معلم", "+ new teacher segment")}</option> : null}
          {!track || track === "model" ? <option value="__new-model">{t("+ تکهٔ تازهٔ نمونه", "+ new model segment")}</option> : null}
        </select>
        {current ? <TimingDot timing={ctx.timings.get(current.id)} /> : null}
        {current && ctx.playSegment ? (
          <button type="button" className="cf-icon" onClick={() => ctx.playSegment?.(current.id)} title={t("پخش این تکه", "Play this segment")}>
            <Play size={13} />
          </button>
        ) : null}
      </div>
      {current ? (
        <div className="cf-seg-text">
          <SegmentTextArea segment={current} />
          {uses > 1 ? (
            <span className="tiny">{t(`در ${uses} جا استفاده شده؛ تغییر متن همه را عوض می‌کند`, `Used in ${uses} places; editing changes all of them`)}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SegmentTextArea({ segment }: { segment: ClassSegment }): React.ReactElement {
  const ctx = useClassEdit();
  return (
    <textarea
      className="input textarea cf-seg-textarea"
      value={segment.text}
      rows={Math.min(5, Math.max(1, Math.ceil(segment.text.length / 70)))}
      dir={segment.track === "teacher" ? "rtl" : "ltr"}
      spellCheck={false}
      onChange={(event) => {
        const text = event.target.value;
        ctx.mutate((cls) => {
          const target = cls.segments.find((item) => item.id === segment.id);
          if (target) target.text = text;
        });
      }}
    />
  );
}

export function LinePicker({
  value,
  onChange,
  allowNone,
}: {
  value: string | undefined;
  onChange: (id: string | undefined) => void;
  allowNone?: boolean;
}): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  return (
    <select className="input select" value={value ?? ""} onChange={(event) => onChange(event.target.value || undefined)}>
      {allowNone || !value ? <option value="">{allowNone ? t("— هیچ —", "— none —") : t("انتخاب سطر…", "Pick a line…")}</option> : null}
      {ctx.lyrics.map((line, index) => (
        <option key={line.id} value={line.id}>
          {index + 1}. {line.id} · {shortText(line.text, 50)}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ */
/* Generic JSON value editor                                            */
/* ------------------------------------------------------------------ */

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function blankLike(value: Json): Json {
  if (typeof value === "string") return "";
  if (typeof value === "number") return 0;
  if (typeof value === "boolean") return false;
  if (Array.isArray(value)) return value.every((item) => typeof item === "string") ? value.map(() => "") : [];
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "segment" && key !== "replay" && key !== "mark")
        .map(([key, item]) => [key, key === "speaker" || key === "lang" || key === "style" ? item : blankLike(item)]),
    );
  return null;
}

/** Next id with the same prefix as the items' ids (w-3 → w-4). */
function nextItemId(items: readonly Json[]): string | null {
  let prefix: string | null = null;
  let max = 0;
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string") continue;
    const match = /^([a-z]+)-(\d+)$/.exec(item.id);
    if (!match) continue;
    prefix = match[1];
    max = Math.max(max, Number(match[2]));
  }
  return prefix ? `${prefix}-${max + 1}` : null;
}

function JsonArea({ value, onChange }: { value: Json; onChange: (value: Json) => void }): React.ReactElement {
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(JSON.stringify(value, null, 2));
    setBad(false);
  }, [value]);
  return (
    <textarea
      className={`input textarea mono cf-json${bad ? " is-bad" : ""}`}
      dir="ltr"
      rows={Math.min(14, text.split("\n").length)}
      value={text}
      spellCheck={false}
      onChange={(event) => {
        setText(event.target.value);
        try {
          JSON.parse(event.target.value);
          setBad(false);
        } catch {
          setBad(true);
        }
      }}
      onBlur={() => {
        try {
          onChange(JSON.parse(text) as Json);
        } catch {
          setBad(true);
        }
      }}
    />
  );
}

export function ValueEditor({
  name,
  value,
  onChange,
  parentType,
  optional,
}: {
  name: string;
  value: Json;
  onChange: (value: Json | undefined) => void;
  parentType?: string;
  optional?: boolean;
}): React.ReactElement {
  const { t, lang } = useLang();
  const hint = keyHint(name, parentType);
  if (hint.kind === "readonly") return <span className="mono-inline">{String(value)}</span>;
  if (typeof value === "string" || (value === null && hint.kind !== "text")) {
    const text = (value as string | null) ?? "";
    if (hint.kind === "segment")
      return <SegmentPicker value={text || undefined} track={hint.track} allowNone={optional} onChange={(id) => onChange(id ?? (optional ? undefined : ""))} />;
    if (hint.kind === "line")
      return <LinePicker value={text || undefined} allowNone={optional} onChange={(id) => onChange(id ?? (optional ? undefined : ""))} />;
    if (hint.kind === "enum")
      return (
        <select
          className="input select"
          value={text}
          onChange={(event) => onChange(event.target.value === "" && (hint.optional || optional) ? undefined : event.target.value)}
        >
          {hint.values.map((item) => (
            <option key={item} value={item}>
              {item || t("— هیچ —", "— none —")}
            </option>
          ))}
        </select>
      );
    const dir = hint.kind === "text" ? hint.dir : "auto";
    const long = (hint.kind === "text" && hint.long) || text.length > 70;
    return long ? (
      <textarea
        className="input textarea"
        rows={Math.min(5, Math.max(2, Math.ceil(text.length / 70)))}
        dir={dir}
        value={text}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value === "" && optional ? undefined : event.target.value)}
      />
    ) : (
      <input
        className="input"
        dir={dir}
        value={text}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value === "" && optional ? undefined : event.target.value)}
      />
    );
  }
  if (typeof value === "number")
    return <input className="input cf-num" type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} />;
  if (typeof value === "boolean")
    return (
      <Toggle
        checked={value}
        onChange={(next) => onChange(optional && !next ? undefined : next)}
        label={lang === "fa" ? (KEY_LABEL[name]?.fa ?? name) : (KEY_LABEL[name]?.en ?? name)}
      />
    );
  if (Array.isArray(value)) {
    // string[]
    if (value.every((item) => typeof item === "string")) {
      return (
        <div className="cf-list">
          {value.map((item, index) => (
            <div key={index} className="cf-list-row">
              <input
                className="input"
                dir="auto"
                value={item as string}
                spellCheck={false}
                onChange={(event) => onChange(value.map((entry, at) => (at === index ? event.target.value : entry)))}
              />
              <button type="button" className="cf-icon" onClick={() => onChange(value.filter((_, at) => at !== index))} title={t("حذف", "Remove")}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <button type="button" className="cf-add" onClick={() => onChange([...value, ""])}>
            <Plus size={13} /> {t("افزودن", "Add")}
          </button>
        </div>
      );
    }
    // string[][] (table rows)
    if (value.every((item) => Array.isArray(item) && item.every((cell) => typeof cell === "string"))) {
      const rows = value as string[][];
      const width = Math.max(1, ...rows.map((row) => row.length));
      return (
        <div className="cf-grid">
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="cf-grid-row">
              {Array.from({ length: width }, (_, cellIndex) => (
                <input
                  key={cellIndex}
                  className="input"
                  dir="auto"
                  value={row[cellIndex] ?? ""}
                  spellCheck={false}
                  onChange={(event) =>
                    onChange(
                      rows.map((entry, at) =>
                        at === rowIndex ? Array.from({ length: width }, (_, c) => (c === cellIndex ? event.target.value : (entry[c] ?? ""))) : entry,
                      ),
                    )
                  }
                />
              ))}
              <button type="button" className="cf-icon" onClick={() => onChange(rows.filter((_, at) => at !== rowIndex))} title={t("حذف ردیف", "Remove row")}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <button type="button" className="cf-add" onClick={() => onChange([...rows, Array.from({ length: width }, () => "")])}>
            <Plus size={13} /> {t("ردیف", "Row")}
          </button>
        </div>
      );
    }
    // object[]
    if (value.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
      const items = value as { [key: string]: Json }[];
      return (
        <div className="cf-items">
          {items.map((item, index) => (
            <div key={index} className="cf-item">
              <div className="cf-item-head">
                <span className="tiny">{typeof item.id === "string" ? item.id : `#${index + 1}`}</span>
                <span className="cf-item-actions">
                  <button
                    type="button"
                    className="cf-icon"
                    disabled={index === 0}
                    onClick={() => onChange(swap(items, index, index - 1))}
                    title={t("بالا", "Up")}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="cf-icon"
                    disabled={index === items.length - 1}
                    onClick={() => onChange(swap(items, index, index + 1))}
                    title={t("پایین", "Down")}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button type="button" className="cf-icon" onClick={() => onChange(items.filter((_, at) => at !== index))} title={t("حذف", "Remove")}>
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
              <ObjectFields
                value={item}
                type={name === "items" ? "compare-item" : name}
                onChange={(next) => onChange(items.map((entry, at) => (at === index ? next : entry)))}
              />
            </div>
          ))}
          <button
            type="button"
            className="cf-add"
            onClick={() => {
              const template = (items.length ? blankLike(items[items.length - 1]) : {}) as { [key: string]: Json };
              const id = nextItemId(items);
              if (id) template.id = id;
              onChange([...items, template]);
            }}
          >
            <Plus size={13} /> {t("افزودن", "Add")}
          </button>
        </div>
      );
    }
    return <JsonArea value={value} onChange={onChange} />;
  }
  if (value && typeof value === "object") return <ObjectFields value={value} type={name} onChange={onChange} />;
  return <JsonArea value={value} onChange={onChange} />;
}

function swap<T>(items: readonly T[], a: number, b: number): T[] {
  const copy = [...items];
  [copy[a], copy[b]] = [copy[b], copy[a]];
  return copy;
}

/** Optional keys per object type: emptied = removed, missing = offered as "add". */
export const OPTIONAL_KEYS: Record<string, readonly string[]> = {
  word: ["ipa", "partFa", "noteFa", "lexemeId", "segment"],
  example: ["segment"],
  rewrite: ["noteFa"],
  table: ["titleFa"],
  lyric: ["tap"],
  sound: ["ipa", "noteFa"],
  "compare-item": ["noteFa"],
  lines: ["segment"],
  from: ["mark"],
  to: ["mark"],
  pairs: ["replay"],
};

export function ObjectFields({
  value,
  type,
  onChange,
  hide = [],
}: {
  value: { [key: string]: Json };
  type?: string;
  onChange: (value: { [key: string]: Json }) => void;
  hide?: readonly string[];
}): React.ReactElement {
  const { t, lang } = useLang();
  const kind = type === "element" ? String(value.type ?? "") : (type ?? "");
  const optional = OPTIONAL_KEYS[kind] ?? [];
  const keys = Object.keys(value).filter((key) => key !== "type" && !hide.includes(key));
  const missing = optional.filter((key) => !(key in value));
  const set = (key: string, next: Json | undefined): void => {
    const copy = { ...value };
    if (next === undefined) delete copy[key];
    else copy[key] = next;
    onChange(copy);
  };
  return (
    <div className="cf-fields">
      {keys.map((key) => (
        <div key={key} className={`cf-field${Array.isArray(value[key]) || (value[key] && typeof value[key] === "object") ? " is-wide" : ""}`}>
          <span className="cf-label">
            {lang === "fa" ? (KEY_LABEL[key]?.fa ?? key) : (KEY_LABEL[key]?.en ?? key)} <code>{key}</code>
          </span>
          <ValueEditor name={key} value={value[key]} parentType={kind} optional={optional.includes(key)} onChange={(next) => set(key, next)} />
        </div>
      ))}
      {missing.length ? (
        <div className="cf-missing">
          {missing.map((key) => (
            <button
              type="button"
              key={key}
              className="chip"
              onClick={() => set(key, key === "replay" ? [] : key === "tap" ? "song" : key === "mark" ? "changed" : "")}
              title={t("افزودن فیلد اختیاری", "Add an optional field")}
            >
              <Plus size={12} /> {lang === "fa" ? (KEY_LABEL[key]?.fa ?? key) : (KEY_LABEL[key]?.en ?? key)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
