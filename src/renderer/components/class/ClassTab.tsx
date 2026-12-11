import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AudioLines, ClipboardCheck, Languages, PencilRuler, Presentation, Smartphone } from "lucide-react";
import { classReadiness, emptyClassStore, plainTimings, resolveClassTimings, type ClassState } from "@shared/classStore";
import {
  classIssues,
  estimateClass,
  formatClock,
  newClassSkeleton,
  nextSegmentId,
  type ClassSegment,
  type ClassTrack,
  type SongClass,
} from "@shared/songClass";
import type { DraftContent, ProjectDetail } from "@shared/types";
import { api } from "../../api";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import type { UpdateContent } from "../ProjectPage";
import { Badge, Button, Callout, Empty, Section, useToast } from "../ui";
import { useClassPlayer, ClassAudioPanel } from "./ClassAudio";
import { BankEditor, ChapterEditor, ClassOutline, MetaEditor, RolesEditor, SegmentsEditor, StepEditor, findStep, type ClassSelection } from "./ClassEditor";
import { ClassEditCtx, type ClassEditContext } from "./ClassFields";
import { IssuesPanel, MeaningsView, ReadinessPanel } from "./ClassReview";
import { ClassSimulator, type SimulatorRequest } from "./ClassSimulator";

type View = "edit" | "meanings" | "audio" | "review" | "simulator";

/**
 * «کلاس» tab (Studio 1.0.46): the song class inside this draft — every part
 * editable through the normal undo pipeline, its two recordings and their
 * timings, the validation and readiness report and a phone simulator.
 */
export function ClassTab({
  projectId,
  detail,
  content,
  update,
  flush,
}: {
  projectId: string;
  detail: ProjectDetail;
  content: DraftContent;
  update: UpdateContent;
  flush: () => Promise<unknown>;
}): React.ReactElement {
  const { t } = useLang();
  const toast = useToast();
  const [view, setView] = useState<View>("edit");
  const [state, setState] = useState<ClassState | null>(null);
  const [publish, setPublish] = useState(false);
  const [selection, setSelection] = useState<ClassSelection>({ kind: "meta" });
  const [simRequest, setSimRequest] = useState<SimulatorRequest | null>(null);
  const cls = content.class;

  useEffect(() => {
    let active = true;
    void api.songClass
      .state(projectId)
      .then((value) => active && setState(value))
      .catch((reason) => active && toast.push(errorText(reason), "bad"));
    void api.settings
      .get()
      .then((settings) => active && setPublish(!!settings.publishClass))
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // toast is stable for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  const doc = state?.doc ?? emptyClassStore();
  const timings = useMemo(() => resolveClassTimings(cls, doc), [cls, doc]);
  const plain = useMemo(() => plainTimings(timings), [timings]);
  const readiness = useMemo(() => classReadiness(content, doc, publish), [content, doc, publish]);
  const issues = useMemo(() => (cls ? classIssues(content) : []), [cls, content]);
  const estimate = useMemo(() => (cls ? estimateClass(cls, content.lyrics, plain) : null), [cls, content.lyrics, plain]);
  const urls = useMemo(() => state?.urls ?? {}, [state?.urls]);
  const player = useClassPlayer(urls);

  const mutate = useCallback(
    (mutator: (draft: SongClass) => void) =>
      update((draft) => {
        if (draft.class) mutator(draft.class);
      }),
    [update],
  );
  const newSegment = useCallback((draft: SongClass, track: ClassTrack, init?: Partial<ClassSegment>): string => {
    const id = nextSegmentId(draft, track);
    draft.segments.push({ id, track, text: "", ...init });
    return id;
  }, []);
  const playSegment = useCallback(
    (segmentId: string) => {
      const segment = cls?.segments.find((item) => item.id === segmentId);
      const timing = timings.get(segmentId);
      if (!segment || !timing || !urls[segment.track]) {
        toast.push(t("این تکه هنوز صدا یا زمان ندارد.", "This segment has no audio or timing yet."), "info");
        return;
      }
      player.play(segment.track, timing.startMs, timing.endMs);
    },
    [cls, timings, urls, player, toast, t],
  );

  const ctx: ClassEditContext | null = useMemo(
    () => (cls ? { cls, lyrics: content.lyrics, timings, mutate, newSegment, playSegment: urls.teacher || urls.model ? playSegment : null } : null),
    [cls, content.lyrics, timings, mutate, newSegment, playSegment, urls.teacher, urls.model],
  );

  const go = (next: ClassSelection): void => {
    setSelection(next);
    setView("edit");
  };
  const playFrom = (stepId: string): void => {
    setSimRequest({ stepId, nonce: Date.now() });
    setView("simulator");
  };

  if (!cls || !ctx) {
    return (
      <Section title={t("کلاس آهنگ", "Song class")} icon={Presentation}>
        <Empty
          icon={Presentation}
          title={t("این آهنگ هنوز کلاس ندارد", "This song has no class yet")}
          body={t(
            "کلاس داخل همین JSON آهنگ (بخش class) است. یا JSON کامل‌شده با کلاس را از «جایگزینی JSON» وارد کنید، یا از یک اسکلت ساده شروع کنید و همین‌جا بنویسید.",
            "The class lives inside this song's JSON (the class section). Import a JSON that has the class with “Replace JSON”, or start from a simple skeleton and write it here.",
          )}
          action={
            <Button
              variant="primary"
              icon={Presentation}
              onClick={() =>
                update((draft) => {
                  draft.class = newClassSkeleton(draft);
                })
              }
            >
              {t("ساخت اسکلت کلاس", "Create a class skeleton")}
            </Button>
          }
        />
      </Section>
    );
  }

  const errors = issues.filter((issue) => issue.severity === "error").length;
  const warnings = issues.length - errors;
  const views: { id: View; label: string; icon: typeof PencilRuler; badge?: string | number }[] = [
    { id: "edit", label: t("ساختار و ویرایش", "Structure & editing"), icon: PencilRuler },
    { id: "meanings", label: t("معنی‌ها", "Meanings"), icon: Languages },
    {
      id: "audio",
      label: t("صدا و زمان‌بندی", "Audio & timing"),
      icon: AudioLines,
      badge: `${readiness.teacher.timed + readiness.model.timed}/${readiness.teacher.segments + readiness.model.segments}`,
    },
    { id: "review", label: t("بررسی و آمادگی", "Checks & readiness"), icon: ClipboardCheck, badge: errors || warnings || undefined },
    { id: "simulator", label: t("شبیه‌ساز کلاس", "Class simulator"), icon: Smartphone },
  ];

  return (
    <ClassEditCtx.Provider value={ctx}>
      <div className="stack class-tab">
        <div className="ct-head">
          <div>
            <h2 dir="rtl">{cls.titleFa || t("کلاس بی‌عنوان", "Untitled class")}</h2>
            <div className="row gap-sm wrap">
              {estimate ? (
                <Badge tone="info">
                  {t("کامل", "full")} {formatClock(estimate.fullMs)} · {t("سریع", "quick")} {formatClock(estimate.quickMs)}
                </Badge>
              ) : null}
              <Badge tone="muted">
                {cls.chapters.length} {t("فصل", "chapters")} · {cls.chapters.reduce((sum, chapter) => sum + (chapter.steps?.length ?? 0), 0)}{" "}
                {t("قدم", "steps")} · {estimate?.checks ?? 0} {t("سؤال", "checks")}
              </Badge>
              {errors ? (
                <Badge tone="bad">
                  {errors} {t("خطا", "errors")}
                </Badge>
              ) : (
                <Badge tone="ok">{t("بدون خطا", "no errors")}</Badge>
              )}
              {warnings ? (
                <Badge tone="warn">
                  {warnings} {t("هشدار", "warnings")}
                </Badge>
              ) : null}
              {readiness.complete ? <Badge tone="ok">{t("آمادهٔ انتشار", "ready to publish")}</Badge> : <Badge tone="warn">{t("ناقص", "incomplete")}</Badge>}
              <Badge tone={publish ? "ok" : "muted"}>{publish ? t("انتشار: روشن", "publish: on") : t("انتشار: خاموش", "publish: off")}</Badge>
            </div>
          </div>
        </div>

        <div className="ct-views" role="tablist">
          {views.map((item) => (
            <button
              type="button"
              role="tab"
              aria-selected={view === item.id}
              key={item.id}
              className={`ct-view${view === item.id ? " is-on" : ""}`}
              onClick={() => setView(item.id)}
            >
              <item.icon size={15} aria-hidden="true" /> {item.label}
              {item.badge !== undefined ? <span className="tab-badge">{item.badge}</span> : null}
            </button>
          ))}
        </div>

        {view === "edit" ? (
          <div className="ce-layout">
            <ClassOutline issues={issues} selection={selection} onSelect={setSelection} />
            <div className="ce-editor panel">
              <div className="panel-body">
                {selection.kind === "meta" ? (
                  <MetaEditor
                    issues={issues}
                    onRemoveClass={() =>
                      update((draft) => {
                        delete draft.class;
                      })
                    }
                  />
                ) : selection.kind === "bank" ? (
                  <BankEditor issues={issues} />
                ) : selection.kind === "roles" ? (
                  <RolesEditor issues={issues} />
                ) : selection.kind === "segments" ? (
                  <SegmentsEditor issues={issues} focus={selection.focus} onOpenStep={(id) => setSelection({ kind: "step", id })} />
                ) : selection.kind === "chapter" ? (
                  <ChapterEditor chapterId={selection.id} issues={issues} onDeleted={() => setSelection({ kind: "meta" })} />
                ) : (
                  <StepEditor
                    key={selection.id}
                    stepId={selection.id}
                    issues={issues}
                    onSelectStep={(id) => setSelection({ kind: "step", id })}
                    onPlayFrom={playFrom}
                    onDeleted={() => {
                      const position = findStep(cls, selection.id);
                      setSelection(position ? { kind: "chapter", id: position.chapter.id } : { kind: "meta" });
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        ) : view === "meanings" ? (
          <Section title={t("معنی‌ها", "Meanings")} icon={Languages}>
            <MeaningsView onGo={go} />
          </Section>
        ) : view === "audio" ? (
          state ? (
            <ClassAudioPanel
              projectId={projectId}
              cls={cls}
              state={state}
              timings={timings}
              setState={setState}
              beforeServer={flush}
              onOpenSegment={(id) => go({ kind: "segments", focus: id })}
            />
          ) : (
            <p className="muted">{t("در حال بارگذاری…", "Loading…")}</p>
          )
        ) : view === "review" ? (
          <div className="ct-review">
            <Section title={t("آمادگی انتشار", "Publishing readiness")} icon={ClipboardCheck}>
              <ReadinessPanel readiness={readiness} publish={publish} />
            </Section>
            <Section
              title={t("خطاها و هشدارها", "Errors and warnings")}
              description={t(
                "S = ساختار و معنا، U = تکراری نبودن با بقیهٔ درس، Q = کیفیت کلاس، L = زمان‌بندی.",
                "S = structure, U = uniqueness against the rest of the lesson, Q = class quality, L = timing.",
              )}
            >
              <IssuesPanel issues={[...issues, ...readiness.timingIssues]} onGo={go} />
            </Section>
          </div>
        ) : (
          <ClassSimulator projectId={projectId} content={content} cls={cls} detail={detail} timings={plain} urls={urls} request={simRequest} />
        )}
        {view !== "simulator" && view !== "review" && errors > 0 ? (
          <Callout tone="warn">
            {t(
              `${errors} خطا در کلاس هست. تا رفع نشوند کلاس منتشر نمی‌شود؛ آهنگ بدون کلاس خروجی می‌گیرد.`,
              `${errors} error(s) in the class. Until they are fixed the class is not published; the song exports without it.`,
            )}{" "}
            <button type="button" className="ce-link" onClick={() => setView("review")}>
              {t("دیدن فهرست", "See the list")}
            </button>
          </Callout>
        ) : null}
      </div>
    </ClassEditCtx.Provider>
  );
}
