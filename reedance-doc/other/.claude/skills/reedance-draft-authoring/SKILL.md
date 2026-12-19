---
name: reedance-draft-authoring
description: End-to-end pipeline for turning a raw Reedance lyric file into a Studio-ready lesson draft (<Song>.rddraft.json + <Song>.story.txt) in drafts/<lang>/<NN>/. Covers the content filter, line splitting and tokenising, translations, vocabulary and conjugation tables, grammar/idiom/sentence cards, questions, highlights, story, lyric sync, JSON shape, the validator and commit routine. Use whenever a new song draft is requested or an existing one must be regenerated or migrated.
---

# Reedance draft authoring

The full, maintained guide is **`reedance/en/01/DRAFT_GENERATION_GUIDE_FA.md`**
(Persian, ~870 lines, 21 sections). Read it before starting a draft; this file
is only the entry point and the short list of things that bite.

## Order of work

1. Read `other/drafts/en/01/REPORT.md` — the song may already be built or rejected.
2. Run the content filter **for the whole song** (§۴). No per-line censoring.
3. Clean + split lines, then tokenise. `text` is frozen from here on.
4. Translations — **two passes**: `other/docs/prompts/LYRIC_TRANSLATION_PROMPT_FA.md`
   to translate, then `other/docs/prompts/LYRIC_TRANSLATION_REVIEW_PROMPT_FA.md` to
   audit and fix. Apply line text with `other/scripts/apply-text-patch.py`, never by
   rewriting the file. Then vocabulary, conjugation tables, grammar/idioms/sentences.
5. Questions, highlights (by `HIGHLIGHT_PRINCIPLES_FA.md` only), story + `.story.txt`.
6. `sync` last, and only from trustworthy timing data.
7. Validate, then commit. Never commit a draft with a failing/broken file.

## Hard limits (validate-draft 1.0.44, `--strict`)

- line/word coverage for `lexemeId` ≥ 85 %; synonyms/antonyms ≥ 70 % for
  adjectives/adverbs/verbs; a conjugation table for every verb.
- questions ≥ 12 (aim 15+); story ≥ 25 lines and a matching `.story.txt`;
  grammar `lineIds` and idiom `lineId` on the line-learning sheet ≥ 80 %.
- highlights: vocabulary ≤ 12 (≥ 5), grammar ≤ 5 (≥ 1), idioms/sentences ≤ 5,
  each with `reasonFa` + `reasonEn`; highlighted words must be heard in a lyric
  token and must not be an article/interjection/proper noun.
- file ≤ 4 MiB, no BOM, `additionalProperties:false` everywhere, tokens must
  rebuild `text` exactly.

## Validate

```bash
node --import tsx other/scripts/validate-draft.ts "/abs/reedance/en/01" --strict
```

Expect `N/N draft(s) pass (strict)`; `changedLines=0` for text-only work.
`python3 other/scripts/apply-text-patch.py reedance/en/01 patch.json --dry-run` first
when changing translation/note text — it refuses structural keys by design.

## Traps (all of these actually happened)

- A conjugation table titled "present simple" while its rows are gerund or past
  forms. Classify the *sung* form first, then quote only matching lines.
- `idioms[]`/`sentences[]` take `id,text,translationFa,translationEn,contextFa,
  contextEn,lineId` — no `titleFa`/`bodyFa`.
- `sync` and `highlights` are not in the root `draft.schema.json`; they arrive
  through fragment merges. A plain JSON-Schema check alone rejects valid drafts.
- No timing anywhere except `lyrics[].sync`; `story` must not carry `startMs`.
- Persian notes quote the line verbatim — never "line 12" (see the
  `reedance-content-voice` skill).
