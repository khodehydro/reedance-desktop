# SENTENCES_NOTES_REPORT — Studio 1.0.74 (sentences & notes)

Scope: `reedance/en/01` (16 song drafts) + `reeview/Iyanu The War of Twin Princes/Iyanu The War of Twin Princes.reeview.json`, per `CONTENT_SENTENCES_NOTES_PROMPT_FA.md` (§5/§4/§6.2; supersedes the migration guide on conflict). Branch `arena/e0836162-reedance-doc`, base `dd955cf`. Commits: `content(en/01): sentences & notes (Studio1.0.74)` (16 JSONs) and `content(reeview): sentences & notes (Studio1.0.74)` (1 JSON).

## 1. Overview

- **209 `idioms` items** moved into `sentences` with judged kinds (never blind-idiom): `sentence` 62 · `expression` 76 · `phrasalVerb` 39 · `idiom` 32 · `slang` 0. The 50 pre-existing `sentences` items all received `kind: "sentence"` (they are full compositional sentences); 0 required reclassification to another kind.
- **`idioms` key deleted** from all 16 files (otherwise strict error `$.idioms: idioms is not a separate list any more`). **0 id collisions** → no `-idiom` suffixes, no ref fixes needed.
- **0 «ترجمهٔ کلمه‌به‌کلمه: …» prefixes** existed → `literalFa`/`literalEn` untouched; no etymology/artist/story text was sitting in `contextFa` of items (all209 contexts are usage contexts).
- **`notes` string → `authorNotes`** in all 16 files (operator note preserved verbatim, same position beside `generator`); new `notes` **array** placed after `sentences`.
- **Grammar cards:** 13 non-grammar cards converted to learner notes after the §5.3 test; 14 deleted (duplicated idiom `contextFa`, whole-song interpretation, or §4.4). 5 non-grammar-but-unique cards kept (§4). All 56 «نکتهٔ شعری» cards untouched.
- **51 new learner notes** authored (every one with `lineIds` incl. all chorus repeats, `titleEn`/`bodyEn`, §4.2/§4.5). Song notes = 13 converted + 51 new = **64**; every file ≥3 (min = 3).
- **`highlights.idioms` → `highlights.sentences`** (3 refs/file merged into the 2 existing, dedup, ≤8); **`voices links.idiomIds` → `sentenceIds`** (≤4); `grammarIds` repaired (converted card → `noteIds`, deleted card → removed).
- **Reeview (§6.2):** 27 card `idioms` merged into `sentences` with judged kinds and **authored `contextEn` for all 27** (none had one); 18 film-story notes deleted; 9 rewritten to pure language points; all 38 kept notes carry `titleEn` + `bodyEn`. `censorLog` absent (null) — nothing to rename.
- **Validation:** `16/16 draft(s) pass (strict)` with `--require-voices --baseline` (all `changedLines=0`); reeview `1/1 draft(s) pass (strict)`. Full outputs in §10.

## 2. Per-file table (songs)

| File | Idioms moved (by kind) | Sentences kind-set | Cards → notes | Cards deleted | New notes (by kind) | Total notes | lineSheets | Validation |
|---|---|---|---|---|---|---|---|---|
| A Year Without Rain | expression×6, idiom×1, phrasalVerb×2, sentence×11 | 3→sentence | 2 | 1 | colloquial×1, listening×1, pronunciation×1 | 5 | 100% | ✓ strict |
| Come & Get It | expression×7, idiom×1, sentence×6 | 3→sentence | 2 | 1 | colloquial×2 | 4 | 100% | ✓ strict |
| It Ain't Me (with Selena Gomez) | expression×2, idiom×4, phrasalVerb×3 | 3→sentence | 1 | 1 | colloquial×3, listening×1 | 5 | 98% | ✓ strict |
| Kill Em With Kindness | expression×4, idiom×4, phrasalVerb×3, sentence×1 | 4→sentence | 0 | 2 | colloquial×1, mistake×1, pronunciation×1 | 3 | 100% | ✓ strict |
| Let Me Get Me | expression×4, phrasalVerb×4 | 3→sentence | 0 | 3 | colloquial×2, pronunciation×1 | 3 | 100% | ✓ strict |
| Look At Her Now | expression×9, idiom×1, phrasalVerb×2, sentence×4 | 3→sentence | 0 | 0 | colloquial×1, listening×1, mistake×1 | 3 | 100% | ✓ strict |
| Lose You To Love Me | expression×1, idiom×6, phrasalVerb×4, sentence×5 | 3→sentence | 0 | 1 | colloquial×1, mistake×2, pronunciation×1 | 4 | 100% | ✓ strict |
| My Mind & Me | expression×7, idiom×1, phrasalVerb×3, sentence×5 | 3→sentence | 0 | 0 | colloquial×2, listening×1, pronunciation×1 | 4 | 100% | ✓ strict |
| Naturally | expression×3, idiom×3, phrasalVerb×1, sentence×5 | 4→sentence | 1 | 1 | listening×1, mistake×1, pronunciation×1 | 4 | 100% | ✓ strict |
| People You Know | expression×2, idiom×5, phrasalVerb×1, sentence×5 | 3→sentence | 0 | 2 | colloquial×2, listening×1, pronunciation×1 | 4 | 100% | ✓ strict |
| Rare | expression×8, phrasalVerb×2, sentence×6 | 3→sentence | 2 | 0 | listening×1, usage×1 | 4 | 98% | ✓ strict |
| Round & Round | expression×1, idiom×1, phrasalVerb×7, sentence×7 | 3→sentence | 1 | 1 | colloquial×3, listening×1 | 5 | 100% | ✓ strict |
| Selfish Love (with Selena Gomez) | expression×5, sentence×1 | 3→sentence | 2 | 0 | colloquial×2 | 4 | 96% | ✓ strict |
| Single Soon | expression×5, idiom×1, phrasalVerb×4, sentence×4 | 3→sentence | 1 | 0 | colloquial×3 | 4 | 100% | ✓ strict |
| Who Says | expression×8, idiom×4, phrasalVerb×1, sentence×2 | 3→sentence | 1 | 1 | colloquial×3, listening×1 | 5 | 98% | ✓ strict |
| Younger And Hotter Than Me | expression×4, phrasalVerb×2 | 3→sentence | 0 | 0 | colloquial×1, pronunciation×2 | 3 | 100% | ✓ strict |

Totals: **209 moved · 50 kind-set · 13 converted · 14 deleted · 51 new · 64 notes · sheets 96–100%** (target ≥80%).

Kind rubric: `phrasalVerb` = verb+particle, `idiom` = non-compositional, `expression` = fixed non-clause phrase, `sentence` = full compositional clause/imperative; judged edge overrides include `run dry`→idiom, `dark`→idiom, `soothe`→idiom, `lies-bullets`/`mouth-gun`→idiom, `fall-in-love`→expression, `caught-up`→expression, `wearing-down`→idiom (text "killing me softly"), `spectacle`→sentence, `live in the past`→sentence, `get-higher`→idiom, `make it`→idiom, `no matter what/cost`→expression, `come in`→phrasalVerb.

## 3. Grammar cards converted → notes (13)

| File | Card id | Card title | Card tag | → note kind |
|---|---|---|---|---|
| A Year Without Rain | `line-vocative-baby` | «Baby» و «Stick around me, baby» | نکتهٔ معنایی | usage |
| A Year Without Rain | `line-vocal-refrain` | «Ooh-ooh» و «Woah, woah» | نکتهٔ معنایی | listening |
| Come & Get It | `line-vocal-refrain` | «Na-na-na-na» و «اِی، اِی، اِی، اِی» | نکتهٔ معنایی | listening |
| Come & Get It | `meaning-attachment` | «addicted» و «the death of me» | نکتهٔ معنایی | usage |
| It Ain't Me (with Selena Gomez) | `neat` | «whiskey neat» و «The Bowery» | نکتهٔ معنایی | usage |
| Naturally | `line-vocative-baby` | «baby» در پایانِ سطرها | نکتهٔ معنایی | usage |
| Rare | `rare-value` | «rare» و «special» | نکتهٔ معنایی | usage |
| Rare | `line-vocative-baby` | Baby به‌عنوان خطاب | نکتهٔ معنایی | usage |
| Round & Round | `address-and-meaning` | «Boy» و «Love me, or love me not» | خطاب و معنا | usage |
| Selfish Love (with Selena Gomez) | `line-vocative-baby` | «Baby» در پایانِ بندِ اسپانیایی | نکتهٔ معنایی | usage |
| Selfish Love (with Selena Gomez) | `line-vocal-refrain` | «Yeah, yeah» و «Ayy» | نکتهٔ معنایی | listening |
| Single Soon | `high-maintenance` | «a little high / Maintenance» | معنای ترکیبی | listening |
| Who Says | `meaning-funny` | «funny» یعنی عجیب یا خنده‌دار؟ | معنا در بافت | usage |

Each conversion: body rewritten to the §4.5 shape (line → language fact with exact scope → short example), `titleEn` authored, `lineIds` = card lines filtered to main-language lines (SL Spanish lines dropped; vocal refrains additionally point at every pure-vocal line of the song). Non-language bits removed: IAM `The Bowery` sentence, SL Spanish examples, SL «تهیه‌کننده»/DJ Snake, R&R petal-game aside, C&G/AYWR interpretation framing.

## 4. Grammar cards deleted (14)

| File | Card id | Card title | Reason |
|---|---|---|---|
| A Year Without Rain | `meaning-water` | خشکی، باران و برگشتنِ زندگی | Whole-song image interpretation — line meaning belongs to translation, §4.4 |
| Come & Get It | `meaning-invitation` | «come and get it» یعنی چه؟ | Duplicates idiom `contextFa` (come-get, open-invitation) |
| It Ain't Me (with Selena Gomez) | `walk-dark` | «walk you through the dark side of the morning» | Duplicates idiom `contextFa` (guide, dark) |
| Kill Em With Kindness | `metaphor-kindness` | «Kill 'em with kindness» | Duplicates idiom `contextFa` (kill-with-kindness) |
| Kill Em With Kindness | `meaning-integrity` | «fall from grace» و «chasing our lies» | Duplicates idiom `contextFa` (fall-from-grace) |
| Let Me Get Me | `transform` | «turn it inside-out» | Duplicates idiom `contextFa` (heart) |
| Let Me Get Me | `images` | «like a prayer» و «dance floor therapy» | Whole-song image interpretation, §4.4 |
| Let Me Get Me | `free` | «it's for free» و «to be free» | Duplicates idiom `contextFa` (cost) |
| Naturally | `meaning-metaphors` | رعد و برق، جرقه و «force of nature» | Duplicates idiom `contextFa` (thunder-lightning, sparks-fly, force-nature) |
| People You Know | `meaning-water-fire` | آب، خشکی، آتش و خاکستر | Whole-song image interpretation, §4.4 |
| People You Know | `meaning-higher` | «I always wanna get higher» | Duplicates idiom `contextFa` (get-higher) |
| Round & Round | `round-metaphor` | «'Round and 'round» | Duplicates idiom `contextFa` (round-cycle) |
| Lose You To Love Me | `get-off-context` | «You got off on the hurting» | Duplicates idiom `contextFa` (pleasure-harm) |
| Who Says | `beauty-worth` | «worth it» و «the price of beauty» | Duplicates idiom `contextFa` (worth-it, price-beauty) |

Cards kept although non-grammar (unique educational point, not covered by any idiom item): `WS/line-encouraging-imperatives` (listen-to vs trust complementation), `SL/noun-groups`, `LMGM/connected`, `YAHM/metaphors`, `YAHM/head`. All «نکتهٔ شعری» cards untouched (56 in the files, unchanged count).

## 5. New learner notes (51)

Song note kinds after the pass: **colloquial 27 · listening 13 · usage 10 · pronunciation 9 · mistake 5 = 64** (includes the 13 converted cards: usage 9, listening 4). No `background`, no `culture`/`humor` invented for songs (none passed the §4.2 test there).

Content rules applied to every note: three-question test (educational · certain · from this text); §4.4 permanent bans (singer, song story, album/charts/awards/MV/label, history, etymology, stats, interpretation); §4.5 exact scope, no hedging (شاید/احتمالاً/ظاهراً — 0 hits), one point per note, bodyFa 2–4 short sentences in friendly Persian with «تو», titleEn/bodyEn mirror the same point, never citing foreign-language lines. Template used: «در آهنگ: «…». <fact + scope>. <example/what the learner does>.».

`lineIds` were computed by matching every main-language line (all chorus repeats included, e.g. SC `i'ma` → 6 lines, PYK dum-dum → 12 lines, WS na-na → 8 lines); foreign lines excluded. Per-file note counts: 3–5, all ≥3.

## 6. Highlights & voices

- `highlights.idioms` (3/file) merged into `highlights.sentences`, keeping `reasonFa`/`reasonEn`; every file now `10 vocabulary / 3 grammar / 5 sentences` (caps 12/5/8 ✓, sentences total ≤8 ✓).
- Every `sentenceId` reference validated against the merged sentence list; `grammarId` references repaired where the card was converted (→ that note's id in `links.noteIds`) or deleted (→ dropped, or replaced in `highlights.grammar` by an existing card not already highlighted).
- `voices boxes[].links.idiomIds` folded into `sentenceIds` (dedup, ≤4); every link id resolves to an existing sentence/note/grammar/lexeme (asserted per box).

## 7. Line sheets (§5.7)

| File | lineSheets | Remaining empty lines (documented, left empty) |
|---|---|---|
| A Year Without Rain | 100% | — |
| Come & Get It | 100% | — |
| It Ain't Me (with Selena Gomez) | 98% | line-49 «Ah-ooh» (single simple vocal line) |
| Kill Em With Kindness | 100% | — |
| Let Me Get Me | 100% | — |
| Look At Her Now | 100% | — |
| Lose You To Love Me | 100% | — |
| My Mind & Me | 100% | — |
| Naturally | 100% | — |
| People You Know | 100% | — |
| Rare | 98% | line-63 «Ah, ah» (single simple vocal line) |
| Round & Round | 100% | — |
| Selfish Love (with Selena Gomez) | 96% | line-36 «DJ Snake» (foreign name) |
| Single Soon | 100% | — |
| Who Says | 98% | line-2 «Hey» (vocal already covered by the na-na listening note) |
| Younger And Hotter Than Me | 100% | — |

All ≥96% (target ≥80%). No non-educational note was created to fill a line (§5.7).

## 8. Reeview (§6.2)

### 8.1 Idioms merged → sentences (27)

| Kind | Items |
|---|---|
| sentence (8) | `which is it?`, `Well said.`, `Why else?`, `Why can't it be both?`, `think for yourself`, `Are you with me?`, `live in the past`, `do my part` |
| expression (14) | `By the way, …`, `no matter what`, `Sore loser`, `pretty much`, `that's all`, `I'm with you`, `After all these years`, `no matter the cost`, `off limits`, `just so good`, `as your own`, `for all we know`, `the posture of your heart`, `In the words of …` |
| idiom (3) | `turn your world upside down`, `fight fire with ice`, `make it` |
| phrasalVerb (2) | `make up for`, `come in` |

All 27: key order `id,kind,text,translationFa,translationEn,contextFa,contextEn,lineId` (kind inserted after id), **`contextEn` authored for every one** (none existed), `lineId` kept and resolves to a card line. Cards without idioms received an empty `sentences: []` (key now present everywhere); `idioms` key removed from all 24 cards. `censorLog` is null in this file — no `removed.idioms` to rename.

### 8.2 Film-story notes deleted (18)

| Card | Note id | Note title | Reason |
|---|---|---|---|
| c-1 | `c-1-n-1` | بوجو کیست؟ | Character/plot lore (Dark Prince, notebook) — §6.2 |
| c-2 | `c-2-n-1` | اِلو و دیپ | Setting/plot of the film world — §6.2 |
| c-3 | `c-3-n-1` | the Deep یعنی «دیپ» | Film place-name lore — §6.2 |
| c-5 | `c-5-n-1` | مکتب برگ طلایی | Film lore (schools, Tree of Freedom) — §6.2 |
| c-5 | `c-5-n-2` | the corrupted animals | Film-world explanation — §6.2 |
| c-6 | `c-6-n-1` | Agoni و Yorubaland | Film lore/setting — §6.2 |
| c-7 | `c-7-n-1` | the corrupt | Film-world explanation — §6.2 |
| c-11 | `c-11-n-1` | آرزوی ملکه | Plot/character — §6.2 |
| c-12 | `c-12-n-1` | خاطرهٔ لاجا | Plot/character — §6.2 |
| c-13 | `c-13-n-1` | the first exile | Film lore — §6.2 |
| c-15 | `c-15-n-1` | معبد ممنوعه | Film lore — §6.2 |
| c-16 | `c-16-n-1` | غذای این صحنه | Scene description — §6.2 |
| c-16 | `c-16-n-2` | طعنهٔ آدورا | Character/tone interpretation — §6.2 + §4.4 |
| c-17 | `c-17-n-1` | ژنرال آکین | Character — §6.2 |
| c-18 | `c-18-n-1` | هیئت صلح | Plot/character — §6.2 |
| c-21 | `c-21-n-1` | الِتان | Character — §6.2 |
| c-22 | `c-22-n-1` | قله | Plot — §6.2 |
| c-23 | `c-23-n-1` | درخت آزادی و اِلِدا | Film lore — §6.2 |

Scene context stays where it belongs: the card `contextFa`. No `background` notes existed; none were created. Card `c-16` now has 0 notes (both were scene notes; the schema has no per-card minimum and no language point was invented).

### 8.3 Notes rewritten to language points (9)

| Note id | Change |
|---|---|
| `c-4-n-1` (humor) | Dropped the character name; explains the Well/I am agreement-joke mechanism |
| `c-7-n-2` (usage) | Dropped the character name; keeps the subtitle line-break reading skill |
| `c-8-n-1` (humor) | Title → «شوخیِ obligated»; no twin/character names; explains the must-wordplay |
| `c-9-n-2` (culture) | «در این انیمیشن» → «در این دیالوگ»; Oba=Yoruba word point kept |
| `c-12-n-2` (usage) | Dropped the character framing; keeps the either…or structure point |
| `c-13-n-2` (colloquial) | Dropped the character name; keeps the What is → What's reduction |
| `c-19-n-1` (usage) | «نویسنده» removed; the fire→ice swap is stated as a text-internal fact |
| `c-24-n-1` (usage) | «نویسنده» removed; posture→intention metaphor explained as language |
| `c-24-n-2` (usage) | Film-motif framing → false + noun collocation (false alarm, false hope) |

### 8.4 Note coverage

38 kept notes, kinds: listening 12 · usage 12 · colloquial 4 · mistake 4 · pronunciation 3 · humor 2 · culture 1 (the culture note is `Oba` = a Yoruba word in the dialogue, not film history). **All 38 carry `titleEn` + `bodyEn`** (22 already had bodyEn; 9 rewrites and 7 fills authored here — 16 bodyEn + 38 titleEn written in total across fills/rewrites). No hedging, no years, no stats, no artist/trivia words (asserted + reeview `notePolicyProblems` passed in strict mode).

## 9. Ambiguities (reported, not silently fixed)

1. **`Kill Em With Kindness` idiom `knock-it` text reads «knit it»** (in `reedance/en/01/Kill Em With Kindness/…`) — almost certainly a lyric typo in the source text. Text left unchanged (migration rule: `changedLines=0`, text edits are not part of this pass). Flagged for a separate lyrics fix. **Same class:** `Who Says` line-20 reads «they keep whitin' out the truth» — the reviewer flagged `whitin'` as a probable source-text typo (the `white-out` idiom sits in this file). The draft text is left unchanged (`changedLines=0`); the note `note-hurtin-g` only teaches final `-ing` dropping, which applies to the line as written either way.
2. **Remaining empty line sheets** (IAM-49, Rare-63, WS-2, SL-36) — deliberately left empty; §5.7 forbids inventing non-educational notes to fill lines.
3. **Question ids such as `idiom-help` (AYWR), `idiom-kindness`/`idiom-time` (KWK), `idiom-diamond`/`idiom-price`/`idiom-light` (WS)** are pre-existing **question** ids (skill «معنای اصطلاح»), not the old idioms list — kept unchanged. `grep '"idiom'` also hits these (see checklist).
4. **Kind judgments for borderline items** follow the rubric + edge list in §2 (e.g. `run dry`→idiom vs `no matter what`→expression); one item's kind may reasonably be argued differently but none is blind-`idiom`.
5. **SL `line-vocative-baby`**: the original card's lineIds included Spanish lines — the note keeps only main-language lines (English «Baby,» and repeats); Spanish lines stay foreign-excluded.

## 10. Validation output (full)

### 10.1 Songs — `validate:draft -- reedance/en/01 --strict --require-voices --baseline /tmp/baseline/en/01`

```
✓ reedance/en/01/A Year Without Rain/A Year Without Rain.rddraft.json  lines=52 foreignLines=0 vocabulary=103 grammar=24 sentences=23 notes=5 questions=44 practice=9L/3S/3lv/10e storyLines=48 storySongWords=100/103 (226 bold) lexemeCoverage=94% relatedWords=57 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:58 voiceChecks=8 baseline=A Year Without Rain.rddraft.json changedLines=0
✓ reedance/en/01/Come & Get It/Come & Get It.rddraft.json  lines=62 foreignLines=3 vocabulary=77 grammar=22 sentences=17 notes=4 questions=41 practice=9L/3S/3lv/10e storyLines=40 storySongWords=62/77 (171 bold) lexemeCoverage=90% relatedWords=54 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:59 voiceChecks=8 baseline=Come & Get It.rddraft.json changedLines=0
✓ reedance/en/01/It Ain't Me (with Selena Gomez)/It Ain't Me (with Selena Gomez).rddraft.json  lines=58 foreignLines=0 vocabulary=71 grammar=18 sentences=12 notes=5 questions=34 practice=9L/3S/3lv/10e storyLines=41 storySongWords=48/71 (121 bold) lexemeCoverage=95% relatedWords=29 lineSheets=98% highlights=10w/3g/5s voices=4 box(es) ~6:42 voiceChecks=8 baseline=It Ain't Me (with Selena Gomez).rddraft.json changedLines=0
✓ reedance/en/01/Kill Em With Kindness/Kill Em With Kindness.rddraft.json  lines=44 foreignLines=0 vocabulary=60 grammar=20 sentences=16 notes=3 questions=41 practice=9L/3S/3lv/10e storyLines=40 storySongWords=55/60 (139 bold) lexemeCoverage=100% relatedWords=39 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:54 voiceChecks=8 baseline=Kill Em With Kindness.rddraft.json changedLines=0
✓ reedance/en/01/Let Me Get Me/Let Me Get Me.rddraft.json  lines=39 foreignLines=0 vocabulary=78 grammar=16 sentences=11 notes=3 questions=32 practice=9L/3S/3lv/10e storyLines=45 storySongWords=65/78 (148 bold) lexemeCoverage=95% relatedWords=36 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:52 voiceChecks=8 baseline=Let Me Get Me.rddraft.json changedLines=0
✓ reedance/en/01/Look At Her Now/Look At Her Now.rddraft.json  lines=63 foreignLines=0 vocabulary=90 grammar=30 sentences=19 notes=3 questions=40 practice=9L/3S/3lv/10e storyLines=48 storySongWords=82/90 (235 bold) lexemeCoverage=92% relatedWords=58 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:21 voiceChecks=8 baseline=Look At Her Now.rddraft.json changedLines=0
✓ reedance/en/01/Lose You To Love Me/Lose You To Love Me.rddraft.json  lines=63 foreignLines=0 vocabulary=79 grammar=25 sentences=19 notes=4 questions=38 practice=9L/3S/3lv/10e storyLines=48 storySongWords=66/79 (141 bold) lexemeCoverage=100% relatedWords=61 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:35 voiceChecks=8 synced=63/63 baseline=Lose You To Love Me.rddraft.json changedLines=0
✓ reedance/en/01/My Mind & Me/My Mind & Me.rddraft.json  lines=32 foreignLines=0 vocabulary=90 grammar=25 sentences=19 notes=4 questions=42 practice=9L/3S/3lv/10e storyLines=48 storySongWords=74/90 (215 bold) lexemeCoverage=95% relatedWords=55 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:42 voiceChecks=8 synced=26/32 baseline=My Mind & Me.rddraft.json changedLines=0
✓ reedance/en/01/Naturally/Naturally.rddraft.json  lines=48 foreignLines=0 vocabulary=62 grammar=18 sentences=16 notes=4 questions=38 practice=9L/3S/3lv/10e storyLines=40 storySongWords=58/62 (153 bold) lexemeCoverage=99% relatedWords=30 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:43 voiceChecks=8 synced=46/48 baseline=Naturally.rddraft.json changedLines=0
✓ reedance/en/01/People You Know/People You Know.rddraft.json  lines=60 foreignLines=0 vocabulary=61 grammar=21 sentences=16 notes=4 questions=39 practice=9L/3S/3lv/10e storyLines=40 storySongWords=55/61 (142 bold) lexemeCoverage=92% relatedWords=34 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:31 voiceChecks=8 synced=46/60 baseline=People You Know.rddraft.json changedLines=0
✓ reedance/en/01/Rare/Rare.rddraft.json  lines=64 foreignLines=0 vocabulary=78 grammar=24 sentences=19 notes=4 questions=44 practice=9L/3S/3lv/10e storyLines=48 storySongWords=60/78 (177 bold) lexemeCoverage=97% relatedWords=52 lineSheets=98% highlights=10w/3g/5s voices=5 box(es) ~8:58 voiceChecks=11 synced=57/64 baseline=Rare.rddraft.json changedLines=0
✓ reedance/en/01/Round & Round/Round & Round.rddraft.json  lines=63 foreignLines=0 vocabulary=87 grammar=25 sentences=19 notes=5 questions=45 practice=9L/3S/3lv/10e storyLines=48 storySongWords=75/87 (202 bold) lexemeCoverage=98% relatedWords=54 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:20 voiceChecks=8 synced=58/63 baseline=Round & Round.rddraft.json changedLines=0
✓ reedance/en/01/Selfish Love (with Selena Gomez)/Selfish Love (with Selena Gomez).rddraft.json  lines=38 foreignLines=14 vocabulary=35 grammar=14 sentences=9 notes=4 questions=30 practice=9L/3S/3lv/9e storyLines=40 storySongWords=30/35 (69 bold) lexemeCoverage=89% relatedWords=17 lineSheets=96% highlights=10w/3g/5s voices=4 box(es) ~6:47 voiceChecks=8 synced=35/38 baseline=Selfish Love (with Selena Gomez).rddraft.json changedLines=0
✓ reedance/en/01/Single Soon/Single Soon.rddraft.json  lines=62 foreignLines=0 vocabulary=79 grammar=24 sentences=17 notes=4 questions=41 practice=9L/3S/3lv/10e storyLines=48 storySongWords=73/79 (212 bold) lexemeCoverage=99% relatedWords=38 lineSheets=100% highlights=10w/3g/5s voices=5 box(es) ~9:22 voiceChecks=10 synced=41/62 baseline=Single Soon.rddraft.json changedLines=0
✓ reedance/en/01/Who Says/Who Says.rddraft.json  lines=58 foreignLines=0 vocabulary=88 grammar=22 sentences=18 notes=5 questions=40 practice=9L/3S/3lv/10e storyLines=48 storySongWords=76/88 (218 bold) lexemeCoverage=94% relatedWords=52 lineSheets=98% highlights=10w/3g/5s voices=4 box(es) ~6:29 voiceChecks=8 synced=56/58 baseline=Who Says.rddraft.json changedLines=0
✓ reedance/en/01/Younger And Hotter Than Me/Younger And Hotter Than Me.rddraft.json  lines=31 foreignLines=0 vocabulary=74 grammar=19 sentences=9 notes=3 questions=33 practice=9L/3S/3lv/10e storyLines=41 storySongWords=60/74 (167 bold) lexemeCoverage=99% relatedWords=27 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:36 voiceChecks=8 synced=26/31 baseline=Younger And Hotter Than Me.rddraft.json changedLines=0

16/16 draft(s) pass (strict).
```

### 10.2 Reeview — `validate:draft -- reeview --strict`

```
✓ reeview/Iyanu The War of Twin Princes/Iyanu The War of Twin Princes.reeview.json  contentType=reeview cards=24 lines=92 clipTime=7:08 estPack=~86 MB span=1:46.143–45:05.943 words=103 questions=72

1/1 draft(s) pass (strict).
```

## 11. §9 checklist

- [x] `grep '"idiom'` over `reedance/en/01` hits only `"kind": "idiom"` (32 sentence items) **plus** the6 pre-existing question ids `idiom-*` documented in §9.3 — no `highlights.idioms`, no `idiomId`/`idiomIds` keys remain (structural asserts passed on all 16 files).
- [x] Kinds are not blind-idiom: rubric + judged edge list applied to all 209 items (§2); 32 kept `idiom` deliberately.
- [x] Poetic cards remain: 56 «نکتهٔ شعری» cards, count unchanged.
- [x] ≥3 notes per file with `titleFa`/`titleEn`/`bodyFa`/`bodyEn` + `lineIds` (1–50, song order, all chorus repeats): min = 3; asserted per note by the patch script.
- [x] No `background` kind, no artist names, no history/album/charts/awards/MV/label/writers, no years, no percentages in any note: `background` grep empty; TRIVIA/YEAR/STAT/artist regexes asserted per note (0 hits) and reeview `notePolicyProblems` passed in strict mode.
- [x] No hedging (شاید/احتمالاً/ظاهراً) in any note title/body: 0 hits (song + reeview).
- [x] `authorNotes` holds the operator note: original string preserved verbatim in all 16 files.
- [x] `highlights.sentences` ≤8 refs (5/file), every ref valid; voices `sentenceIds` ≤4 and valid; no `idiomIds`.
- [x] Strict + baseline pass: `16/16 draft(s) pass (strict)` with `changedLines=0` everywhere; reeview `1/1 … pass (strict)` (§10).

## 12. Post-review corrections (2026-12-07)

A reviewer pass found three scientifically wrong notes and one missed film reference. All four fixed on this branch; both validators re-run green afterwards (`16/16` + `1/1`, `changedLines=0` unchanged):

| File | Note | Was (wrong) | Now (correct) |
|---|---|---|---|
| Kill Em With Kindness | `note-kill-linking` | «d و tِ پایانِ kill نرم می‌شود» / "the final t softens" — `kill` ends in **l**, has no d/t | Final **l** of `kill` links into `’em`: «کیلِم» as one unit / "the final l of kill carries into ’em" |
| Lose You To Love Me | `note-wed-mistake` | title+body claimed `We'd` = **had** (and "look at always") | `We'd` = **would** here (bare `go` after `always`); the next verb decides: would + bare form vs had + past participle (`We'd always gone`) |
| Selfish Love (with Selena Gomez) | `note-youre-sound` | reduction given as «چِر» | `you're` /jʊər/ reduces unstressed to «یِر» ("yir"); only the initial y is heard, no stress |
| Reeview | `c-11-n-3` | «در این **فیلم** شکل اول گفته می‌شود» | «در این **دیالوگ** شکل اول گفته می‌شود» (matches the §8.3 pattern) |

Acknowledged from the same review, **not** changed (within scope/law):
- Repeated boilerplate notes across songs (wanna/’cause/-in'/’em) — legal (different lines/scopes) but thin; a future pass may personalize them.
- `note-she-mistake` in Look At Her Now carries `lineIds` = 38 lines — schema-legal (≤50) but broad; kept because the he/she distinction applies to every such line.
- Borderline kinds (e.g. `Naturally/thunder-lightning` → idiom) — rubric judgments, listed as arguable in §9.4.
- Source-text typos `knit it` / `whitin'` — flagged in §9.1, texts untouched (`changedLines=0`).

## 13. Re-audit against CONTENT_SENTENCES_NOTES_PROMPT_FA.md (Studio 1.0.75)

Re-audited the current content after the prompt link was supplied. The governing prompt is the 1.0.75 version at `https://github.com/khodehydro/reedance-desktop/blob/arena/0bd4efcc-reedance-desktop/docs/prompts/CONTENT_SENTENCES_NOTES_PROMPT_FA.md`.

- **Songs:** 16 JSON files, 259 `sentences` cards and 64 learner notes. All songs have at least 3 notes; each note has the required ID/kind/Fa+En title/body fields. Current note kinds are `colloquial`, `listening`, `usage`, `pronunciation`, and `mistake`; no `background`.
- **Sentence audit:** every `sentences` item has an allowed judged `kind`, both contexts are present, and every non-`sentence` item has `lineId`. No separate `idioms` list was found.
- **Note audit:** optional `lineIds` are present on all 64 notes and resolve to lyric lines. Automated scan found no unsupported kind, missing required bilingual field, unresolved line reference, listed trivia/date/percentage/hedging red flag, or prohibited `background`.
- **Studio 1.0.75 strict check:** all 16 drafts passed `--strict --require-voices` in a `/tmp` audit copy (`16/16`). For that copy only, a temporary `.story.txt` was synthesized from each JSON's `story.title` and `story.pages[].lines[].text`; no sidecars were added back to the repository. Reeview passed directly: `1/1 draft(s) pass (strict)` (24 cards, 38 notes).
- **Repository/validator discrepancy:** running the song validator directly on the repository still reports the missing `.story.txt` sidecar for each draft. This repo intentionally omits those files per the owner's request; the current Studio 1.0.75 validator still requires them. The temporary-copy result checks the JSON content, but it does not make the direct-repository invocation pass.
- **Guide sync:** `CONTENT_AGENT_GUIDE_FA.md` now points to the 1.0.75 prompt as the governing content source. It also reflects that `lineIds` on notes are optional (if present, they must be evidence-linked and ordered) and documents the temporary-copy workaround for the validator's sidecar requirement.

Audit counts above can be reproduced by enumerating `reedance/en/01/*/*.rddraft.json` and `reeview/*/*.reeview.json`; the full strict validator output for songs was captured in `/tmp/song-audit.log` during this audit.
