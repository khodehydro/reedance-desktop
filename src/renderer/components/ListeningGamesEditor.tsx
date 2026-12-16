import React, { useState } from "react";
import { alternateLineLanguage } from "@shared/types";
import type { DraftContent, GapFillLine, GapLevel } from "@shared/types";
import {
  GAP_LEVELS,
  GAP_LEVEL_LABEL,
  GAP_MIN_DISTRACTORS,
  isWordSurface,
  suggestEcho,
  suggestGapLevel,
} from "@shared/practice";
import { useLang } from "../i18n";
import { PlaySegment } from "./SegmentAudio";
import { Badge, Button, Callout, Section, TextInput } from "./ui";
import type { UpdateContent } from "./ProjectPage";

/**
 * Practice v2 (1.0.61): the two listening games of a song, authored here and
 * frozen into lesson.json — the app no longer picks gaps or lines itself.
 *
 * - «گوش بده و کامل کن» (`gapFill`): per level, the hidden words of each line
 *   (click a word) and the line's wrong choices (easy / medium).
 * - «گوش بده و بخون» (`echo`): the lines the learner repeats.
 */
export function ListeningGamesEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  const [level, setLevel] = useState<GapLevel>("easy");
  const lines = content.lyrics.filter((line) => !alternateLineLanguage(content.targetLanguage, line));
  const rows = content.gapFill?.levels?.[level] ?? [];
  const byLine = new Map(rows.map((row) => [row.lineId, row]));
  const echo = new Set(content.echo?.lineIds ?? []);
  const lineOrder = new Map(content.lyrics.map((line, index) => [line.id, index]));
  const choosing = level !== "hard";

  /** Write one level back (sorted by the lyrics; an empty level and an empty gapFill disappear). */
  const writeLevel = (draft: DraftContent, target: GapLevel, next: GapFillLine[]): void => {
    const levels = { ...(draft.gapFill?.levels ?? {}) };
    const kept = next.filter((row) => row.tokens.length > 0).sort((a, b) => (lineOrder.get(a.lineId) ?? 0) - (lineOrder.get(b.lineId) ?? 0));
    if (kept.length) levels[target] = kept;
    else delete levels[target];
    if (Object.keys(levels).length) draft.gapFill = { version: 1, levels };
    else delete draft.gapFill;
  };

  const toggleToken = (lineId: string, tokenIndex: number): void =>
    update((draft) => {
      const current = (draft.gapFill?.levels?.[level] ?? []).map((row) => ({ ...row, tokens: [...row.tokens] }));
      let row = current.find((item) => item.lineId === lineId);
      if (!row) {
        row = { lineId, tokens: [] };
        current.push(row);
      }
      row.tokens = row.tokens.includes(tokenIndex) ? row.tokens.filter((index) => index !== tokenIndex) : [...row.tokens, tokenIndex].sort((a, b) => a - b);
      writeLevel(draft, level, current);
    });

  const setDistractors = (lineId: string, text: string): void =>
    update((draft) => {
      const current = (draft.gapFill?.levels?.[level] ?? []).map((row) => ({ ...row }));
      const row = current.find((item) => item.lineId === lineId);
      if (!row) return;
      const list = [...new Set(text.split(/[,،]/).map((item) => item.trim()).filter(Boolean))].slice(0, 12);
      if (list.length) row.distractors = list;
      else delete row.distractors;
      writeLevel(draft, level, current);
    });

  const setEcho = (ids: Set<string>): void =>
    update((draft) => {
      const ordered = draft.lyrics.map((line) => line.id).filter((id) => ids.has(id));
      if (ordered.length) draft.echo = { version: 1, lineIds: ordered };
      else delete draft.echo;
    });

  const gapCount = (target: GapLevel): number => (content.gapFill?.levels?.[target] ?? []).reduce((sum, row) => sum + row.tokens.length, 0);

  return (
    <>
      <Section
        title={t("«گوش بده و کامل کن» (gapFill)", "Listen and fill in (gapFill)")}
        description={t(
          "آهنگ خط‌به‌خط پخش می‌شود و آخر هر خطی که جای خالی دارد می‌ایستد. روی واژه‌ها بزنید تا در این سطح پنهان شوند. در آسون و متوسط زبان‌آموز از بین گزینه‌ها انتخاب می‌کند: هر خط دست‌کم سه گزینهٔ غلط لازم دارد (اپ چیزی اضافه نمی‌کند). در سخت تایپ می‌کند.",
          "The song plays line by line and stops at the end of each line that still has a gap. Click words to hide them in this level. Easy and medium answer by choosing: each line needs at least three wrong choices (the app adds none). Hard answers by typing.",
        )}
        actions={
          <div className="row gap-sm">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                update((draft) => {
                  writeLevel(draft, level, suggestGapLevel(draft, level));
                })
              }
            >
              {t(`پیشنهاد برای سطح ${GAP_LEVEL_LABEL[level].fa}`, `Suggest the ${GAP_LEVEL_LABEL[level].en} level`)}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                update((draft) => {
                  for (const item of GAP_LEVELS) if (!(draft.gapFill?.levels?.[item] ?? []).length) writeLevel(draft, item, suggestGapLevel(draft, item));
                })
              }
            >
              {t("پیشنهاد برای سطح‌های خالی", "Suggest the empty levels")}
            </Button>
            <Button size="sm" variant="danger" disabled={!rows.length} onClick={() => update((draft) => writeLevel(draft, level, []))}>
              {t("پاک کردن این سطح", "Clear this level")}
            </Button>
          </div>
        }
      >
        <div className="row gap-sm gap-levels">
          {GAP_LEVELS.map((item) => (
            <button key={item} type="button" className={`gap-level${item === level ? " is-on" : ""}`} onClick={() => setLevel(item)}>
              {t(GAP_LEVEL_LABEL[item].fa, GAP_LEVEL_LABEL[item].en)} · {gapCount(item)}
            </button>
          ))}
        </div>
        {!content.gapFill ? (
          <Callout tone="warn" title={t("این آهنگ بازی «گوش بده و کامل کن» ندارد", "This song has no listen-and-fill game")}>
            {t("تا جای خالی تعریف نکنید، اپ این بازی را برای آهنگ نشان نمی‌دهد.", "Until gaps are defined, the app does not show this game for the song.")}
          </Callout>
        ) : null}
        <div className="gap-lines">
          {lines.map((line) => {
            const row = byLine.get(line.id);
            const hidden = new Set(row?.tokens ?? []);
            const few = choosing && !!row && (row.distractors?.length ?? 0) < GAP_MIN_DISTRACTORS;
            return (
              <div key={line.id} className={`gap-line${row ? " has-gaps" : ""}`}>
                <PlaySegment playKey={`gap:${line.id}`} ids={[line.id]} compact />
                <div className="gap-tokens" dir="auto">
                  {line.tokens.map((token, index) =>
                    isWordSurface(token.surface) ? (
                      <button
                        key={index}
                        type="button"
                        className={`gap-token${hidden.has(index) ? " is-gap" : ""}`}
                        title={t("پنهان / آشکار در این سطح", "Hide / show in this level")}
                        onClick={() => toggleToken(line.id, index)}
                      >
                        {token.surface}
                      </button>
                    ) : (
                      <span key={index} className="gap-punct">
                        {token.surface}
                      </span>
                    ),
                  )}
                </div>
                {row && choosing ? (
                  <div className="gap-distractors">
                    <TextInput
                      value={(row.distractors ?? []).join(", ")}
                      dir="auto"
                      placeholder={t("گزینه‌های غلط، با کاما", "wrong choices, comma separated")}
                      onChange={(value) => setDistractors(line.id, value)}
                    />
                    {few ? <Badge tone="bad">{t(`کمتر از ${GAP_MIN_DISTRACTORS}`, `fewer than ${GAP_MIN_DISTRACTORS}`)}</Badge> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Section>

      <Section
        title={t("«گوش بده و بخون» (echo)", "Listen and say (echo)")}
        description={t(
          "هر خطِ انتخاب‌شده یک بار پخش می‌شود و آخرش می‌ایستد؛ زبان‌آموز میکروفون را نگه می‌دارد و خط را تکرار می‌کند و تشخیص گفتار آفلاین گوشی واژه‌ها را می‌سنجد. فقط همین خط‌ها در اپ می‌آیند.",
          "Each chosen line plays once and stops at its end; the learner holds the microphone and says it back, and the phone's offline recogniser scores the words. Only these lines appear in the app.",
        )}
        actions={
          <div className="row gap-sm">
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                update((draft) => {
                  const next = suggestEcho(draft);
                  if (next.lineIds.length) draft.echo = next;
                  else delete draft.echo;
                })
              }
            >
              {t("پیشنهاد خط‌ها (سه واژهٔ متفاوت یا بیشتر)", "Suggest lines (three or more different words)")}
            </Button>
            <Button size="sm" variant="danger" disabled={!content.echo} onClick={() => setEcho(new Set())}>
              {t("پاک کردن", "Clear")}
            </Button>
          </div>
        }
      >
        {!content.echo ? (
          <Callout tone="warn" title={t("این آهنگ بازی «گوش بده و بخون» ندارد", "This song has no listen-and-say game")}>
            {t("تا خطی انتخاب نکنید، اپ این بازی را برای آهنگ نشان نمی‌دهد.", "Until lines are chosen, the app does not show this game for the song.")}
          </Callout>
        ) : null}
        <div className="gap-lines">
          {lines.map((line) => (
            <label key={line.id} className={`gap-line echo-line${echo.has(line.id) ? " has-gaps" : ""}`}>
              <input
                type="checkbox"
                checked={echo.has(line.id)}
                onChange={(event) => {
                  const next = new Set(echo);
                  if (event.target.checked) next.add(line.id);
                  else next.delete(line.id);
                  setEcho(next);
                }}
              />
              <PlaySegment playKey={`echo:${line.id}`} ids={[line.id]} compact />
              <span dir="auto">{line.text}</span>
            </label>
          ))}
        </div>
      </Section>
    </>
  );
}
