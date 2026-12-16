import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChartColumn, Check, ClipboardCopy, Copy } from "lucide-react";
import type { DraftContent, ProjectDetail } from "@shared/types";
import { songStats, statNumber, statRowText, statShort, statsReport, type StatGroup, type StatValue } from "@shared/songStats";
import { api } from "../api";
import { useLang } from "../i18n";
import { formatBytes, formatSeconds } from "../format";
import { Button, Section } from "./ui";

/**
 * Exact numbers of the song (1.0.68): every row, every group and the whole
 * report can be copied as text (or JSON for tools).
 */

async function writeClipboard(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const faDigits = (text: string): string => text.replace(/[0-9]/g, (digit) => FA_DIGITS[Number(digit)]);

export function SongStatsPanel({ detail, content }: { detail: ProjectDetail; content: DraftContent }): React.ReactElement {
  const { t, lang } = useLang();
  const projectId = detail.summary.projectId;
  const [voiceFiles, setVoiceFiles] = useState<Record<string, { durationMs?: number }>>({});
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (!content.voices || !api.voices?.state) return undefined;
    void api.voices
      .state(projectId)
      .then((state) => {
        if (alive) setVoiceFiles(state.doc.files ?? {});
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [content.voices, projectId]);

  const groups = useMemo<StatGroup[]>(
    () =>
      songStats({
        content,
        marks: detail.marks,
        storyMarks: detail.storyMarks,
        media: detail.media,
        revisionCount: detail.revisionCount,
        voiceFiles,
      }),
    [content, detail.marks, detail.storyMarks, detail.media, detail.revisionCount, voiceFiles],
  );

  const format = useCallback(
    (value: StatValue): string => {
      const text = statNumber(value, formatSeconds, formatBytes);
      return lang === "fa" && value.kind !== "text" && value.kind !== "bytes" ? faDigits(text) : text;
    },
    [lang],
  );

  const copy = useCallback(async (key: string, value: string): Promise<void> => {
    await writeClipboard(value);
    setCopied(key);
    window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1400);
  }, []);

  const heading = `${content.title}${content.artist ? ` — ${content.artist}` : ""}`;
  const report = (only?: StatGroup["id"]): string => statsReport(groups, lang, heading, format, only);
  const json = (): string =>
    JSON.stringify(
      {
        songId: content.songId,
        title: content.title,
        artist: content.artist ?? null,
        stats: Object.fromEntries(groups.map((group) => [group.id, Object.fromEntries(group.rows.map((row) => [row.id, row.value.kind === "count" ? row.value.value : row.value.value]))])),
      },
      null,
      2,
    );

  const mark = (key: string): React.ReactNode => (copied === key ? <Check size={13} aria-label={t("کپی شد", "copied")} /> : <Copy size={13} aria-hidden="true" />);

  return (
    <Section
      title={t("آمار دقیق آهنگ", "Exact song statistics")}
      icon={ChartColumn}
      description={t(
        "همهٔ اعداد از محتوای فعلی پروژه شمرده می‌شوند. روی هر ردیف بزنید تا کپی شود؛ هر بخش و کل گزارش هم دکمهٔ کپی دارد.",
        "Every number is counted from the current project content. Click a row to copy it; each group and the whole report have copy buttons too.",
      )}
      actions={
        <span className="row gap-sm">
          <Button size="sm" variant="ghost" onClick={() => void copy("json", json())}>
            {copied === "json" ? <Check size={14} /> : null} {t("کپی JSON", "Copy JSON")}
          </Button>
          <Button size="sm" variant="primary" icon={copied === "all" ? Check : ClipboardCopy} onClick={() => void copy("all", report())}>
            {t("کپی همهٔ آمار", "Copy all stats")}
          </Button>
        </span>
      }
    >
      <div className="stats-grid">
        {groups.map((group) => (
          <section key={group.id} className="stats-group" aria-label={lang === "fa" ? group.fa : group.en}>
            <header className="stats-group-head">
              <b>{lang === "fa" ? group.fa : group.en}</b>
              <button
                type="button"
                className="stats-copy"
                onClick={() => void copy(`g:${group.id}`, report(group.id))}
                title={t("کپی این بخش", "Copy this group")}
                aria-label={t("کپی این بخش", "Copy this group")}
              >
                {mark(`g:${group.id}`)}
              </button>
            </header>
            <ul className="stats-rows">
              {group.rows.map((row) => {
                const key = `r:${group.id}:${row.id}`;
                const value = format(row.value);
                const detailText = lang === "fa" ? row.detailFa : row.detailEn;
                return (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={`stats-row${statShort(row.value) ? " is-short" : ""}`}
                      onClick={() => void copy(key, statRowText(row, lang, value))}
                      title={t("کپی این ردیف", "Copy this row")}
                    >
                      <span className="stats-label">
                        {lang === "fa" ? row.fa : row.en}
                        {detailText ? <small>{lang === "fa" ? faDigits(detailText) : detailText}</small> : null}
                      </span>
                      <span className="stats-value" dir="auto">
                        {value}
                      </span>
                      <span className="stats-row-copy">{mark(key)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Section>
  );
}
