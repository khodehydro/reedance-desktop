import React, { useEffect, useState } from "react";
import type { DraftContent } from "@shared/types";
import {
  boldCounts,
  HIGHLIGHT_KINDS,
  HIGHLIGHT_LIMITS,
  highlightIds,
  highlightPosition,
  itemIds,
  moveHighlight,
  pruneHighlights,
  setHighlightReason,
  toggleHighlight,
  type HighlightEntry,
  type HighlightKind,
} from "@shared/highlights";
import { api } from "../api";
import { useLang } from "../i18n";
import { Badge, Button, Callout, Mono, Section, TextInput } from "./ui";
import type { UpdateContent } from "./ProjectPage";

const KIND_LABEL: Record<HighlightKind, { fa: string; en: string; unitFa: string; unitEn: string }> = {
  vocabulary: { fa: "واژه‌های مهم", en: "Key words", unitFa: "واژه", unitEn: "words" },
  grammar: { fa: "گرامرهای مهم", en: "Key grammar", unitFa: "کارت گرامر", unitEn: "grammar cards" },
  idioms: { fa: "اصطلاح‌های مهم", en: "Key idioms", unitFa: "اصطلاح", unitEn: "idioms" },
  sentences: { fa: "جمله‌های کاربردی مهم", en: "Key sentences", unitFa: "جمله", unitEn: "sentences" },
};

/** Short label of an item for the lists (lemma, card title, phrase text). */
function itemLabel(content: DraftContent, kind: HighlightKind, id: string): { main: string; sub: string } | null {
  if (kind === "vocabulary") {
    const word = content.vocabulary.find((item) => item.lexemeId === id);
    return word ? { main: word.lemma || id, sub: word.translationFa } : null;
  }
  if (kind === "grammar") {
    const card = content.grammar.find((item) => item.id === id);
    return card ? { main: card.titleFa || card.titleEn || id, sub: card.tagFa } : null;
  }
  const phrase = content[kind].find((item) => item.id === id);
  return phrase ? { main: phrase.text || id, sub: phrase.translationFa } : null;
}

/**
 * Star toggle shown in the header of every word / grammar / idiom / sentence
 * card: on = part of the song's "most important" list (with its position).
 */
export function HighlightStar({
  content,
  update,
  kind,
  id,
}: {
  content: DraftContent;
  update: UpdateContent;
  kind: HighlightKind;
  id: string;
}): React.ReactElement {
  const { t } = useLang();
  const position = highlightPosition(content, kind, id);
  const full = position === 0 && highlightIds(content, kind).length >= HIGHLIGHT_LIMITS[kind].max;
  const title = position
    ? t(`مهم (#${position}) — برای برداشتن بزنید`, `Highlighted (#${position}) — click to remove`)
    : full
      ? t(`سقف ${HIGHLIGHT_LIMITS[kind].max} مورد پر است`, `The limit of ${HIGHLIGHT_LIMITS[kind].max} is reached`)
      : t("افزودن به «مهم‌ها»", "Add to highlights");
  return (
    <button
      type="button"
      className={`hl-star${position ? " is-on" : ""}`}
      disabled={full}
      title={title}
      aria-pressed={position > 0}
      onClick={() =>
        update((draft) => {
          toggleHighlight(draft, kind, id);
        })
      }
    >
      <span aria-hidden>{position ? "★" : "☆"}</span>
      {position ? <span className="hl-star-pos">{position}</span> : null}
    </button>
  );
}

/** "Highlights" sub-tab: the ordered lists, their reasons and the add picker. */
export function HighlightsEditor({ content, update }: { content: DraftContent; update: UpdateContent }): React.ReactElement {
  const { t } = useLang();
  const [publish, setPublish] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void api.settings
      .get()
      .then((settings) => {
        if (alive) setPublish(!!settings.publishHighlights);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const dangling = HIGHLIGHT_KINDS.reduce((sum, kind) => {
    const known = new Set(itemIds(content, kind));
    return sum + highlightIds(content, kind).filter((id) => !known.has(id)).length;
  }, 0);

  return (
    <div className="stack">
      <Callout tone="info" title={t("«مهم‌ها» چیست؟", "What are highlights?")}>
        <p>
          {t(
            "مهم‌ترین و کاربردی‌ترین واژه‌ها، گرامرها، اصطلاح‌ها و جمله‌های همین آهنگ، به ترتیب پیشنهادی یادگیری. کاربری که حوصلهٔ کل درس را ندارد، در اپ با «فقط مهم‌ها» همین‌ها را می‌خواند. چیزی تکرار نمی‌شود: هر مورد فقط به کارت موجودش اشاره می‌کند. با ستارهٔ ☆ روی هر کارت هم می‌توانید اضافه یا حذف کنید.",
            "The most useful words, grammar, idioms and sentences of this song, in the recommended learning order. A learner with little time reads only these in the app (\"Highlights only\"). Nothing is duplicated: every entry points at its existing card. The ☆ star on each card adds or removes it too.",
          )}
        </p>
        <p className="tiny">
          {publish === null
            ? null
            : publish
              ? t("انتشار در بسته: روشن (تنظیمات ← خروجی).", "Published in packs: on (Settings → Output).")
              : t(
                  "انتشار در بسته: خاموش. انتخاب‌ها در پروژه و پیش‌نویس ذخیره می‌شوند، ولی تا وقتی نسخهٔ اندرویدی که این بخش را می‌شناسد منتشر نشده، در lesson.json نوشته نمی‌شوند (تنظیمات ← خروجی).",
                  "Published in packs: off. The selection is saved in the project and the draft, but it is not written into lesson.json until an Android build that knows the field is out (Settings → Output).",
                )}
        </p>
      </Callout>

      {dangling > 0 ? (
        <Callout tone="warn" title={t(`${dangling} مورد به کارتی اشاره می‌کند که دیگر نیست`, `${dangling} entr(ies) point at a card that no longer exists`)}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              update((draft) => {
                pruneHighlights(draft);
              })
            }
          >
            {t("حذف موارد ناموجود", "Remove missing entries")}
          </Button>
        </Callout>
      ) : null}

      {HIGHLIGHT_KINDS.map((kind) => (
        <HighlightList key={kind} content={content} update={update} kind={kind} />
      ))}
    </div>
  );
}

function HighlightList({ content, update, kind }: { content: DraftContent; update: UpdateContent; kind: HighlightKind }): React.ReactElement {
  const { t } = useLang();
  const label = KIND_LABEL[kind];
  const limits = HIGHLIGHT_LIMITS[kind];
  const list = (content.highlights?.[kind] as HighlightEntry[] | undefined) ?? [];
  const ids = highlightIds(content, kind);
  const chosen = new Set(ids);
  const candidates = itemIds(content, kind).filter((id, index, all) => !chosen.has(id) && all.indexOf(id) === index);
  const [min, max] = limits.recommended;
  const boldIn = kind === "vocabulary" ? boldCounts(content) : null;
  const tone = ids.length > limits.max ? "bad" : ids.length > max || (ids.length < min && candidates.length > 0) ? "warn" : ids.length ? "ok" : "muted";

  return (
    <Section
      title={t(label.fa, label.en)}
      description={t(
        `پیشنهاد: ${min === 0 ? `تا ${max}` : `${min} تا ${max}`} ${label.unitFa} · حداکثر ${limits.max}`,
        `Recommended: ${min === 0 ? `up to ${max}` : `${min}–${max}`} ${label.unitEn} · at most ${limits.max}`,
      )}
      actions={
        <div className="row gap-sm">
          <Badge tone={tone}>
            {ids.length} / {limits.max}
          </Badge>
          <select
            className="input hl-add"
            value=""
            disabled={candidates.length === 0 || ids.length >= limits.max}
            onChange={(event) => {
              const id = event.target.value;
              if (id) update((draft) => void toggleHighlight(draft, kind, id));
            }}
          >
            <option value="">{t("+ افزودن…", "+ Add…")}</option>
            {candidates.map((id) => {
              const item = itemLabel(content, kind, id);
              return (
                <option key={id} value={id}>
                  {item ? `${item.main}${item.sub ? ` — ${item.sub}` : ""}` : id}
                </option>
              );
            })}
          </select>
        </div>
      }
    >
      {list.length === 0 ? (
        <p className="muted">{t("موردی انتخاب نشده است.", "Nothing selected.")}</p>
      ) : (
        <ol className="hl-list">
          {list.map((entry, index) => {
            const id = ids[index];
            const item = itemLabel(content, kind, id);
            return (
              <li key={`${id}-${index}`} className="hl-row">
                <div className="row between wrap gap-sm">
                  <div className="row gap-sm">
                    <span className="hl-pos">{index + 1}</span>
                    <strong>{item?.main ?? id}</strong>
                    {item?.sub ? <span className="muted tiny">{item.sub}</span> : null}
                    <Mono>{id}</Mono>
                    {item ? null : <Badge tone="bad">{t("کارت ناموجود", "missing card")}</Badge>}
                    {boldIn && item ? (
                      (boldIn.get(id) ?? 0) > 0 ? (
                        <Badge tone="info">{t(`پررنگ در لیریک: ${boldIn.get(id)} بار`, `bold in lyrics: ${boldIn.get(id)}×`)}</Badge>
                      ) : (
                        <Badge tone="warn">{t("در لیریک پیدا نشد (lexemeId توکن)", "not in the lyrics (token lexemeId)")}</Badge>
                      )
                    ) : null}
                  </div>
                  <div className="row gap-sm">
                    <Button size="sm" variant="ghost" disabled={index === 0} title={t("بالا", "Up")} onClick={() => update((draft) => moveHighlight(draft, kind, id, -1))}>
                      ↑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={index === list.length - 1}
                      title={t("پایین", "Down")}
                      onClick={() => update((draft) => moveHighlight(draft, kind, id, 1))}
                    >
                      ↓
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => update((draft) => void toggleHighlight(draft, kind, id))}>
                      {t("برداشتن", "Remove")}
                    </Button>
                  </div>
                </div>
                <div className="form-grid">
                  <TextInput
                    value={entry.reasonFa ?? ""}
                    dir="rtl"
                    placeholder={t("چرا مهم است؟ (فارسی، اختیاری)", "Why it matters (Persian, optional)")}
                    onChange={(value) => update((draft) => setHighlightReason(draft, kind, id, { reasonFa: value }))}
                  />
                  <TextInput
                    value={entry.reasonEn ?? ""}
                    dir="ltr"
                    placeholder={t("چرا مهم است؟ (انگلیسی، اختیاری)", "Why it matters (English, optional)")}
                    onChange={(value) => update((draft) => setHighlightReason(draft, kind, id, { reasonEn: value }))}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
