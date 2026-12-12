import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AudioLines, CircleAlert, ClipboardCheck, Mic, PencilRuler, Smartphone } from "lucide-react";
import { formatDuration, newVoicesSkeleton, voicesIssues, type SongVoices } from "@shared/songVoices";
import type { DraftContent, Issue } from "@shared/types";
import { voiceDurations, type VoicesState } from "@shared/voicesStore";
import { api } from "../../api";
import { useLang } from "../../i18n";
import { errorText } from "../ApiKeys";
import type { UpdateContent } from "../ProjectPage";
import { Badge, Button, Callout, Empty, Section, useToast } from "../ui";
import { VoicesAudioPanel } from "./VoicesAudio";
import { BoxEditor, TeacherEditor, VoicesOutline, type VoicesSelection } from "./VoicesEditor";
import { VoicesSimulator } from "./VoicesSimulator";

type View = "edit" | "audio" | "review" | "simulator";

/**
 * «ویس‌ها» tab (Studio 1.0.48, docs/interop/SONG_VOICES_FA.md): a few teaching
 * boxes per song, each with its own teacher voice and 1–3 questions. Text
 * lives in this draft (`voices`); audio lives in the voices store and goes
 * into the pack as one file per box.
 */
export function VoicesTab({
  projectId,
  content,
  update,
  flush,
}: {
  projectId: string;
  content: DraftContent;
  update: UpdateContent;
  flush: () => Promise<unknown>;
}): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [view, setView] = useState<View>("edit");
  const [state, setState] = useState<VoicesState | null>(null);
  const [publish, setPublish] = useState(false);
  const [selection, setSelection] = useState<VoicesSelection>({ kind: "box", id: content.voices?.boxes[0]?.id ?? "v-1" });
  const voices = content.voices;

  const reload = useCallback(async (): Promise<void> => {
    try {
      await flush();
      setState(await api.voices.state(projectId));
    } catch (reason) {
      toast.push(errorText(reason), "bad");
    }
    // toast is stable for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, flush]);

  useEffect(() => {
    void reload();
    void api.settings
      .get()
      .then((settings) => setPublish(!!settings.publishVoices))
      .catch(() => undefined);
  }, [reload]);
  // The readiness (schema errors, stale scripts) is computed by the main process: refresh it when a view that shows it opens.
  useEffect(() => {
    if (view !== "edit") void reload();
  }, [view, reload]);

  const durations = useMemo(() => (state ? voiceDurations(state.doc) : {}), [state]);
  const issues: Issue[] = useMemo(() => (voices ? voicesIssues(content, durations) : []), [voices, content, durations]);
  const mutate = useCallback(
    (mutator: (draft: SongVoices) => void) =>
      update((draft) => {
        if (draft.voices) mutator(draft.voices);
      }),
    [update],
  );

  if (!voices) {
    return (
      <Section title={t("ویس‌ها", "Voices")} icon={Mic}>
        <Empty
          icon={Mic}
          title={t("این آهنگ هنوز ویس ندارد", "This song has no voices yet")}
          body={t(
            "ویس‌ها ۳ تا ۵ باکس آموزشی‌اند؛ هر باکس یک نکته که بقیهٔ تب‌ها نمی‌دهند (یا کوتاه می‌دهند)، صدای ۱٫۵ تا ۳ دقیقه‌ای مدرس و ۱ تا ۳ سؤال. متن داخل همین JSON آهنگ (بخش voices) است: یا JSON کامل‌شده را از «جایگزینی JSON» وارد کنید، یا از یک اسکلت شروع کنید.",
            "Voices are 3–5 teaching boxes; each is one point the other tabs do not give (or give briefly), a 1.5–3 minute teacher voice and 1–3 questions. The text lives inside this song's JSON (the voices section): import a completed JSON with “Replace JSON”, or start from a skeleton.",
          )}
          action={
            <Button
              variant="primary"
              icon={Mic}
              onClick={() =>
                update((draft) => {
                  draft.voices = newVoicesSkeleton(draft);
                })
              }
            >
              {t("ساخت اسکلت ویس‌ها", "Create a voices skeleton")}
            </Button>
          }
        />
      </Section>
    );
  }

  const errors = issues.filter((item) => item.severity === "error");
  const warnings = issues.filter((item) => item.severity !== "error");
  const readiness = state?.readiness;
  const totalMs = voices.boxes.reduce((sum, box) => sum + (durations[box.id] ?? 0), 0);
  const withAudio = voices.boxes.filter((box) => state?.doc.files[box.id]).length;
  const views: { id: View; label: string; icon: typeof PencilRuler; badge?: string | number }[] = [
    { id: "edit", label: t("باکس‌ها و ویرایش", "Boxes & editing"), icon: PencilRuler },
    { id: "audio", label: t("صدا و برش", "Audio & cutting"), icon: AudioLines, badge: `${withAudio}/${voices.boxes.length}` },
    { id: "review", label: t("بررسی و آمادگی", "Checks & readiness"), icon: ClipboardCheck, badge: errors.length || warnings.length || undefined },
    { id: "simulator", label: t("شبیه‌ساز", "Simulator"), icon: Smartphone },
  ];
  const selectedBox = selection.kind === "box" ? voices.boxes.find((box) => box.id === selection.id) : undefined;

  return (
    <div className="stack voices-tab">
      <div className="ct-head">
        <h2 dir="rtl">
          {t("ویس‌های", "Voices of")} {voices.teacher?.nameFa?.trim() || t("مدرس", "the teacher")}
        </h2>
        <div className="row gap-sm wrap">
          <Badge tone="muted">
            {voices.boxes.length} {t("باکس", "boxes")} · {voices.boxes.reduce((sum, box) => sum + box.checks.length, 0)} {t("سؤال", "questions")}
          </Badge>
          <Badge tone={withAudio === voices.boxes.length ? "ok" : "warn"}>
            {t("صدا", "audio")} {withAudio}/{voices.boxes.length} · {formatDuration(totalMs)}
          </Badge>
          {errors.length ? (
            <Badge tone="bad">
              {errors.length} {t("خطا", "errors")}
            </Badge>
          ) : (
            <Badge tone="ok">{t("بدون خطا", "no errors")}</Badge>
          )}
          {warnings.length ? (
            <Badge tone="warn">
              {warnings.length} {t("هشدار", "warnings")}
            </Badge>
          ) : null}
          {readiness ? (
            readiness.complete ? (
              <Badge tone="ok">{t("آمادهٔ انتشار", "ready to publish")}</Badge>
            ) : (
              <Badge tone="warn">{t("ناقص", "incomplete")}</Badge>
            )
          ) : null}
          <Badge tone={publish ? "ok" : "muted"}>{publish ? t("انتشار: روشن", "publish: on") : t("انتشار: خاموش", "publish: off")}</Badge>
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
          <VoicesOutline
            voices={voices}
            issues={issues}
            durations={durations}
            selection={selection}
            onSelect={setSelection}
            mutate={mutate}
            content={content}
          />
          <div className="ce-editor panel">
            <div className="panel-body">
              {selection.kind === "box" && selectedBox ? (
                <BoxEditor
                  key={selectedBox.id}
                  boxId={selectedBox.id}
                  voices={voices}
                  content={content}
                  issues={issues}
                  durationMs={durations[selectedBox.id]}
                  mutate={mutate}
                  onSelect={setSelection}
                />
              ) : (
                <TeacherEditor
                  voices={voices}
                  issues={issues}
                  mutate={mutate}
                  onRemoveAll={() => {
                    if (
                      !window.confirm(
                        t(
                          "کل بخش voices از JSON حذف شود؟ صداهای ذخیره‌شده در استودیو می‌مانند.",
                          "Remove the whole voices section from the JSON? Stored audio stays in the Studio.",
                        ),
                      )
                    )
                      return;
                    update((draft) => {
                      delete draft.voices;
                    });
                  }}
                />
              )}
            </div>
          </div>
        </div>
      ) : view === "audio" ? (
        state ? (
          <VoicesAudioPanel projectId={projectId} voices={voices} state={state} setState={setState} beforeServer={flush} />
        ) : (
          <p className="muted">{t("در حال بارگذاری…", "Loading…")}</p>
        )
      ) : view === "review" ? (
        <div className="ct-review">
          <Section title={t("آمادگی انتشار", "Publishing readiness")} icon={ClipboardCheck}>
            {readiness ? (
              <div className="stack">
                {readiness.complete ? (
                  <Callout tone="ok" title={t("ویس‌ها کامل‌اند", "The voices are complete")}>
                    {publish
                      ? t(
                          "با خروجی بعدی، ویس‌ها و یک فایل صدا برای هر باکس داخل بستهٔ آهنگ قرار می‌گیرند.",
                          "The next export puts the voices and one audio file per box into the song pack.",
                        )
                      : t(
                          "انتشار ویس‌ها در تنظیمات (یا تب خروجی) خاموش است؛ خروجی بعدی بدون ویس ساخته می‌شود.",
                          "Publishing voices is off in Settings (or the Export tab); the next export is built without them.",
                        )}
                  </Callout>
                ) : (
                  <Callout tone={publish ? "warn" : "info"} title={t("هنوز کامل نیست", "Not complete yet")}>
                    <ul className="ce-blockers">
                      {(lang === "fa" ? readiness.blockersFa : readiness.blockersEn).map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ul>
                    <p className="tiny">
                      {t(
                        "ویس ناقص جلوی خروجی آهنگ را نمی‌گیرد: بسته بدون ویس ساخته می‌شود و دلیلش در گزارش خروجی می‌آید.",
                        "Incomplete voices never block the song export: the pack is built without them and the reason is in the export report.",
                      )}
                    </p>
                  </Callout>
                )}
                {(lang === "fa" ? readiness.noticesFa : readiness.noticesEn).length ? (
                  <Callout tone="warn" title={t("پیش از خروجی نگاه کنید", "Look before exporting")}>
                    <ul className="ce-blockers">
                      {(lang === "fa" ? readiness.noticesFa : readiness.noticesEn).map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ul>
                  </Callout>
                ) : null}
                {readiness.errors.length ? (
                  <ul className="ve-issues">
                    {readiness.errors.map((item, index) => (
                      <li key={index} className="is-error">
                        <CircleAlert size={13} aria-hidden="true" /> <span className="mono-inline">{item.path}</span> <span dir="ltr">{item.message}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <p className="muted">{t("در حال بارگذاری…", "Loading…")}</p>
            )}
          </Section>
          <Section
            title={t("خطاها و هشدارها", "Errors and warnings")}
            description={t(
              "V = قانون‌های ساختار و معنا (جلوی انتشار را می‌گیرند)، W = هشدار کیفیت (فقط برای نگاه).",
              "V = structure and meaning rules (block publishing), W = quality warnings (just look).",
            )}
          >
            {issues.length ? (
              <ul className="ve-issues">
                {issues.map((item, index) => {
                  const boxId = /voices\.boxes\.(v-\d)/.exec(item.path)?.[1];
                  return (
                    <li key={index} className={item.severity === "error" ? "is-error" : "is-warn"}>
                      <CircleAlert size={13} aria-hidden="true" />{" "}
                      {boxId ? (
                        <button
                          type="button"
                          className="ce-link"
                          onClick={() => {
                            setSelection({ kind: "box", id: boxId });
                            setView("edit");
                          }}
                        >
                          {boxId}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ce-link"
                          onClick={() => {
                            setSelection({ kind: "teacher" });
                            setView("edit");
                          }}
                        >
                          {item.path}
                        </button>
                      )}{" "}
                      <span dir="ltr">{item.message}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Callout tone="ok">{t("نه خطایی هست نه هشداری.", "No errors and no warnings.")}</Callout>
            )}
          </Section>
        </div>
      ) : (
        <VoicesSimulator content={content} voices={voices} urls={state?.urls.files ?? {}} durations={durations} />
      )}

      {view !== "review" && errors.length > 0 ? (
        <Callout tone="warn">
          {t(
            `${errors.length} خطا در ویس‌ها هست. تا رفع نشوند ویس‌ها منتشر نمی‌شوند؛ آهنگ بدون ویس خروجی می‌گیرد.`,
            `${errors.length} error(s) in the voices. Until they are fixed the voices are not published; the song exports without them.`,
          )}{" "}
          <button type="button" className="ce-link" onClick={() => setView("review")}>
            {t("دیدن فهرست", "See the list")}
          </button>
        </Callout>
      ) : null}
    </div>
  );
}
