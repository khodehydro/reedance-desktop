---
name: reedance-content-voice
description: House style for Reedance song content (English songs → Persian lessons). Use when writing or revising translationFa/translationEn of lyric lines, grammar/idiom/sentence notes, takeaways, checks, highlights or story text. Enforces two hard rules — colloquial, song-appropriate Persian (never machine-flat) and quoting the actual line verbatim instead of pointing at "line 12".
---

# Reedance content voice

Two rules override everything else in this repo. If a note or a translation
breaks them, the note is wrong even when it is grammatically correct.

> This skill governs **voice only**. For the whole job — filtering, line
> cleaning, tokens, vocabulary, tables, grammar, questions, highlights, story,
> sync, schema, validation and commit — read
> `reedance/en/01/DRAFT_GENERATION_GUIDE_FA.md` first.
>
> Translation itself is a two-step job with its own prompts:
> `other/docs/prompts/LYRIC_TRANSLATION_PROMPT_FA.md` (translate) then
> `other/docs/prompts/LYRIC_TRANSLATION_REVIEW_PROMPT_FA.md` (audit and fix). Never
> ship a line that skipped the review step.

## Rule 1 — the Persian is the way the song *feels*, not the way a machine parses it

Each song has a mood; the Persian has to sit inside it. A sad, slow song
(*Lose You To Love Me*, *My Mind & Me*) is quieter colloquial — the kind of
sentence you say under your breath. A cheeky, fast song (*Single Soon*,
*Look At Her Now*, *Selfish Love*) is looser: more شکسته and more attitude.

**Sentence-final آواز (fillers, ad-libs, backing vocals) are not meaning.**
`Oh`, `yeah`, `Ah-ha`, `Mmm`, `na-na-na`, `Whoa` — in Persian they become what a
singer actually mouths: «آره»، «اِه»، «آخ»، «هوم»، «نَه نَه»، and often they can
be dropped entirely when the line still makes sense. Never write
«آواهای آه، آه» or «آوای آها» — that is a linguist's note, not a lyric.
Never write «هم‌خوانی: چی؟» for a `What?` ad-lib; write «چی؟» and move on.

Banned register (all of these scream machine translation):

| ❌ Don't write | ✅ Write |
| --- | --- |
| لازم نیست نگران باشی؛ این دعوت برایت باز است | نگران نباش، درش همیشه بازه |
| قرار است یک عمر دوستت داشته باشم | یه عمر دوستت دارم |
| به‌اندازهٔ کافی از تو دریافت نمی‌کنم | از تو به‌قدر کافی نمی‌گیرم / کم برام می‌ذاری |
| و باعث شود خودم را خاص و ارزشمند احساس کنم | تا حس کنم یه چیز خاصم |
| درحالی‌که بدنم احساسم را نشان می‌دهد | ذهنم آرومه، تنم داره می‌رقصه |
| نمی‌دانستی پیدا کردنِ کسی مثل من دشوار است؟ | نمی‌دونستی پیدا کردنم سخته؟ |
| همیشه آنجا و کنارت هستم | من همیشه هستم |
| مجبورم نکن همهٔ دلیل‌های ماندن با تو را بشمارم | مجبورم نکن همهٔ دلیل‌های موندن با تو رو بشمرم |

Also:
- No `؛` as a crutch, no `می‌باشد`, no `گردید`, no `خواهم داشت`, no «لازم است که».
- Contractions always: نمی‌خوام، برام، باهات، چیه، آخه، مگه، یه، می‌تونم، نمی‌ذارم.
- Keep the English line's *job*: a question stays a question, a fragment stays a
  fragment. Do not upgrade a fragment into a full sentence.
- Keep `translationEn` plain and modern too — it is the bridge for a learner, not
  a glosses column. "You have been emotionally distant from me lately." is fine;
  "I do not even want to call you my dear." is not (too stiff for `baby`).
- **Never change `text`.** Tokens, bolds and `lineSheets` hang off it. Only
  `translationFa` / `translationEn` may change.

## Rule 2 — quote the line, don't point at it

Notes must show the English words *exactly as they appear in `lyrics[].text`*,
inside «…», then explain. Never `line-12`, `line 12`, `خط ۱۲`, «سطر ۹», or
«در خط یازدهم».

* Wrong: «فعل can در خط ۳ پرسشی است و در line-10 منفی.»
* Right: «در «Can you feel me when I think about you?» پرسش با جابه‌جاییِ can ساخته شده؛ در «Can't help it, I'm in love» همان can منفی شده است.»

Rules for quoting:
- Copy character-for-character from `text`, including `’`, `'`, `…`, lowercase.
- One quote = one example. If a note compares two lines, quote both, in the order
  they are taught.
- The quote goes inside Persian text with «…»; inside `bodyEn` use “…”.
- A note with no verbatim quote is incomplete. Exceptions: a note purely about a
  table, a pronunciation point, or a concept with no lyric example (then say so
  in one clause: «در این آهنگ نمونه‌ای ندارد»).
- `titleFa` / `titleEn` should also be built from the quoted line where possible
  (e.g. `titleFa: «us» در «Saw us gettin' older»`), not from a line number.

## How to rewrite a batch (mechanical, so 800+ lines stay consistent)

1. Write a JSON patch file: `{ "<Song Title>": { "translationFa": {"line-2": "…"},
   "translationEn": {"line-2": "…"}, "notes": {"pronouns": {"bodyFa": "…",
   "bodyEn": "…", "titleFa": "…", "titleEn": "…"}} } }`. `notes` is the patch
   key for a card id in `grammar[]`, `idioms[]` **or** `sentences[]` (the script
   looks the id up in all three); per-section allowed fields are in
   `reedance/en/01/DRAFT_GENERATION_GUIDE_FA.md` §۱۵-۲.
2. Apply with `python3 other/scripts/apply-text-patch.py reedance/en/01 patch.json --dry-run`
   first, then without `--dry-run`. The script refuses to touch `text`, `tokens`,
   ids or any other key.
3. Re-check: `node --import tsx other/scripts/validate-draft.ts reedance/en/01 --strict --baseline <baseline>`
   and confirm `changedLines=0` (no lyric text changed) and that no note text
   still matches `line-\d+|خطِ?\s*\d+|سطرِ?\s*\d+`.

## Idiom and sentence items have a narrower shape

`idioms[]` and `sentences[]` allow only `id`, `text`, `translationFa`,
`translationEn`, `contextFa`, `contextEn`, `lineId`. They do **not** take
`titleFa`/`bodyFa`/`bodyEn` — those belong to `grammar[]`. Putting note prose on
an idiom item fails the Studio schema validator while the text patch still
"applies", so always run the validator after a batch.

## Vocalizations are written, not described

`ooh`, `oh`, `ah`, `na`, `mm`, `woah`, `yeah`, `da-dum`, `ha`, `hey` stay sounds in
Persian. Write «اووه»، «اوه»، «آه»، «نا-نا-نا-نا»، «مم»، «وای»، «آره» — with a hyphen
between syllables, never a ZWNJ. Never «آوای کشیدهٔ اوه» or «آوای ریتمیک نا».
`translationEn` follows: “Ooh.”, not “Ooh, a sung vocalization.” Full table in
`reedance/en/01/DRAFT_GENERATION_GUIDE_FA.md` §۷-۱-الف.

And never ship the old template:

> ترجمهٔ کلمه‌به‌کلمه: «…»؛ اما در زبان محاوره به معنی «…» به کار می‌رود، چون …

It is a gloss column, not a teacher. Write the same thing the way a person
explains it, opening on the line itself:

> در «I got no regrets» عبارت have no regrets یعنی از کاری پشیمان نبودن. در گفتار got جای have می‌نشیند.

## Sanity passes before shipping

- Read every `translationFa` out loud. If a person would not say it to a friend,
  rewrite it.
- Search the drafts for: `؛`, `آواهای`, `آوای`, `هم‌خوانی:`, `می‌باشد`, `لازم است`,
  `قرار است`, `دریافت می‌کنم`, `خواهم`, `می‌گردد`. Each hit is a rewrite.
- Search the notes for `line-` and `خط` / `سطر`. Each hit means Rule 2 was missed.
- Keep Persian and English bodies saying the same thing — one is not a summary of
  the other.
