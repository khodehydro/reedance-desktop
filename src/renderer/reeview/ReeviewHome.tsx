import React, { useCallback, useEffect, useState } from "react";
import { Clapperboard, FileJson, Film, Scissors, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import type { ReeviewSummary } from "@shared/reeview";
import { LANGUAGE_META } from "@shared/types";
import { api } from "../api";
import { useLang } from "../i18n";
import { DropZone } from "../components/DropZone";
import { Badge, Button, Empty, Progress, Spinner, useToast } from "../components/ui";
import { ReeviewProject } from "./ReeviewProject";

/**
 * ReeView section (1.0.50): films and animations. The list of films, the
 * import of the content agent's JSON (one JSON + one video per film, nothing
 * else), and the project page of the open film.
 */
export function ReeviewHome({ projectId, onOpen }: { projectId?: string; onOpen: (projectId?: string) => void }): React.ReactElement {
  const { t, lang } = useLang();
  const toast = useToast();
  const [list, setList] = useState<ReeviewSummary[] | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setList(await api.reeview.list());
    } catch (error) {
      toast.push(error instanceof Error ? error.message : String(error), "bad");
      setList([]);
    }
  }, [toast]);

  useEffect(() => {
    if (!projectId) void refresh();
  }, [projectId, refresh]);

  const importJson = useCallback(
    async (file?: File) => {
      setBusy(true);
      try {
        const outcome = await api.reeview.importDraft(file);
        if (!outcome) return;
        toast.push(
          outcome.replaced
            ? t(
                `«${outcome.title}» به‌روز شد؛ ${outcome.kept.length} کارت زمان و کلیپش را نگه داشت.`,
                `"${outcome.title}" updated; ${outcome.kept.length} cards kept their times and clips.`,
              )
            : t(
                `«${outcome.title}» با ${outcome.cards} کارت وارد شد. حالا فیلم را وصل کنید.`,
                `"${outcome.title}" imported with ${outcome.cards} cards. Now link the film.`,
              ),
          "ok",
        );
        if (outcome.warnings)
          toast.push(t(`${outcome.warnings} هشدار کیفیت؛ در تب «بررسی» ببینید.`, `${outcome.warnings} quality warnings; see the Checks tab.`), "warn");
        onOpen(outcome.projectId);
      } catch (error) {
        toast.push(error instanceof Error ? error.message : String(error), "bad");
      } finally {
        setBusy(false);
      }
    },
    [onOpen, t, toast],
  );

  if (projectId) return <ReeviewProject key={projectId} projectId={projectId} onBack={() => onOpen(undefined)} />;

  return (
    <div className="rv-home">
      <DropZone kind="draft" onFile={(file) => void importJson(file)} label={t("رها کنید تا جیسون فیلم وارد شود", "Drop to import the film JSON")}>
        <section className="panel rv-hero">
          <div className="rv-hero-text">
            <h2>
              <Clapperboard size={20} aria-hidden="true" /> ReeView
            </h2>
            <p>
              {t(
                "یادگیری زبان با فیلم و انیمیشن: از کل فیلم ۵ تا ۳۵ صحنهٔ کوتاه (بسته به مدت فیلم)، هر کدام ۲ تا ۵ جمله با کلمه‌به‌کلمه، واژگان، گرامر، نکته و تمرین.",
                "Language learning with films and animation: 5–35 short scenes from a whole film (by its length), each with 2–5 sentences, word-by-word, vocabulary, grammar, notes and practice.",
              )}
            </p>
            <ol className="rv-how">
              <li>
                <FileJson size={15} /> {t("جیسون عامل محتوا (زمان‌ها از زیرنویس داخلش است)", "The content agent's JSON (times from the subtitle inside)")}
              </li>
              <li>
                <Film size={15} /> {t("فیلم کامل (MP4)", "The full film (MP4)")}
              </li>
              <li>
                <SlidersHorizontal size={15} /> {t("همگام‌سازی روی تایم‌لاین", "Sync on the timeline")}
              </li>
              <li>
                <Scissors size={15} /> {t("برش همهٔ کارت‌ها با یک کلیک و ساخت بسته", "Cut every card in one click and build the pack")}
              </li>
            </ol>
          </div>
          <Button variant="primary" icon={Upload} disabled={busy} onClick={() => void importJson()}>
            {busy ? t("در حال ورود…", "Importing…") : t("ورود جیسون فیلم", "Import film JSON")}
          </Button>
        </section>
      </DropZone>

      {list === null ? (
        <Spinner />
      ) : list.length === 0 ? (
        <Empty
          icon={Clapperboard}
          title={t("هنوز فیلمی نیست", "No films yet")}
          body={t(
            "جیسون ReeView را اینجا رها کنید. راهنمای عامل محتوا: docs/interop/REEVIEW_CONTENT_AGENT_FA.md",
            "Drop a ReeView JSON here. Content agent guide: docs/interop/REEVIEW_CONTENT_AGENT_FA.md",
          )}
        />
      ) : (
        <div className="rv-film-grid">
          {list.map((item) => (
            <div
              key={item.id}
              className="rv-film"
              role="button"
              tabIndex={0}
              onClick={() => onOpen(item.id)}
              onKeyDown={(event) => event.key === "Enter" && onOpen(item.id)}
            >
              <div className="rv-film-head">
                <span className="rv-film-flag">{LANGUAGE_META[item.targetLanguage]?.flag}</span>
                <span className="rv-film-title">
                  <strong>{lang === "fa" ? item.title : item.titleEn || item.title}</strong>
                  <small className="mono">{item.movieId}</small>
                </span>
                <button
                  className="rv-icon rv-danger"
                  title={t("حذف از استودیو", "Remove from the studio")}
                  onClick={async (event) => {
                    event.stopPropagation();
                    if (
                      !window.confirm(
                        t(
                          `«${item.title}» از استودیو حذف شود؟ فیلم و بسته‌های ساخته‌شده دست نمی‌خورند.`,
                          `Remove "${item.title}" from the studio? The film file and packs are not touched.`,
                        ),
                      )
                    )
                      return;
                    await api.reeview.remove(item.id);
                    void refresh();
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="rv-film-badges">
                <Badge tone="muted">
                  {item.kind === "animation" ? t("انیمیشن", "animation") : item.kind === "series" ? t("سریال", "series") : t("فیلم", "movie")}
                </Badge>
                <Badge tone="muted">{item.level}</Badge>
                <Badge tone={item.hasVideo ? "ok" : "warn"}>{item.hasVideo ? t("فیلم وصل است", "film linked") : t("بدون فیلم", "no film")}</Badge>
                {item.errors ? <Badge tone="bad">{t(`${item.errors} خطا`, `${item.errors} errors`)}</Badge> : null}
                {item.exported ? <Badge tone="info">{t("بسته ساخته شده", "packed")}</Badge> : null}
              </div>
              <div className="rv-film-progress small">
                <span>
                  {t("کلیپ‌ها", "Clips")} {item.clipsOk}/{item.cards}
                </span>
                <Progress value={item.clipsOk} max={item.cards} tone={item.clipsOk === item.cards ? "ok" : "info"} />
                <span className={`tiny ${item.needsFix ? "warn-text" : "muted"}`}>
                  {item.needsFix
                    ? t(`${item.needsFix} کارت نیاز به اصلاح`, `${item.needsFix} need a fix`)
                    : t(`${item.confirmed}/${item.cards} تأییدشده`, `${item.confirmed}/${item.cards} confirmed`)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
