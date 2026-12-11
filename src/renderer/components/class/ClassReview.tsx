import React, { useMemo, useState } from "react";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { ClassReadiness } from "@shared/classStore";
import { ELEMENT_TYPE_LABELS, allSteps, isCheckStep, issueSegmentId, issueStepId, type ClassElement, type SongClass } from "@shared/songClass";
import type { Issue } from "@shared/types";
import { useLang } from "../../i18n";
import { Badge, Callout } from "../ui";
import { useClassEdit } from "./ClassFields";
import type { ClassSelection } from "./ClassEditor";

/** Where an issue path points in the editor. */
export function issueTarget(cls: SongClass, path: string): ClassSelection | null {
  const step = issueStepId(path);
  if (step) return { kind: "step", id: step };
  const segment = issueSegmentId(path);
  if (segment) return { kind: "segments", focus: segment };
  if (path.startsWith("class.bank")) return { kind: "bank" };
  if (path.startsWith("class.lineRoles")) return { kind: "roles" };
  const chapter = /class\.chapters\.(ch-[0-9]{1,2})/.exec(path)?.[1];
  if (chapter && cls.chapters.some((item) => item.id === chapter)) return { kind: "chapter", id: chapter };
  return { kind: "meta" };
}

export function ReadinessPanel({
  readiness,
  publish,
  onOpenSettings,
}: {
  readiness: ClassReadiness;
  publish: boolean;
  onOpenSettings?: () => void;
}): React.ReactElement {
  const { t, lang } = useLang();
  const blockers = lang === "fa" ? readiness.blockersFa : readiness.blockersEn;
  return (
    <div className="stack">
      <div className="replace-stats">
        <div className={readiness.errors.length ? "is-warn" : "is-ok"}>
          <b>{readiness.errors.length}</b>
          <span>{t("خطا (S/U)", "errors (S/U)")}</span>
        </div>
        <div>
          <b>{readiness.warnings.length}</b>
          <span>{t("هشدار کیفیت (Q)", "quality warnings (Q)")}</span>
        </div>
        <div className={readiness.teacher.timed === readiness.teacher.segments ? "is-ok" : "is-warn"}>
          <b>
            {readiness.teacher.timed}/{readiness.teacher.segments}
          </b>
          <span>{t("معلم زمان‌دار", "teacher timed")}</span>
        </div>
        <div className={readiness.model.timed === readiness.model.segments ? "is-ok" : "is-warn"}>
          <b>
            {readiness.model.timed}/{readiness.model.segments}
          </b>
          <span>{t("نمونه زمان‌دار", "model timed")}</span>
        </div>
        <div className={readiness.timingIssues.length ? "is-warn" : ""}>
          <b>{readiness.timingIssues.length}</b>
          <span>{t("مشکل زمان (L)", "timing problems (L)")}</span>
        </div>
      </div>
      {readiness.complete ? (
        <Callout tone="ok" title={t("کلاس کامل است", "The class is complete")}>
          {publish
            ? t(
                "با خروجی بعدی، کلاس و دو فایل صدایش داخل بستهٔ آهنگ قرار می‌گیرند.",
                "The next export puts the class and its two recordings into the song pack.",
              )
            : t(
                "انتشار کلاس در تنظیمات خاموش است؛ خروجی بعدی بدون کلاس ساخته می‌شود.",
                "Publishing classes is off in Settings; the next export is built without the class.",
              )}
        </Callout>
      ) : (
        <Callout tone={publish ? "warn" : "info"} title={t("هنوز کامل نیست", "Not complete yet")}>
          <ul className="ce-blockers">
            {blockers.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
          <p className="tiny">
            {t(
              "کلاس ناقص هیچ‌وقت جلوی خروجی آهنگ را نمی‌گیرد: بسته بدون کلاس ساخته می‌شود و دلیلش در گزارش خروجی ثبت می‌شود.",
              "An incomplete class never blocks the song: the pack is built without it and the reason is recorded in the export report.",
            )}
          </p>
        </Callout>
      )}
      <div className="row between wrap gap-sm">
        <span className="tiny">
          {t("انتشار کلاس در بسته:", "Publish class in the pack:")}{" "}
          {publish ? <Badge tone="ok">{t("روشن", "on")}</Badge> : <Badge tone="muted">{t("خاموش", "off")}</Badge>}
        </span>
        {onOpenSettings ? (
          <button type="button" className="ce-link" onClick={onOpenSettings}>
            {t("تغییر در تنظیمات", "Change in Settings")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

const SEVERITY_ICON = { error: CircleAlert, warning: TriangleAlert } as const;

export function IssuesPanel({ issues, onGo }: { issues: readonly Issue[]; onGo: (selection: ClassSelection) => void }): React.ReactElement {
  const { t } = useLang();
  const ctx = useClassEdit();
  const [show, setShow] = useState<"all" | "error" | "warning">("all");
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity !== "error");
  const list = show === "error" ? errors : show === "warning" ? warnings : [...errors, ...warnings];
  if (!issues.length)
    return (
      <div className="ce-all-good">
        <CircleCheck size={18} aria-hidden="true" /> {t("هیچ خطا یا هشداری نیست.", "No errors or warnings.")}
      </div>
    );
  return (
    <div className="stack">
      <div className="row gap-sm wrap">
        <button type="button" className={`chip${show === "all" ? " chip-active" : ""}`} onClick={() => setShow("all")}>
          {t("همه", "All")} <span className="chip-count">{issues.length}</span>
        </button>
        <button type="button" className={`chip${show === "error" ? " chip-active" : ""}`} onClick={() => setShow("error")}>
          {t("خطا", "Errors")} <span className="chip-count">{errors.length}</span>
        </button>
        <button type="button" className={`chip${show === "warning" ? " chip-active" : ""}`} onClick={() => setShow("warning")}>
          {t("هشدار", "Warnings")} <span className="chip-count">{warnings.length}</span>
        </button>
      </div>
      <ul className="ce-issue-list">
        {list.map((issue, index) => {
          const Icon = issue.severity === "error" ? SEVERITY_ICON.error : SEVERITY_ICON.warning;
          const target = issueTarget(ctx.cls, issue.path);
          return (
            <li key={index} className={issue.severity === "error" ? "is-error" : "is-warn"}>
              <Icon size={14} aria-hidden="true" />
              <div>
                <span className="ce-issue-msg">{issue.message}</span>
                <code className="tiny">{issue.path}</code>
              </div>
              {target ? (
                <button type="button" className="ce-link" onClick={() => onGo(target)}>
                  {t("برو", "Go")}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Every target-language text of the board with its Persian meaning, editable in one list. */
export function MeaningsView({ onGo }: { onGo: (selection: ClassSelection) => void }): React.ReactElement {
  const { t, lang } = useLang();
  const ctx = useClassEdit();
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const out: { stepId: string; element: ClassElement; line?: number; text: string; meaning: string; editable: boolean }[] = [];
    for (const { step } of allSteps(ctx.cls)) {
      if (isCheckStep(step)) continue;
      for (const element of step.board ?? []) {
        if (element.type === "word" || element.type === "example")
          out.push({ stepId: step.id, element, text: element.text, meaning: element.meaningFa, editable: true });
        else if (element.type === "dialogue")
          element.lines.forEach((line, index) => out.push({ stepId: step.id, element, line: index, text: line.text, meaning: line.meaningFa, editable: true }));
        else if (element.type === "lyric") {
          const line = ctx.lyrics.find((item) => item.id === element.lineId);
          out.push({ stepId: step.id, element, text: line?.text ?? element.lineId, meaning: line?.translationFa ?? "", editable: false });
        } else if (element.type === "sound")
          out.push({ stepId: step.id, element, text: `${element.written} → ${element.spoken}`, meaning: element.noteFa ?? "", editable: false });
      }
    }
    return out;
  }, [ctx.cls, ctx.lyrics]);
  const shown = rows.filter((row) => !query || row.text.toLowerCase().includes(query.toLowerCase()) || row.meaning.includes(query));
  const setMeaning = (stepId: string, elementId: string, line: number | undefined, value: string): void =>
    ctx.mutate((draft) => {
      for (const chapter of draft.chapters)
        for (const step of chapter.steps) {
          if (step.id !== stepId || isCheckStep(step)) continue;
          const element = (step.board ?? []).find((item) => item.id === elementId);
          if (!element) return;
          if ((element.type === "word" || element.type === "example") && line === undefined) element.meaningFa = value;
          if (element.type === "dialogue" && line !== undefined && element.lines[line]) element.lines[line].meaningFa = value;
        }
    });
  return (
    <div className="stack">
      <div className="row between wrap gap-sm">
        <p className="muted tiny">
          {t(
            "همهٔ متن‌های زبان مقصد که روی تخته می‌آیند، کنار معنی فارسی‌شان. معنی سطرهای آهنگ از تب «متن و واژه» می‌آید.",
            "Every target-language text that appears on the board, next to its Persian meaning. Lyric meanings come from the Lyrics tab.",
          )}
        </p>
        <input className="input search" value={query} placeholder={t("جست‌وجو…", "Search…")} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <table className="grid-table ce-meanings">
        <thead>
          <tr>
            <th>{t("قدم", "Step")}</th>
            <th>{t("نوع", "Type")}</th>
            <th>{t("متن", "Text")}</th>
            <th>{t("معنی فارسی", "Persian meaning")}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row, index) => (
            <tr key={`${row.stepId}-${row.element.id}-${row.line ?? ""}-${index}`}>
              <td>
                <button type="button" className="ce-link" onClick={() => onGo({ kind: "step", id: row.stepId })}>
                  {row.stepId}
                </button>
              </td>
              <td className="tiny">{lang === "fa" ? ELEMENT_TYPE_LABELS[row.element.type].fa : ELEMENT_TYPE_LABELS[row.element.type].en}</td>
              <td dir="ltr">{row.text}</td>
              <td>
                {row.editable ? (
                  <input
                    className="grid-input"
                    dir="rtl"
                    value={row.meaning}
                    onChange={(event) => setMeaning(row.stepId, row.element.id, row.line, event.target.value)}
                  />
                ) : (
                  <span dir="rtl" className="muted">
                    {row.meaning}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 ? <p className="muted tiny">{t("متنی روی تخته نیست.", "No board text yet.")}</p> : null}
    </div>
  );
}
