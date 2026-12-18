# Reedance Studio (Windows content app)

Electron desktop application for the Reedance content pipeline. It takes a
**content-only** `*.rddraft.json`, lets the operator choose the audio locally,
syncs every lyric line on a waveform timeline, enforces a human review and the
rights checklist, and finally writes an encrypted, versioned `.rdpack` bundle
(the pack alone plus a readable cover next to it — songs since 1.0.28, ReeTalk
since 1.0.34; the version lives inside the pack) — based on
[`WINDOWS_AGENT.md`](https://github.com/khodehydro/reedance/blob/arena/e6a6294d-reedance/docs/architecture/WINDOWS_AGENT.md)
and [`PACKAGE_V1.md`](https://github.com/khodehydro/reedance/blob/arena/e6a6294d-reedance/docs/architecture/PACKAGE_V1.md).

Supported target languages: **en**, **es**, **ko**, **tr**, **de**, **fr** and
**ru** (`SUPPORTED_LANGUAGES` in `src/shared/types.ts`; `contracts/lesson.schema.json`
lists the same seven codes and is the copy Android vendors byte-identically).
Turkish ships in Android since 0.1.1. **German, French and Russian (1.0.17)** are
importable, editable, auto-syncable and exportable today, but Android 0.1.3 still
pins en/es/ko/tr, so those projects carry a warning until the Android update
described in [`docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md`](docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md)
is released. Older vendored contract copies are still widened in memory
(`src/main/validation.ts`).

Alongside song lessons the studio imports **ReeTalk** dialogues
(`*.reetalkdraft.json`, `contentType: "reetalk"`): a two-speaker conversation
with its learning blocks, timed against the operator's own recorded audio. A
ReeTalk pack is deliberately different — `dialogue.json + audio`, plus the
cover when one is selected (optional since 1.0.24; like every cover it ships byte-for-byte — never resized or recompressed), a `catalog.json` record keyed by `dialogueId`,
and no-overlap timing rules where a recorded turn end is kept as a silence gap
and a missing end falls back to the next turn's start (last turn: the audio
duration). ReeTalk content is fully editable after import (Dialogue & turns,
Learning & questions tabs); the dialogue id, language and speaker ids stay
fixed. A dialogue needs
**8–120 turns with at least 4 per speaker** (lowered from the proposal's 10 / 5
so the authored `reetalk-docs` scenarios — eight turns, four per speaker —
import unchanged; the Android validator must accept the same floor). Draft
files may keep a plain `.json` name.

**Replace JSON** (songs and ReeTalk) swaps in an updated draft for the same
`songId`/`dialogueId` and language, like replacing the audio: media and the
timings of surviving lines are kept, changed lines lose their review, the
approval is cleared and the next export gets a new version code.

**Per-line language** — a lyric line sung in another language carries
`language` (Android `lesson.schema.json`, published only when it differs from
the song language), shows a language badge and is **never taught** (no token
lexemes, no card or question may link to it; enforced by validation).
**Card audio** — every word / grammar / phrase / sentence / question card has a
▶ that plays its linked lines or turns from the earliest start to the latest
end; ReeTalk cards gain optional `evidenceTurnIds`. Contract for Android:
[`docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md`](docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md).
**Story narration sync (1.0.15)** — once a story audio is added, every story
line is synced line by line on the same CapCut-style timeline (Story ›
*Sync with audio*); the export is gated until the whole story is timed, each
story line ships `startMs`/`endMs`, and the simulator's story reader highlights
the line being read and turns the page by itself. Contract for Android:
[`docs/interop/STORY_AUDIO_SYNC_FA.md`](docs/interop/STORY_AUDIO_SYNC_FA.md),
agent prompt: [`docs/prompts/ANDROID_STORY_SYNC_PROMPT_FA.md`](docs/prompts/ANDROID_STORY_SYNC_PROMPT_FA.md).
**Automatic story sync (1.0.16)** — *Auto-sync with AI* on the story timeline
runs Whisper large-v3 locally (pinned whisper.cpp build shipped in the
installer; the 3.1 GB model is downloaded once, resumable and SHA-256
verified), aligns the known story text to the recognised words and snaps every
boundary to the pause in the waveform; doubtful lines are flagged yellow for a
quick listen. Real-engine check: `.github/workflows/autosync-e2e.yml` — on a
40-line, 2 min 43 s English narration with known word boundaries, large-v3
matched 100 % of the lines and put every line start within 100 ms of the true
voice onset (median 9 ms, max 85 ms; Whisper alone: median 95 ms, max 1.26 s);
4-thread CI runner: 230 s with the BLAS build (shipped), 139 s with turbo.
**Automatic ReeTalk dialogue sync (1.0.18)** — the same button on the ReeTalk
timeline syncs every turn against the dialogue audio. Dialogue mode ends each
turn at its own speaker's voice offset (+220 ms), never at the reply, so
playing a turn never plays the other speaker; cuts that miss the words Whisper
heard are flagged (`off-voice`). Real-engine check with **two SAPI voices**
(female/male), 30 turns incl. one-word replies: 30/30 starts within 100 ms
(median 5 ms, max 35 ms) and 30/30 ends within 100 ms (median 11 ms, max
17 ms), none reaching into the reply; story results unchanged (40/40).

**Drag & drop (1.0.19)** — audio, covers, story audio and drafts can be
dropped onto their zones (validated again in the main process); every file
dialog reopens in the last folder used for that kind of file.

**Gemini voice generation (1.0.20)** — with the operator's own Google AI
Studio API key (Settings → *Gemini voice generation*, encrypted with Windows
DPAPI, plus a *Test connection* button that spends no quota) one click voices a
ReeTalk dialogue or a song story with `gemini-3.8-flash-tts` (or Flash-Lite).
Three male and three female prebuilt voices are cast automatically by speaker
gender (stable per project, never the same voice twice). *All at once* is one
multi-speaker request (then Whisper auto-sync); *Line by line* generates each
turn/line and writes exact timings immediately. Output is always **MP3 128
kbps** (pure-JS LAME encoder) imported straight into the project; finished
clips are cached so a rate limit or a retry never spends quota twice. A
*Convert WAV to MP3* button shrinks existing WAV audio and keeps its timings.

**Ten API keys with automatic switching (1.0.21)** — Settings holds up to ten
optional key slots (each encrypted, each with its own *Test*, plus *Test all
keys*). The key that worked last is used first; when its daily quota runs out
(Google's `PerDay` quota violation) the next filled slot takes over in the same
run and the used-up key is set aside until midnight Pacific, when free-tier
quotas reset. A per-minute rate limit also moves to the next key at once
instead of waiting; rejected keys are skipped until replaced. Note that Google
quotas are per Cloud project, so keys must come from different projects.

**Unlimited keys, two kinds, and Gemini cover images (1.0.22)** — the fixed ten
slots are gone: each list holds **any number of keys** (paste one or many, one
per line; numbered by position; existing 1.0.21 keys carry over). There are two
separate lists with separate quota state: **speech keys** (TTS, free tier) and
**image keys** for ReeTalk covers. The ReeTalk *Overview* gets **Generate cover
with Gemini**: the free text model `gemini-3.8-flash` reads the dialogue and
writes the *Scene* (only the two speakers, a venue only when the dialogue
establishes one, people merely discussed never drawn; editable), the fixed
house-style prompt (angular gouache / cel-shading, bold ink, no text, 5:3, no
speech bubbles) is sent to `gemini-nano-banana-2.1` (or Flash-Lite Image /
3 Pro Image, 1K or 2K), the 16:9 result is cut to an exact **5:3 JPEG**
(2560×1536 at 2K) and shown first — *Use as cover* attaches it, *Generate
another* keeps earlier candidates selectable. Gemini image models **have no free
tier**: an image key's project needs billing (≈ $0.034 per 1K image, $0.050
per 2K); a key answering "limit: 0" is reported as *billing off* and the next
key is tried.

**Generated images live in the package folder (1.0.23)** — every Gemini cover
is saved straight into the dialogue's package folder next to the packs:
`<archive>/<lang>/<dialogueId>/generated-covers/cover-YYYYMMDD-HHMMSS-<id>.jpg`
(all kept), and a readable `cover.jpg|png|webp` is written next to the
`.rdpack` files whenever a cover is applied and on every ReeTalk export (no
`latest.json`/`manifests/` since 1.0.34). The dialog shows the saved file with *Show in folder*.
1.0.22 candidates in the studio folder can still be applied.

**The cover is optional in ReeTalk packs (1.0.24)** — the Android app will
show catalog image links before download, so a dialogue no longer needs a
cover to export. Without one the pack is `dialogue.json + audio` and
`dialogue.json` has no `media.cover`; with one, nothing changes (cover inside
the pack, `cover.jpg` next to it). **Compatibility:** Android **0.1.5**
(`reedance-android` commit `8c97941`) installs cover-less ReeTalk packs and
shows the catalog `coverUrl` instead; 0.1.4 and older still require exactly
one cover. Android-side spec:
`docs/prompts/ANDROID_REETALK_OPTIONAL_COVER_PROMPT_FA.md`.

**Syncs survive JSON changes (1.0.27)** — timings belong to the sung or
spoken *text*, not to the learning layer. Replace JSON and in-studio edits
re-attach every song, story and ReeTalk timing by text (`src/shared/syncCarry.ts`):
- same id and same text keeps its timing in place;
- renumbered ids, inserted lines and repeated choruses pair up by identical text,
  in order;
- a same-id typo fix keeps its timing but needs review again.

Translations, tokens, vocabulary, grammar and every other learning field never
touch the sync. Reviews are bound to the text only (older reviews still count).
Timings whose line disappears are **parked per audio** in `parked_marks` (DB v6)
instead of deleted. They come back automatically when the same line returns,
under the same id or the same text. The same holds when you pick another song or
story audio and then the original again. The Replace JSON dialog reports kept /
moved / restored / parked timings for lyrics and story.

**Song highlights (1.0.26)** — every song lesson can carry an optional,
ordered `highlights` list: the most useful words (≤12), grammar points (≤5)
and sentences & expressions (≤8; idioms are one `kind` since 1.0.74) with optional `reasonFa`/`reasonEn`, so a
low-energy learner can study just those. Entries only reference existing ids.
Edit them in *Learning → ★ Highlights* or with the ☆/★ star on each card
(renames follow, deletions prune). The schema lives in
`contracts/lesson-highlights.fragment.json` and is merged in memory, so the vendored
`lesson.schema.json` stays byte-identical to Android. Export always writes
`highlights` into `lesson.json` (since 1.0.31 there is no switch; Android
0.1.6+ accepts it). `validate:draft` adds highlights quality
checks. Contract: `docs/interop/SONG_HIGHLIGHTS_FA.md`; prompts:
`docs/prompts/CONTENT_HIGHLIGHTS_PROMPT_FA.md` (the content agent first commits
its own selection-principles doc) and
`docs/prompts/ANDROID_SONG_HIGHLIGHTS_PROMPT_FA.md`.

**Teacher voices (1.0.48)** — an optional `voices` key in the same
`*.rddraft.json` / `lesson.json` (one JSON per song): a separate **Voices** tab
with 1–6 boxes (usually 3–5), each a teaching point the other tabs do not give
(colloquial forms, pronunciation/listening, meaning behind a line, real use, a
common mistake of Persian speakers) with lines, a key point, examples, a 1.5–3 min
teacher voice and 1–3 in-box checks (choice, true/false, blank, order, match,
listen; wrong → answer + "listen again", never asked twice). The first box is free.
Audio is **one file per box** (`voice-v-N.mp3`): recorded with the microphone in
the Studio (1.0.49), uploaded or dropped on the box row, or cut from one recording
(one Gemini request, a take recorded in the Studio or an imported teacher
recording; pause/Whisper boundaries).
Contract and full guide: `docs/interop/SONG_VOICES_FA.md`, schema
`contracts/lesson-voices.fragment.json`, fixtures
`contracts/fixtures/voices-quiet-step.rddraft.json` / `voices.lesson.json`, tests
`tests/voices-contract.test.ts`, `tests/song-voices.test.ts` and
`tests/voice-recording.test.ts`. The voices and their questions replace the
old song class, which was removed completely in 1.0.67.

**Key words are bold in the lyrics (1.0.29)** — no new field: a lyric token
is drawn **bold** when its `lexemeId` is in `highlights.vocabulary` and its
line is in the song language (every occurrence, inflected forms included; the
app never guesses from the text). The simulator and the Lyrics tab show it;
the Lyrics tab lists key-word repeats that lack a `lexemeId` and links them in
one click (*Link them all*), and *★ Highlights* shows how often each word is
bold. Validation and `validate:draft --strict` flag unlinked repeats. Packs that
already carry highlights need no re-export. Prompts:
`docs/prompts/CONTENT_LYRIC_BOLD_PROMPT_FA.md` (complete token lexemeIds) and
`docs/prompts/ANDROID_LYRIC_BOLD_PROMPT_FA.md` (dotted underline →
`FontWeight.Bold`); contract: §6 of `docs/interop/SONG_HIGHLIGHTS_FA.md`.

**Song words are bold in the story (1.0.30)** — a story word borrowed from
the lyrics is drawn **bold**: a story token is a *song word* when its
`lexemeId` is linked from at least one lyric token on a song-language line
(all song words, not only highlights; same word incl. inflections, never
synonyms). The draft already allows `lexemeId` on story tokens; the pack gains
the optional `story.pages[].lines[].words[].lexemeId`, written only for song
words and — since 1.0.31 — always (no switch; Android ≤ 0.1.6 rejects the
key, so new song packs need Android 0.1.7). The Story tab and the
simulator show the bold words; the Story tab counts them and links unlinked
exact repeats in one click. Validation, `validate:draft --strict` and the pack
validator check the links. Contract fragment:
`contracts/lesson-story-words.fragment.json`, §7 of
`docs/interop/SONG_HIGHLIGHTS_FA.md`; prompts:
`docs/prompts/CONTENT_STORY_BOLD_PROMPT_FA.md`,
`docs/prompts/ANDROID_STORY_BOLD_PROMPT_FA.md`; task list:
`docs/prompts/SONG_UPDATE_TASKS_FA.md`.

**Simulator sync editor (1.0.43)**

- **`src/renderer/syncEdit.ts`** (pure, `tests/sync-edit.test.ts`):
  `setStart`, `setEnd`, `nudge`, `moveLine`, `autoEnd`, `clearLine` and
  `rippleShift` over the mark map.
  - The lesson order is a hard rule: an edit that would cross a neighbour is
    refused with the limit it hit. Ends are clamped to the next start or the
    audio end, and an overlapping previous end is cut back.
  - Hand edits drop the imported/Whisper label; ripple shifts keep it.
  - `unconfirmedIds` and `nextOf` drive the review queue.
- **`SimSyncPanel.tsx`:**
  - `useSimSync` holds the live timings for the phone, the readiness card
    and the editor: undo/redo (and claims Ctrl+Z like the timeline),
    debounced `marks.save` with the same labels, flush on unmount, and
    `setReviewed` after a flush.
  - The panel is portalled from the simulator (which owns the player) into
    the side column: a waveform close-up with draggable handles
    (`buildWave`/`drawWave` exported from `AudioTimeline`), transport
    (play, lead-in, loop via `playRange(..., loop)`, + next, prev → next, speed), nudges,
    typed times, tap sync (M/E), ripple shift, confirm, the line list with
    filters and keyboard shortcuts.
  - Works for song lines and ReeTalk turns; it is hidden on the story page.
  - **1.0.44:** `SyncScope` draws the selected line *with its neighbours*
    (waveform plus clip track). Every visible start is draggable through
    `moveBoundary` (a touching end follows, an overlap is cut, a gap stays),
    free ends through `setEnd`; handles stop at the order's limit. Below it,
    previous · this · next rows carry the two boundary nudges.
- **Styles:** in `styles/simsync.css`; the phone's Android look
  (`preview.css`) is untouched.

### Reels templates, a draggable clip range and exact song statistics (1.0.68–1.0.70)

- **Clip range by dragging (`src/renderer/reels/ClipRangeBar.tsx`):** the Song part group has two bars, the whole song and a close-up around the clip (35 % padding, at least 3 s). Each bar shows the song's loudness (`levelPeaks` of `loudnessEnvelope`, decoded once per audio sha), the lyric lines (lines inside the clip in the accent colour), the area outside the clip shaded and the playhead. Drag the start or end handle, drag the clip body to move it, or drag on empty song to draw a new range. Pointer capture keeps the drag on the handle; the close-up window is frozen while a drag runs. Edges snap to line starts and ends within 8 px (`clipSnapPoints`, Alt = free); the minimum (`REEL_LIMITS.minClipMs`) and maximum length and the song end are kept (`dragClip`). Handles and the body are ARIA sliders: ←/→ 0.1 s, Shift 1 s. A click inside the clip seeks there. One drag is one undo step (merged edits under `clip-drag`). The From/To line pickers, time fields, Suggest and 15/30/60 s stay.
- **Templates (`src/shared/reels.ts`):** 30 templates in six categories (Learning, Lyrics, Aesthetic, Retro, Phone UI, Promo), from research of Instagram, TikTok, Pinterest and the lyric-video tools (visuals.fm, karaoke caption styles, Spotify/Apple Music lyric cards): karaoke, hook, word, flashcard, finish-the-lyrics quiz, gloss, bilingual, TikTok word-by-word, lyric sheet, poster, cinema, minimal, neon, highlighter, music player, vinyl, polaroid, dreamy, Nastaliq, cassette, VHS, arcade, typewriter, chat, lock-screen notification, phone notes, retro window, sticker, magazine cover, visualizer. Each is a patch over `baseLook()`; `apply` only changes the look (never the clip, the media or typed texts). The gallery draws each template live with the real compositor and this song's lines (`TemplateThumb.tsx`, 2× pixels, redrawn only when the format, clip, background or chip text changes).
- **Settings:** 12 colour sets (`REEL_PALETTES`, `applyPalette`), 15 fonts (new: Anton, Bebas Neue, Poppins, Permanent Marker, Courier Prime, Pacifico, Luckiest Guy, Press Start 2P, Noto Nastaliq Urdu; a separate face for the meaning), layout (line, word groups of 1–6, lyric sheet with 0–3 lines around, poster), position/alignment/vertical shift/width, size, line height, letter spacing, case, six letter effects, six box styles (rows, card, band, marker, sticker) with colour/opacity/roundness, 11 entrances, 6 exits, 10 sung-word motions (estimated word timing by letters, `wordTimings`), 6 block motions, speed, lesson-word emphasis and a small meaning under them, finish-the-lyrics blanks, a karaoke bar; 12 scenes around the text (`decor.ts`: player, vinyl, cassette, polaroid, notes, chat, notification, window, paper, film, TV, magazine), particles, an audio-reactive visualizer (bars, wave, ring, dots) and beat pulse, grain, vignette, cinema bars, border, scan lines; background filter (8), duotone tint with blend, zoom/pan/mirror; card style (7), reveal (together, flip, typing), position, size and chip; hook style/position, title style, corner label, progress bar position, end-card style and button. Text variables `{title} {artist} {level} {language} {words} {lines} {seconds}` (`fillReelText`, Persian digits inside Persian text). **Saved styles:** the look of a reel can be saved by name (`ReelsDoc.styles`, at most 30, `normalizeReelStyle`) and put on any reel of the project with one click.
- **Compositor:** rewritten around `canvasKit.ts` (text painting, colours, easing) and `decor.ts` (scenes, particles, visualizer, overlays); `exportReel.ts` and the MP4 pipeline are unchanged. A meaning on its own sticker or row box switches to a readable ink automatically.
- **Exact song statistics (`src/shared/songStats.ts`, `components/SongStatsPanel.tsx`):** the overview tab (both apps) counts lyrics (lines, words, unique words, words linked to cards, Persian/English meanings, timed and reviewed lines), vocabulary (cards by part of speech, IPA, Persian reading, examples, synonyms, antonyms, tables, highlights), grammar, sentences & expressions and notes by kind, the story (pages, lines against the 25 target, words, song words used, narration timing), questions (total against 30, listening against 8 with their types, each type, tied to lines/cards, explained), practice (gap-fill per level and gaps, listen-and-say lines), teacher voices (boxes by focus, checks by type, examples, lines, script words, recorded boxes and total length from the voices store) and files. Click a row to copy it; each group and the whole report have copy buttons, and «Copy JSON» gives the numbers for tools. Targets not met are shown in amber.
- **Operator size (1.0.69):** the reel faces moved from `main.tsx` to `src/renderer/reels/fonts.ts`, imported by the reels tab only, so the Operator installer no longer carries any reel font.
- **Installer size (1.0.70):** every `@fontsource/*` package is a dev dependency now. Vite bundles the faces into `dist/`; as runtime dependencies electron-builder also copied the whole packages (all subsets, woff and woff2, ~15 MB) into `node_modules` of both installers.
- **Also:** new reel/ReeView reel ids can no longer collide when two are made in the same millisecond. Tests: `tests/reels.test.ts` (word timing, case and variables, loudness, dragging, gallery/palettes/styles), `tests/song-stats.test.ts`, renderer smoke (30 templates, categories, palettes, handles + keyboard + undo, 8 stat groups).

### Teaching languages and the web folder (1.0.75)

- **Teaching languages, one pack:** a translated content JSON (optional `contentLanguage`, e.g. `"tr"`) is added from the export tab («افزودن زبان آموزشی جدید») and ships inside the same `.rdpack` as `lang-XX.json` — same line ids (a mismatch is refused), same marks/times/release/access/voices, `*Fa` slots translated, `*En` kept. Stored per project (`project_languages`, DB v12); the Persian base content is never touched. Up to 10 languages; `fa`/`en` are reserved (they live in `lesson.json`). A broken file is skipped with a reason (the pack still ships); a stale one ships with a warning (`languagesPublished`/`languagesSkipped`/`languagesStale` in the outcome). ZIP: 20-entry cap, `lang-XX.json` names strict (`^[a-z]{2,3}$`), unknown entry names rejected on write and read. Contracts: `docs/interop/TEACHING_LANGUAGES_FA.md`.
- **Web folder (`vXXXXXX.web/`, beside the pack):** every song export writes plaintext `lesson.json` (byte-identical to the pack), a deterministic `sync.json` (line and sentence windows against the song audio), the audio and any `lang-XX.json` files; write-if-changed, stale Studio-owned names pruned, copied by «برداشتن بسته». A failure is audited (`web-bundle-failed`) and never blocks the pack. ⚠️ No encryption — host it only behind your own access gate. Contract: `docs/interop/WEB_BUNDLE_FA.md`.
- **Studio:** teaching-languages section (add/remove/status/stale hint) in the export tab, result rows for published languages and the web folder, skip/stale/web-bundle callouts. Tests: `tests/web-languages.test.ts` plus updated pack, migration and voice-zip tests.
- ⚠️ Android must read `lang-XX.json` and the 20-entry ZIP before the first pack with languages is published; packs without languages are unchanged for older apps.

### Sentences & expressions, grammar only, and notes (1.0.74)

- **One list for sentences and idioms:** `sentences` (1–700) replaces `sentences` + `idioms`. Every item has a required `kind` — `sentence`, `idiom`, `expression`, `phrasalVerb`, `slang` (`$defs/sentenceKind`) — and optional `literalFa`/`literalEn` for the word-for-word meaning. `idioms`, `highlights.idioms` (`idiomId`) and voice `links.idiomIds` are gone; `highlights.sentences` allows 8.
- **Grammar is grammar only; `notes` is new:** up to 200 learner notes that are not grammar, `kind` one of `culture`, `background`, `colloquial`, `pronunciation`, `usage`, `mistake`, `humor`, `listening` (`$defs/noteKind`), with `titleFa`/`titleEn`/`bodyFa`/`bodyEn` and optional `lineIds`. Voice boxes link them with `noteIds`. The old free-text draft `notes` is `authorNotes`. The strict validator wants ≥ 3 bilingual notes (`MIN_NOTES`) and counts notes and sentences on the line sheet. Notes teach the language only (owner rule): `notePolicyProblems` in `scripts/validate-draft.ts` flags `kind: "background"`, the artist name, trivia words (album, Billboard, Grammy, director, …), years and percentages in song and ReeView notes, and the Studio no longer offers `background` when adding a note (`authoringNoteKinds`).
- **ReeTalk:** `learning.phrases` → `learning.sentences` (with `kind`) plus `learning.notes` (`ReetalkNote`, `evidenceTurnIds`). **ReeView:** a card's `idioms` joined its `sentences`; notes share the song `noteKind` (+ `background`), have an optional `titleEn` and optional `lineIds`; the censor log counts `sentences`.
- **Studio:** separate Grammar / Sentences & expressions (kind filter chips) / Notes editors for songs, ReeTalk and ReeView; the "Learn this line" sheet has four tabs (Grammar | Notes | Sentences | Words, `LINE_SHEET_TABS`) and the by-line editor counts G/N/S/W; the ReeTalk simulator has six pills and the ReeView scene page separate grammar, sentences and notes tabs; song statistics have grammar, sentences (by kind) and notes (by kind) groups. `catalog.json` carries `sentence`/`note` lists and `sentenceCounts`/`noteCounts` `{ total, byKind }`.
- **Migration (`src/main/contentMigration.ts`):** database v11 moves every stored song and ReeTalk project (recomputing `content_hash`), renames `export_counts.idiom_count` to `note_count`, and rewrites ReeView film files; importing or replacing an older JSON runs the same move with a warning. The validator names the old shape (`$.idioms …`, `$.notes …`). Content agents: `docs/prompts/CONTENT_SENTENCES_NOTES_PROMPT_FA.md`; new songs: `SONG_DRAFT_AGENT_PROMPT_FA.md` §12.
- **Fixtures (Android must copy them again):** every lesson/draft fixture, `android-packs/`, `access-packs/`, `media-offload/index.json`, `catalog/` and the contract vector `v000001.rdpack` were regenerated in the new shape. ⚠️ Android needs the matching update before 1.0.74 packs are published.
- Tests: `tests/content-migration.test.ts` (song/ReeTalk/ReeView moves, DB v11, import, validator messages) and updated renderer smoke, line-learning, highlights, ReeTalk, ReeView and validator tests.

### Project deletion, `catalog.json` next to every pack, no manifest or signing code (1.0.73)

- **Delete projects (`DeleteProjectDialog.tsx`):** songs and ReeTalk dialogues from their library card («حذف»), ReeView films from the film list. The dialog lists what goes. `removeProject(projectId, {archiveRoot, deletePackages})` (`src/main/projects.ts`) deletes the project with its timings, revisions and media references and every export row of it (with `publications`, `export_lexemes`, `export_counts`); when no other project uses the content id, also `host_names`, `host_copies`, `content_access` and the `songs` row. The reels doc and voices store go as before. `deleteReeviewProject(projectId, {archiveRoot, deletePackages})` (`src/main/reeview.ts`) deletes the project file, previews and every cut clip no remaining film refers to (clips are content-addressed; with an unreadable project file around only the film's own clips go). The package folder `<archive>/<lang>/<id>/` (packs, `catalog.json`, cover, generated covers) is deleted only with «پوشهٔ بسته‌ها هم حذف شود» (off by default) and only for the last project of that id. The Operator has deletion without the package option. Both return `ProjectRemoveOutcome {exportsRemoved, packageDir, packagesDeleted, sharedWith}`.
- **`catalog.json` (`src/shared/catalog.ts`, `src/main/packCatalog.ts`):** every song, ReeTalk and ReeView export writes `<archive>/<lang>/<id>/catalog.json`, the content panel's full record of the newest pack, built by decrypting and reading the written `.rdpack` (never the project): identity, title/artist or film/dialogue fields, level, `access` (`free`/`paid`) and `accessTier`, `packageVersion`, size, sha256, entries, storage, cover, the full word/grammar/sentence/note lists with counts by kind, question counts by type, story, voices, gap-fill and echo (songs), cards (ReeView), turns and phrases (ReeTalk). Deterministic (fixed key order, two-space JSON, no dates/paths/Studio version; unchanged bytes are not rewritten) and unsigned; no `packageUrl` (the panel adds it). `exports.payload_json` is the same record; `stageExport` copies the catalog when it matches the row; `verifyExport` checks its sha256. Shown with copy buttons in the export tab and under the ReeView pack. Contract `contracts/catalog.schema.json`; samples `contracts/fixtures/catalog/*.catalog.json` (the deterministic-pack test rebuilds the song and ReeTalk ones, the contract test the ReeView one from its pinned pack); guide `docs/interop/CATALOG_JSON_FA.md`.
- **Manifest and signing code removed:** `crypto/sign.ts`, `songPacks.ts` (and its operator stub), the manifest/bootstrap schemas and fixtures (`latest.json`, `manifest-payload.json`, `bootstrap-catalog.test.json`), the Ed25519 Studio key and `sig-test-v1`, `signatureKeyId`/`manifestBaseUrl`/`usedTestKeys`/`manifestUrlHint`, the start-up purge, the test-keys badges and the retired settings `allowTestKeys`/`defaultManifestBaseUrl`. DB v10 drops `manifest_path`, `manifest_sha256`, `signature_key_id`, `used_test_keys` and `remote_manifest_sha256` and renames `publications.manifest_url` to `pack_url`. `publishExport(exportId, packUrl)` checks the hosted `.rdpack` only. ReeTalk stays in the Studio.

### Deterministic packs and brand reels (1.0.72)

- **Deterministic `.rdpack`:** the same content and version give the same bytes on any machine (owner or employee). The AES-GCM nonce is derived from the ZIP (`packNonce`, HMAC-SHA256), the ZIP has fixed times, `releasedAt` is gone, and the catalog no longer carries `packageSha256`. Only the Reedance app reads the format (`RDPK` header, `enc-main`). The owner picks the version in Studio (`PackVersionField`; `VERSION_LOWER`/`VERSION_TAKEN`) and the file is named after it: `v000003.rdpack`. Android compares the server's `packageVersion` with the installed version and offers **Update** when it is higher. ReeView clips are cut with bit-exact ffmpeg flags (`CLIP_REPRODUCIBLE`). Test: `tests/deterministic-pack.test.ts`. Android work: `docs/prompts/ANDROID_DETERMINISTIC_PACKS_PROMPT_FA.md`.
- **22 templates, five new scenes (`src/renderer/reels/scenes.ts`):** the simple ones (karaoke, hook, bilingual, TikTok, sheet, poster, cinema, minimal, neon, highlighter, dreamy, arcade) are gone. New: a vinyl that slides out of its sleeve and spins (grooves, sheen, label from the cover), a stack of three polaroids with tape and a developing front photo, a full lock screen (status bar, padlock, date, big clock, now-playing pill, torch/camera, stacked notifications), a messenger (wallpaper, header with avatar/online/typing, bubbles with tails, time and read ticks, message bar) and joy stickers (smiley, WOW burst, heart, bolt, notes, YAY) that pop in and wobble to the beat.
- **Brand templates (category «امضای ری‌دنس»):** `brand-bunny` (the Reedance bunny peeks over a white card, paws on the edge, wordmark below), `brand-night` (the bunny rises from the bottom on a night sky), `brand-cards` (bunny card + word cards) and `brand-pop` (blue bunny, brand pills). Brand blue `#0090ff`, Estedad. `brand-bunny` is the default for new reels.
- **Word-by-word meaning cards (`ReelSpec.wordRow`, `invite.ts`):** a row of small cards above or below the line, one per word with its meaning (the line's token translation, then the lesson word's), revealed as each word is sung, one after another or together; every word or only lesson words; Persian or English; 7 looks; size.
- **Invite-to-install card (`ReelSpec.invite`):** multi-line title and text (up to 4 lines), position, sizes for logo/title/text/button, store badges or icons (Cafe Bazaar, Myket, Google Play, App Store, website; simple flat marks) with size, an entrance per part (10 kinds) with a stagger, and a background (brand colour with rings, plain colour, dimmed or blurred video, song cover) with colour, opacity and text colour. The Reedance icon is the mark when no logo is chosen.
- **Settings:** «Collapse all / Expand all» above the reel settings groups (`GroupsSignal`). Card IPA uses the system face, so display fonts no longer drop phonetic letters.

### No `class` in any JSON: validator message, content guides, Android prompt (1.0.71)

- **Validator:** a draft or lesson that still has a root `class` key is refused as before, but the message now says what to do instead of the bare schema text: `$.class: class is not part of a song any more (removed in Studio 1.0.67): delete the whole key …` plus the Persian line «کلید class دیگر وجود ندارد…» (`ajvIssues` in `src/main/validation.ts`; Studio import and `validate:draft`). Test: `tests/validate-draft-cli.test.ts`.
- **Content guides:** `SONG_DRAFT_AGENT_PROMPT_FA.md` (rule 4 of §1, §2 old samples, §16 voices replace the class, §20 the validator line, the checklist with a `grep '"class"'` check), `DRAFT_MIGRATION_PROMPT_FA.md` (new §5.0: delete `class` and any class side files first, ids untouched; format B; REPORT and checklist), `CONTENT_SONG_UPDATE_PROMPT_FA.md` and `SONG_UPDATE_TASKS_FA.md` state that no song JSON has `class`.
- **Android:** a review of `reedance-android` at `09e540f` found part D (class removal) not started: its copy of the handoff predates 1.0.67. `docs/prompts/ANDROID_CLASS_REMOVAL_PROMPT_FA.md` is a ready-to-send prompt with every file and line that still carries the class, the new tests and the acceptance grep.

### The song class is gone; a splash you actually see (1.0.67)

- **Song class removed, completely:** the class tab, its editor/audio/review/simulator, the store and TTS (`songClass`, `classStore`, `classRunner`, the `class:*` channels), the export block (`class`, `media.classTeacher`/`classModel`, `class-teacher.*`/`class-model.*`), the schema fragment and fixtures, the `class` media group (five groups now), `validate:draft --require-class`, its tests and its guides (`SONG_CLASS_FA.md`, the two class prompts). A draft or lesson with `class` is refused by the schemas (`additionalProperties: false`). The pack ZIP holds at most 10 entries (lesson, audio, cover, story, six box voices). In both apps, the teacher voices and their questions are the song's audio lesson. What the voices reused now lives with them: `src/shared/voiceAnswer.ts` (grading and normalisation), `components/voices/VoiceCheckCard.tsx`, `src/shared/silenceSplit.ts` (pause split), `ruleContext` in `songVoices.ts` and the shared layout rules at the top of `styles/voices.css`. Android: `docs/interop/ANDROID_PACKS_HANDOFF_FA.md` part D lists every file to delete or move.
- **Splash (`src/renderer/index.html`, `public/boot-splash.js`):** the window is created hidden and shown on `ready-to-show`, so the old 900 ms counted from page start was mostly over before anyone saw it. Now nothing moves until the document is visible: `boot-splash.js` (a classic script, allowed by `script-src 'self'`) adds `is-running` and stores `data-shown-at`; App.tsx keeps the splash up at least `SPLASH_MIN_VISIBLE_MS` (2.2 s) from that moment, and longer while the library loads. New motion, flat colours only: a translucent disc with three sound rings pulsing out, the mascot springing in and then floating, «Reedance» letter by letter, the edition (`STUDIO`, or `OPERATOR` in the operator build via `vite.config.ts`), and a five-bar equalizer that keeps moving until it leaves (fade 460 ms, the stage grows 5 %). Reduced motion shows it still. The brand font subset is now `public/fonts/estedad-black-brand.woff2` (same Estedad Black source, the letters of «Reedance», «Studio», «Operator»). Test: `tests/boot-splash.test.ts`.

### The Android app's icon and splash; song download removed (1.0.66)

- **Song download removed:** «دانلود آهنگ از لینک» of 1.0.64/1.0.65 is gone from both apps, with all its code (`songDownload`, the `download:*` channels, the sidebar page, the overview box, tests, CI steps), the bundled engines (yt-dlp, spotDL, Deno) and the Operator installer's ffmpeg, which it only carried for that. Both installers are back to their 1.0.63 size. Song audio is chosen from a file as before; the embedded cover of 1.0.63 is unchanged.
- **Icon:** the Android launcher icon (`reedance.launcherIcon=logo3` in reedance-android `gradle.properties`): the white mascot on the brand blue `#0090FF`. Its adaptive-icon foreground `res/drawable-nodpi/ic_launcher_logo3_foreground.png` (432×432, sha256 `fa7bedb31fb22aaa70b4d8929204e5039a4edeb9b0c1e0fed9042168fb17b121`) is a 108 dp layer of which the launcher shows the central 72 dp; exactly that square (288 px) is the desktop icon, with rounded corners (radius 22.5 %): `build/icon.png` 512 px (window icon, Linux), `build/icon.ico` 16–256 px, each size resampled from the source (installer, uninstaller, taskbar), and `src/renderer/public/logo.png` (sidebar mark, Settings › About, favicon). Same icon for the Studio and the Operator.
- **Splash (`src/renderer/index.html`), as the Android `ui/BrandSplash.kt`:** full-window `#0090FF` — the window's own background colour too, so the very first frame is the splash; the mascot `reedance_splash_mascot.png` (512×669, sha256 `56e6190c4defd5eb6177b53a86c04ba27598d7a8ef31023e1e848a6f52779e29`, `src/renderer/public/splash-mascot.png`) eases in a little above the centre (after 100 ms; 560 ms, cubic-bezier(.22, 1, .36, 1); scale .9 → 1, 16 px rise, fast fade), «Reedance» in Estedad Black rises at the bottom (120 ms later). When the library is loaded — and not before 900 ms — `leaveBootSplash` (App.tsx) fades it out in 300 ms while the mascot grows 5 %. It is the only splash (the React `Splash` and its hand-off are gone), so the motion never restarts; reduced motion shows it still. The font is Estedad Black (OFL 1.1, sha256 `34f895a3…f34b`, the file Android bundles) subset to the letters of «Reedance»: `src/renderer/public/fonts/estedad-black-reedance.woff2` (4 KB) with `Estedad-OFL.txt`.

### The song's own cover from its metadata (1.0.63)

- **Parser (`src/main/embeddedCover.ts`):** header-only, like the rest of `media.ts`; the picture is cut out byte for byte (never decoded or re-encoded). MP3: ID3v2.2 `PIC`, ID3v2.3/2.4 `APIC` (tag-wide and per-frame unsynchronisation, the extended header, the v2.4 data length indicator; compressed or encrypted frames are skipped). M4A: `moov/udta/meta/ilst/covr/data` (ISO full-box and QuickTime `meta`). WAV: an `id3 `/`ID3 ` RIFF chunk. Several pictures: the front cover (type 3) wins. A malformed tag gives no cover and never fails the audio import.
- **Rules (`src/main/songCover.ts`):** the picture must pass the same checks as a selected cover (`checkCover`: JPG/PNG/WEBP, ≤ 8 MB, Android's pixel limits). On a song audio import (`media:select-audio`) it becomes the cover when there is none, or when the current cover is the picture of the previous audio file (read before the import, so no stored flag is needed); a hand-chosen cover is never replaced (`kept`). `media:cover-from-audio` («کاور از فایل آهنگ») takes it explicitly. The old cover goes to the media history (undo). ReeTalk is skipped. `MediaOutcome.cover` (`EmbeddedCoverReport`) tells the renderer what happened (`applied` / `same` / `kept` / `none` / `unusable`, `stale`).
- **Where it ends up:** the pack and the readable `cover.*` beside it (unchanged export path), and the work package — the cover is inside the `.rdwork` already; `writeWorkCover` also writes `<name>.cover.<ext>` beside it (`WorkExportOutcome.coverPath`).
- **Tests:** `tests/embedded-cover.test.ts` (hand-built ID3 v2.2/2.3/2.4, unsynchronisation, M4A, WAV, broken tags; ffmpeg-written MP3/M4A when a binary is available; the import rules; the work package copy).

### No switches, no legacy: every pack carries everything (1.0.62)

- **Why:** nothing has been released yet — no song, no pack, no app on the store, nothing on the server. So there is nothing old to stay compatible with, and every "publish …" switch and every fallback for "an older pack" is gone. Content is prepared as if from scratch.
- **Always in the pack:** the access tier, the practice v2 data (listening/speaking questions, wrong and Persian pieces, `gapFill`, `echo`), and complete teacher voices. Settings no longer has *Publish access / practice v2 / voices*; stale stored values are dropped (`RETIRED_KEYS`). Incomplete voices still never block the song: they are left out with the reason shown before and after the export.
- **`access` is required:** `contracts/lesson-access.fragment.json` adds `required: ["access"]` to the lesson root, `reeview.schema.json` requires it in the published film, and `validateReeTalkDialogue` refuses a dialogue without it. Every export needs a tier (`buildLessonForExport(projectId, access)`, `buildReeTalkForExport(projectId, versionCode, access)`, `buildPublishedReeview(…, access)`); `inspectPack` refuses a pack without it (`ACCESS_MISSING`). The catalog record must carry `access` equal to the pack (`premium` = `paid`); a missing or different value is refused. The installed tier is always the pack's — `effectiveAccess` and `accessEmbedded` are gone.
- **Order questions:** a published `order` question in the song language always needs `translationFa` (the app never guesses the meaning; `orderSentenceMeaningFa` goes away on Android).
- **Simulators:** premium without a subscription locks *everything*, as the app does (premium guide P10): the ReeView and voices simulators lock every scene/box (no free first card or box) and the voices editor no longer marks box 1 "free".
- **Fixtures rebuilt (Android must copy them again):** the pinned contract vector was re-keyed — copy `contracts/fixtures/keys.test.json`, `latest.json`, `manifest-payload.json` (the last two and the `sig-test-v1` key were removed in 1.0.73) and the pack **together** (since 1.0.72 `v000001.rdpack`) (new test-only `sig-test-v1` public key `sMQwDFVZoBEz8MRDx4B4VtDyrO6NeH28NMnDmYXQ6ZE`, seed in `keys.test.json`; `npm run fixture:vector` rebuilds it reproducibly). `android-packs/` (incl. resealed `reeview/` with new names), `access-packs/` (6 packs, 11 cases, no legacy pack), `media-offload/index.json` and the goldens were regenerated with `access`.
- **Android guides rewritten:** `docs/interop/ANDROID_PACKS_HANDOFF_FA.md`, `PREMIUM_ACCESS_ANDROID_FA.md`, `REEVIEW_ANDROID_FA.md` (D5: `limit("reeview") = 0`), `SONG_VOICES_FA.md`.

### Every question and practice game from the pack: listening questions name their lines (1.0.61)

- **What:** the Android app makes no question or practice of its own any more. Everything it shows is authored and reviewed in the Studio and written into `lesson.json`: listening questions (`choice` / `order` / `typing` with `listen {lineIds, startMs, endMs}`: 1–4 consecutive lines in the song language, clip times from the lyric sync with the app's `lyricEnd` rule), speaking questions (`speak`), wrong pieces and Persian pieces of order questions (`extraChunks`, `chunksLanguage`), "listen and fill in" (`gapFill`: hidden token indices and at least 3 wrong words per easy/medium line) and "listen and say" (`echo.lineIds`). Vocable lines ("oh oh yeah") are never used.
- **Contract:** `contracts/lesson-practice.fragment.json` (merged into the Android schema by its `scripts/merge_practice_fragment.py`); semantic rules in `src/shared/practice.ts` (`practiceIssues` for drafts, `publishedPracticeIssues` for packs: a clip that does not match the lyric timing is refused). Golden sample `contracts/fixtures/practice-v2.lesson.json`, rewritten by `UPDATE_SAMPLES=1` and compared in `tests/practice.test.ts`.
- **Studio:** the Quiz tab («آزمون») has the listening checkbox and line picker with ▶, the speak editor, wrong/Persian pieces, "suggest 5 listening questions" (start, middle, end; build the line, build the meaning, dictation), and the two game editors (`ListeningGamesEditor`). The simulator shows all of them as the app does (`PracticeSim`). Everything authored goes into the pack (since 1.0.62 there is no switch); the export tab shows the practice counts before the export and the export result shows what was written. `validate-draft` adds W12 and a `practice=` stat; the draft agent prompt documents the keys.
- **Android guide:** `docs/interop/ANDROID_PACKS_HANDOFF_FA.md`, one handoff for the three changes: A premium for the whole pack (with the CMS), B every question from the JSON (generators to delete, parser, validation rules, clip player, both games, tests against the golden sample), C removing the audio, plus how they interact, release order, checklist and a ready prompt.

### Remove a pack's audio on the phone, keep the lesson (1.0.60)

- **What:** packs are downloaded and stay on the phone, and the media is almost all of their size. The Android app lets the user delete the media of one pack (song audio, story, teacher voices; ReeTalk audio; ReeView clips) to free storage. The content JSON and cover stay, so every word, mark, review card, result and progress keyed by it is untouched. Downloading the *same* pack again (same version and sha256) puts back only the deleted files, each checked against the sha256 the installed JSON declares; a newer version in the catalog is a normal update. No pack format change.
- **Reference (`src/shared/packMedia.ts`):** `removableMedia` / `mediaGroupsOf` (groups `song`, `story`, `voices`, `dialogue`, `clips`), `offlineFeatures` (what still works: text always; voice `listen` checks need the song), `planMediaRestore` (restore-media / update / nothing-removed / refuse), `packStorage`. `decideUpdate` in `src/main/packCheck.ts` returns `restore-media` for the same version and hash when `installed.mediaRemoved`.
- **Studio:** every export outcome carries `storage {keptBytes, removableBytes, groups}`, shown as "size on the phone" in the song/ReeTalk export result and the ReeView build result (`PackStorageNote`). The song simulator has a "Simulate: audio removed from the phone" switch (no player, no line ▶ or card «hear», plain story reader, a «Get audio» bar).
- **Fixtures:** `npm run fixture:media` → `contracts/fixtures/media-offload/index.json`, computed from the committed `android-packs` (song, ReeTalk, ReeView) and the voices lesson: kept vs removable entries with sizes, 9 `decideUpdate`, 8 restore and 6 feature cases. Deterministic; `tests/media-offload.test.ts` recomputes and compares.
- **Android guide:** `docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md` (decisions, `MediaOffloadStore` and start-up reconcile, remove and restore algorithms with crash order, loaders with missing media, every screen without audio, storage screen, premium rules, edge cases, tests, file list, checklist, ready prompt).

### Free or premium: access tier inside the pack, offline subscription lock (1.0.59)

- **What:** every song, ReeTalk dialogue and ReeView film is exported as **free** or **premium**. A premium pack opens in the Android app only while the user's subscription is active; when it ends, *everything* of that pack (lesson, audio, story, voices, words, review cards, bookmarks) locks — offline too — until renewal, with all progress kept.
- **Contract (`src/shared/access.ts`, `contracts/lesson-access.fragment.json`):** `"access": { "tier": "free" | "premium" }` at the root of `lesson.json` / `dialogue.json` / `reeview.json` (`$defs.contentAccess` in both ReeView schemas), nothing else. It sits inside the AES-GCM pack, so it cannot be edited. `premium` = catalog `access: "paid"`. Since 1.0.62 the block is required (a pack without it is refused, `ACCESS_MISSING`) and the catalog record must carry the same value. `packCheck.inspectPack(...).access` reads it and `checkAgainstCatalog` refuses a missing or different catalog value.
- **Studio:** `AccessTierPicker` (two radio cards) in the song/ReeTalk **Review & export** tab and above **Build pack** in ReeView; the export button stays disabled until a tier is chosen. The tier is remembered per content id (`content_access` table, DB v9; `ReeviewProjectDoc.access`), every export records `access_tier` (versions table column, audit `access-tier-set`), IPC `project:set-access`, `reeview:set-access`.
- **Always written (1.0.62; the 1.0.59 `publishAccess` switch is gone):** no tier = the export throws. After building, the pack is reopened and must carry exactly the chosen tier.
- **Offline subscription (`src/shared/entitlement.ts`):** reference implementation the app ports line by line. The server signs an envelope (Ed25519 over `reedance-entitlement-v1\n` + payload) with the subscription count, total days, periods, `activeFromMs`/`expiresAtMs`, `serverTimeMs`, `seq` and the install id; the app stores it Keystore-encrypted outside backups with a clock anchor and a high-water mark, so a phone clock moved back never extends a subscription. `evaluateEntitlement`, `acceptEnvelope`, `isContentOpen`, `isDerivedItemOpen`.
- **Fixtures:** `npm run fixture:entitlement` → `contracts/fixtures/entitlement/vectors.json` (19 evaluations, 6 accepts, 6 lock rules, test key `ent-test-1` only); `npm run fixture:access` → `contracts/fixtures/access-packs/` (premium/free song, premium ReeTalk, three refused packs — no `access`, unknown tier, extra key — and 11 catalog cases). Tests: `tests/premium-access.test.ts`, `tests/entitlement.test.ts`, `tests/access-fixtures.test.ts`.
- **Android guide:** `docs/interop/PREMIUM_ACCESS_ANDROID_FA.md` (pack block, install rules, `ContentAccessStore`, envelope, Keystore storage, trusted time, sync and purchase, every lock point, server tables/endpoints/signing, edge cases, rollout, checklist, ready prompt).

### ReeView: films and animation (1.0.50)

- **What:** a third content type next to songs and ReeTalk. 5–35 short scenes (cards, the count follows the film length) of 2–5 sentences each from a whole film or episode, each with its sentences, word-by-word, vocabulary, grammar, sentences & expressions, notes and questions. The content agent writes **one JSON** from the original-language subtitle with every card and sentence time inside it; the Studio takes exactly that JSON plus **one video**. Content agent guide: `docs/interop/REEVIEW_CONTENT_AGENT_FA.md`; Studio: `docs/interop/REEVIEW_FA.md`; Android agent guide: `docs/interop/REEVIEW_ANDROID_FA.md` (self-contained app schema `contracts/reeview.android.schema.json` from `npm run schema:reeview-android`, real encrypted test packs in `contracts/fixtures/android-packs/reeview/` from `npm run fixture:reeview`); schema `contracts/reeview.schema.json`; fixture `contracts/fixtures/reeview-lighthouse.reeview.json`.
- **Model (`src/shared/reeview.ts`):** R1–R19 errors (R17: 5–35 cards, R18: 2–5 sentences per card, R19: censor ranges) and W1–W14 quality warnings (W1: the card count follows the film length, `reeviewCardTarget` = one card per 2.5 min), the global time map (`fitTimeMap`: one confirmed card gives an offset, two or more over 60 s apart give a least-squares rate snapped to the 23.976/24/25 family), `remapDraft` (confirmed cards never move), `rekeyIds` and `renumberDraft` for add/split/delete, `clipStatus` (a clip is stale when its card range, its censor key or the video changes), `buildPublishedReeview` (line times become clip-relative, after censor cuts; `censor`/`censorLog` never published) and `pickAudioTrack`.
- **Censorship (`src/shared/reeviewCensor.ts`, tab `ReeviewCensor.tsx`, 1.0.56):** remove a whole card, sentences of a card, or a part of a scene (`cut` out of the clip, or `blur` / `black` over the picture). `pruneCardLines` removes everything that only existed for the removed sentences (vocabulary, grammar, sentences, notes, questions, related lexemes; `pruneSpeakers` drops unused speakers) and re-points examples to kept sentences. `card.censor` (film time) and `draft.censorLog` stay in the studio draft only. `clipCensorPlan` drives both cutters (ffmpeg `filter_complex` with drawbox/boxblur + trim/concat; mediabunny frame drop + canvas cover); `toClipMs` gives the published line times; `rekeyRvReels` moves reels with renumbered cards. A censored card never plays from the film in the simulator or reels. Tests: `tests/reeview-censor.test.ts` (real ffmpeg when available).
- **Store (`src/main/reeview.ts`):** `<studio>/reeview/projects/<movieId>.json` (draft, original subtitle times, timing, confirmed cards, linked video, clips, exports) and content-addressed clips in `<studio>/reeview/clips/`. The film is linked by path and fingerprint (size plus first and last 4 MiB), never copied. Re-importing the JSON keeps the corrected times, clips and confirmations of every card whose subtitle times did not change. `rdmedia://media/reeview-video/<id>` and `reeview-clip/<assetId>` stream with ranges.
- **Cut (`src/renderer/reeview/media.ts`):** mediabunny in the renderer, one click for every card: frame-exact re-encode to H.264 720p 1.5 Mb/s (or 540p) plus AAC 48 kHz stereo of the chosen audio track only; each clip is checked by the main process (MP4, same video key, same range, duration) before it is stored. Only these per-card clips are packed; the film never is.
- **Any film format (1.0.52, `src/shared/reeviewMedia.ts`, `src/main/ffmpeg.ts`):** the picker takes MP4, MKV, AVI, MOV, WMV/ASF, WebM, TS/M2TS/MTS, MPG/VOB, FLV/F4V, 3GP, OGV, RM/RMVB, DV, MXF and more. On link the bundled ffmpeg (`scripts/fetch-ffmpeg.mjs` pins Gyan's 9.1 essentials build by SHA-256; shipped as a separate executable `resources/ffmpeg/ffmpeg.exe` with its GPL licence text; it never touches the network) reads the banner (`parseFfmpegInfo`, no ffprobe) and `chooseEngine` keeps MP4/MOV/MKV/WebM with H.264/VP8/VP9/AV1 8-bit 4:2:0 and AAC/MP3/Opus/Vorbis/FLAC original audio on the mediabunny path; anything else gets engine `"ffmpeg"`: audio track ids become stream indexes, a timeline preview (`<studio>/reeview/previews/<id>-<key12>-a<n>.mp4`, H.264 copied or 540p ultrafast, AAC of the chosen track, never packed, removed on relink/delete) is served through the same `reeview-video` URL, and the clips are cut from the original in the main process (`clipArgs`: input seek + re-encode, yadif for interlaced, SAR-correct size, libx264 High at the mediabunny bitrate, AAC 112 kb/s 48 kHz stereo, key frame every 2 s) and stored through `storeReeviewClip`. One ffmpeg job at a time, cancellable; progress over `reeview:progress`. The renderer can hand a film it failed to decode to ffmpeg (`reeview:use-ffmpeg`). `tests/reeview-ffmpeg.test.ts` parses real banners and, with `REEDANCE_FFMPEG` set (the Windows CI does this with the shipped build), links, previews, cuts and packs AVI, WMV, TS, MPG, FLV, MKV-AC3 (picking the English track by its tone), HEVC MP4, OGV and H.264 MP4 films.
- **Drifting subtitles, automatic sync (1.0.58, `src/shared/reeviewSync.ts`, `ReeviewAutoSync.tsx`):** a subtitle made for another release (23.976 vs 25 fps, another cut) starts in sync and slips more each minute — seconds after a few minutes, minutes after half an hour — so every card time in the JSON is wrong. The **Sync** tab now listens to the film: ffmpeg reads the chosen audio track once (the centre channel of 5.1 / 7.1, 200–3400 Hz, one loudness byte per 10 ms, cached in `previews/<id>-<key12>-a<n>.speech1`, about 0.4 MB per hour; ~1–2 min for a two-hour film, then instant). `speechActivity` turns it into speech activity against the local floor; `alignSubtitles` places two minutes of subtitle at a time (or each card when only the card sentences are known) over the whole ±window at rates 0.92–1.08, keeps the line most units agree with (snapped to the 23.976/24/25 family), refines every unit and card, finds the exact place of a cut between two units (each side keeps its offset up to the split where the cues land on the most speech), and gives either one straight map or a piecewise one (`TimeMap.points`, up to 400 points, interpolated, never backwards). Best with the full original subtitle (`.srt`, `.ass`, `.ssa`, `.vtt`; dropped on the panel, only its cue times are kept as `doc.syncSubtitle`, with how many card sentences it matches); without it the card sentences are used. The panel shows a drift chart (proposal, current map, every unit, hand anchors), the quality, the speed and drift, and the cards worth a look; **Apply** remaps every unpinned card in one undo step and marks those cards "needs fix". Pinned (hand-placed) cards stay and pull the map through them. Two more buttons: **piecewise from hand-placed cards** (`warpFromAnchors`, for drift that is not one straight line) and **"the first sentence started here"** (moves the selected card so its first sentence starts at the playhead). Main: `autoSyncReeview` (cancellable ffmpeg job, phase `sync`; it never edits the project), `readSyncSubtitle` / `setSyncSubtitle`; IPC `reeview:sync-subtitle`, `reeview:auto-sync`. Tests: `tests/reeview-sync.test.ts` (parsers, the piecewise map, synthetic 50/120-minute films with a frame-rate slip, a cut and card-only sync, and with ffmpeg a real 5.1 AC-3 film whose subtitle slips 4.3 %).
- **Pack:** `<archive>/<lang>/<movieId>/v<N>-<sha256>.rdpack`, the same AES-GCM container and key as songs; the ZIP (own `"reeview"` profile) holds `reeview.json` plus `clip-c-N.mp4` (STOREd), max 256 MiB, reopened and hash-checked before it is written. Not in the song/ReeTalk catalog yet.
- **UI (`src/renderer/reeview/*`, `styles/reeview.css`):** sidebar entry **ReeView (films)**; film list; project page with five steps and tabs **Sync** (offset/rate panel with an overview of all cards, per-card waveform lane with draggable card range and sentence bars, nudges, line table, keyboard), **Content** (every part editable, with a JSON box per item), **Preview** (phone simulator: tapping a sentence plays only its audio, from the clip or the film), **Cut & pack** and **Checks**. A ReeView JSON dropped on the general import opens here.
- **`validate:draft`:** recognises `contentType: "reeview"` (`*.reeview.json`): schema and R rules are errors, W rules quality (blocking with `--strict`), with cards, lines, clip time, estimated pack size and span in the stats.
- **Tests:** `tests/reeview.test.ts`, `tests/reeview-ffmpeg.test.ts`, the ReeView smoke test in `tests/renderer-smoke.test.ts` and the CLI test in `tests/validate-draft-cli.test.ts`.

### Teacher voices (1.0.48)

- **Model (`src/shared/songVoices.ts`):** types, focus labels, ids, the V1–V12 errors and W1–W8 quality warnings of guide §7, length estimates (13 chars/s), `publishedVoices` and the single-request TTS plan. Check answers: `src/shared/voiceAnswer.ts`; the check card: `components/voices/VoiceCheckCard.tsx`.
- **Store (`src/shared/voicesStore.ts`, `src/main/voicesStore.ts`):** per-box files, the optional single recording and its per-box boundaries live in `<studio>/voices/projects/<projectId>.json` (audio content-addressed in `<studio>/voices/audio/`), never in the draft. Boundaries are confirmed/manual-safe: pause split and Whisper never replace them without `overwrite`.
- **Audio (`src/main/voices.ts`, `src/main/tts.ts`):** upload per box, or one recording from **one Gemini request** (gender + voice picked first; `suspectShort` when the reply is far too short) or an imported teacher take; boundaries from pauses or Whisper (`autoSync` target `voices`); the renderer decodes and cuts mono 24 kHz slices and the main process encodes MP3 64 kbps per box.
- **Export:** complete voices (`voicesReadiness().complete`) always go in (the `publishVoices` switch is gone since 1.0.62); each box file's SHA-256 is re-checked before writing; incomplete voices are dropped with `voicesSkippedReason`, never blocking the song. The pack ZIP may hold up to 10 entries (lesson, audio, cover, story, six box voices).
- **Recording (1.0.49, `components/voices/VoiceRecorder.tsx`, `src/shared/voiceRecording.ts`):** a **Record** button on every box and **Record in one take** for the single recording. MediaRecorder (mono, optional noise suppression / auto gain, no echo cancellation), live level meter, teleprompter of `scriptFa`, 3 s count-in, pause/resume, max 15 min per box / 40 min in one take; review with playback, silence trim (300 ms pad) and level/clipping/length warnings (silent or <1 s blocks saving). The renderer decodes to mono 24 kHz PCM and `voices:record` encodes MP3 64 kbps (`storeVoiceRecording`, origin `record`, script fingerprint kept; a one-take recording replaces the source and its bounds). Per-row and single-recording drag & drop reuse `importBox` / `importSource`. `src/main/permissions.ts`: the session grants **only** `media` with audio, **only** to the Studio page (file:// or the dev server); everything else stays refused.
- **UI:** `components/voices/*` (editor, audio, recorder, simulator, tab), styles in `styles/voices.css`; the export tab shows whether the voices go in and why not.
- **`validate:draft`:** a draft with `voices` gets the voices schema and V rules as errors and W rules as quality issues (blocking with `--strict`), plus `voices= voiceChecks=` in the stats; `--require-voices` makes a missing `voices` a quality issue.
- **Tests:** `tests/song-voices.test.ts`, `tests/voices-contract.test.ts`, `tests/voice-recording.test.ts` and the voices and recorder smoke tests in `tests/renderer-smoke.test.ts`.

### Reels & social content (1.0.45)

- **Model (`src/shared/reels.ts`):** pure and tested. It covers:
  - formats 9:16, 4:5, 1:1 and 16:9 with safe zones, and 6 fonts;
  - 5 templates that change the look only;
  - clip helpers, caption and word-card scheduling (cards wait for the hook and stop before the end card), SRT and warnings.
- **Storage (`src/main/reels.ts`):**
  - Reels live in `<studio>/reels/projects/<projectId>.json`.
  - Background media are content-hashed copies in `<studio>/reels/assets/`, served as `rdmedia://media/reels/<id>`.
  - Nothing goes into the draft, `lesson.json` or the pack.
- **Renderer:**
  - `reels/compositor.ts` draws a frame on a canvas; the preview, PNG and MP4 share it.
  - `reels/exportReel.ts` encodes H.264 + AAC with WebCodecs through mediabunny (MPL-2.0). It falls back to the bundled WASM AAC encoder, which is why the CSP allows `wasm-unsafe-eval` and blob workers (`src/shared/csp.ts`).
  - `components/ReelsTab.tsx` holds the UI, with its own undo history.
- **E2E:** `.github/workflows/reels-e2e.yml` runs on `[reels-e2e]` commits.
  - It renders two reels in real Electron on windows-latest under the production CSP, decodes them again and checks codec, size, duration, fps and audio.
  - `[reels-frames]` also prints frame thumbnails as annotations.

**Sync from LRCLIB (1.0.42)**

- **`src/main/lrclib.ts`:** `searchLrclib` — `/api/get` by signature
  (title, artist, duration ±2 s) when possible, then `/api/search` by fields,
  then one free `q` search; sequential, `User-Agent: Reedance Studio <ver>
  (repo URL)` as the API asks, 20 s timeout, 8 MiB cap, a 429/503 is
  reported with its `Retry-After` (never retried). Records are trimmed to
  what the studio uses; synced first, closest duration first. IPC
  `marks:search-lrclib`, only on the operator's request.
- **`src/shared/lrc.ts`** (pure): `parseLrc` (several stamps per line,
  `[offset]`, metadata, `<word>` tags, empty gap markers) and `planLrcSync`:
  a monotonic DP alignment of LRC lines to the project's lines on character
  bigram Dice similarity (`lrcKey` drops case, accents, punctuation,
  apostrophes; works for ko). 1:1, 1:2 (source split a line) and 2:1 (we
  split a long line; the second start is estimated from text length and
  always below the review threshold) pairings; gap markers become ends; the
  result is a normal `LyricSyncPlan` (`source: "lrclib"`). LRC text never
  enters the project.
- **Renderer:** `LrclibDialog` (search on open, results, per-line preview,
  duration warning) → the same `applyLyricSyncPlan` as a synced JSON: one
  undo step, fill unless "replace all" is confirmed, labelled imported.

**Synced lyrics inside the draft (1.0.41)**

- **One file.** A song draft line may carry a suggested timing:
  `lyrics[].sync` = `{ startMs, endMs?, confidence?, source? }`
  (`contracts/draft-lyric-sync.fragment.json`, merged into the draft
  validator's `untimedLine` only; the published line shape is unchanged).
  `findForbiddenKeys` exempts exactly `$.lyrics[i].sync`; `startMs`/`endMs`
  anywhere else still refuse the draft. The 1.0.40 sidecar
  (`.lyricsync.json`) is gone. Format and rules:
  `docs/prompts/STUDIO_LYRIC_SYNC_IMPORT_FA.md`; fixture:
  `contracts/fixtures/lyricsync/`.
- **`src/shared/lyricsync.ts`** (pure): `splitDraftSync` (content without
  `sync` + the timings), `planLyricSync` (song/language must match; each
  timing checked by its line text and re-attached by `syncTextKey`; per-line
  skips with reasons; longest increasing subsequence keeps the order;
  overlapping ends dropped), `mergeTimings` (fills only gaps between staying
  timings) and `draftSyncIssues` (order/end errors for `validate:draft`).
- **Main:** `parseDraftFile` strips `sync` (projects never store it; the raw
  snapshot keeps the bytes). `importDraftFile` / `replaceDraftFile` apply the
  timings through `applyLyricSync` in "fill" mode — manual, Whisper and
  confirmed imported timings stay. `marks:load-lyric-sync` validates a picked
  synced draft and plans its timings for the timeline without writing or
  replacing content. DB v8 adds `source` / `confidence` to `lyric_marks` and
  `parked_marks` (re-run safe `addColumns`); JSON replace, parking and audio
  swaps carry both. `saveMarks` accepts them (absent = manual).
- **Renderer:** the timeline applies imported timings as one undo step,
  labels rows, flags < 0.6 for review, confirms through `marks.setReviewed`,
  offers "Shift all" and Whisper "only the untimed lines"
  (`AutoSyncDialog` `onApply(result, { onlyUntimed })`). Overview and
  Review & export count unconfirmed imported lines (never a gate).

**Undo / redo for media files (1.0.39)**

- **Files are kept, not lost.** `importAudio` / `importStoryAudio` /
  `importCover` and the remove handlers first keep the outgoing project copy
  as `<project>/media-history/<sha256>.<ext>` (`keepMediaFile`: hard link,
  copy as fallback; a `.json` note keeps the source name and the measured
  duration; newest `KEEP_PER_SLOT` = 6 per slot).
- **`media.restore(projectId, slot, {sha256, extension} | null)`**
  (`src/main/mediaRestore.ts`) re-imports a kept file through the normal
  import path (sha re-checked) and `saveMedia`, so timings follow by
  themselves: lyric and story timings are parked per audio sha and come
  back with the earlier file. `null` empties the cover / story slot; the song
  audio can only be replaced. A cover restore also refreshes an existing
  readable `cover.*` in the package folder.
- **Renderer:** every `ProjectDetail` from the server passes `acceptDetail`;
  a changed audio/cover/story sha between two loads becomes one
  non-mergeable step `{ kind: "media", files }` in the same `UndoHistory` as
  the content edits — whatever made the change (picker, drop, TTS, WAV
  conversion, generated cover). Undo/redo of such a step calls
  `media.restore` for each differing slot (audio first), keeps the replaced
  files for redo, and drops the step with a message when a file is gone.

**Undo / redo for every content edit, package-folder button (1.0.38)**

- **One history for the content.** All content tabs edit through
  `ProjectPage`'s `update` / `updateTalk`; each edit records the previous
  state in `UndoHistory` (`src/renderer/undoHistory.ts`): 150 steps, edits
  within 1 s in the same tab without a focus change merge (typing = one
  step), redo is dropped by a new edit, and each step remembers its tab so
  undo/redo switches there. Undo/redo go through the same debounced
  `saveContent`, so timings follow the text as always (a restored line gets
  its parked timing back). Replace JSON clears the history.
- **Keys:** Ctrl/⌘+Z, Ctrl+Shift+Z, Ctrl+Y (by `code`, so any layout),
  also inside content text fields (the page prevents the native/menu undo
  there). Dialogs and `[data-native-undo]` areas (the timeline, the export
  tab) keep native field undo; while a timeline is mounted
  (`claimTimelineUndo`) Ctrl+Z outside text fields stays the timeline's
  timing undo.
- **Folder button** on every library card: `projects.openFolder` opens
  `projectPackageDir()` = `<archive>/<lang>/<songId|dialogueId>/` (the export
  folder; created when missing).

**AI vocal separation before Whisper (1.0.37)**

- **Real separation network.** The 1.0.36 DSP isolation (stereo centre + HPSS
  + vocal band) left too much music on real songs. The lyric sync now runs
  Kimberley Jensen's **Mel-Band RoFormer** vocal model (MIT; vocal SDR about
  11 dB on the MVSep multisong set, Demucs v4 ft about 8.4 dB) through
  **stems.cpp** `stems-split` (C++/ggml, no Python, MIT) on the CPU.
- **Shipped like whisper.cpp.** `scripts/fetch-stems.mjs` pins the stems.cpp
  `v0.1.10` Windows x64 core runtime (SHA-256 checked) into `vendor/stems`,
  which the installer ships as `resources/stems`; build-windows runs
  `stems-split --version` as a smoke test. The model
  (`mel_band_roformer_kim-0.2B-v1.0-F16.gguf`, 456,987,072 bytes, pinned
  Hugging Face revision) is downloaded once from the dialog with resume and
  SHA-256 verification into `<studio>/separator/models`.
- **Flow** (`src/main/separator.ts`, `src/shared/vocalSeparator.ts`): the
  renderer decodes the song to 44.1 kHz, `autoSync.separate` runs
  `stems-split --stems vocals --overlap 0.2|0.5` with relative ASCII paths,
  progress comes from its `[stems] segment i/n` lines, and the vocal stem is
  cached per song audio + quality (`<sha>.roformer-kim.<quality>.vocals.wav`).
  The dialog plays it, then whisper hears it; its recognition is cached as
  `.vocals-roformer-kim-<quality>` (apart from the mix and the DSP vocal).
- **Choice in the dialog:** AI separation (default; *fast* = 20 % overlap,
  about 1.6× faster than *full* = the model's 50 %), the simple 1.0.36
  isolation, or none. stems.cpp uses every physical core (no GPU needed).
- **Real-engine CI check:** commits with `[sep-e2e]` (or `[e2e]`) run the
  `separator` job of `autosync-e2e`: SAPI narration as the voice over a
  synthetic band, scored by SI-SDR against the clean voice (mix / DSP / AI),
  then whisper turbo on each (`scripts/separator-e2e.ts`). First run
  (2:43 of audio, GitHub `windows-latest`, 2 physical cores, *fast*):

  | whisper turbo hears | voice SI-SDR | line onsets within 100 ms | median / p90 / max error |
  | --- | --- | --- | --- |
  | the mix | 1.0 dB | 13 / 40 | 280 / 896 / 1434 ms |
  | simple DSP vocal (1.0.36) | 0.6 dB | 18 / 40 (5 flagged) | 105 / 1194 / 1713 ms |
  | **AI vocal (1.0.37)** | **19.5 dB** | **40 / 40** | **13 / 44 / 85 ms** |

  Cost: the separation took 1833 s for 163 s of audio (11× real time) on
  those 2 cores; expect roughly 3–6× real time on a 4–8-core desktop i7, i.e.
  about 10–25 minutes for a 4-minute song — once, then cached.

**Song lyric auto-sync, library filters, quick export, Ctrl+= zoom (1.0.36)**

- **Whisper for sung lyrics (experimental).** The *Auto-sync with AI* button
  is now on the song lyrics timeline too (`target: "lyrics"`, mode `lyrics`).
  Before whisper hears the song, the renderer reduces it to the lead vocal
  with a model-free STFT chain (`src/shared/vocalIsolation.ts`, 16 kHz,
  1024/256): stereo-centre extraction by inter-channel coherence, soft
  median-filter harmonic/percussive separation against drums, and a vocal
  band (cut < 120 Hz, lowered > 5 kHz). A 4-minute song takes a few seconds
  and yields to the UI; the isolated vocal can be played in the dialog. Whisper
  and the pause detection both read the isolated track (on a synthetic song
  the mean line-start error drops from ~600 ms on the mix to ~1 ms). Lyrics
  mode bridges breaths up to 2.5 s, releases instrumental breaks, and does not
  flag a line only because singers run lines together. The recognition of the
  isolated vocal is cached apart (`<sha>.<model>.<lang>.vocals.words.json`).
  It is not a neural separator: centred bass/keys/backing vocals stay partly
  audible, so yellow lines must be checked by ear.
- **Second library filter.** Inside a package type (and language) a chip row
  filters songs by **artist** (case/space-insensitive) and ReeTalk by
  **season** (`tNN` from `en-tNN-sNN`, categories as a hint); the export list
  and the stat cards follow it.
- **Quick export on every card.** One click builds the next version exactly
  like the export tab (`exports.quick`), including the simple-name host copy;
  the button explains why it is disabled (no audio, untimed lines, errors).
- **Zoom.** Ctrl+= (and Ctrl++, keypad +) now zooms in like Ctrl+- zooms
  out: the keys are matched on the physical key in `before-input-event`
  (`src/main/zoom.ts`), so any keyboard layout works; the menu role only
  listened for Ctrl+Shift+=.

**Simple file names on the download host (1.0.35)** — the name of a hosted
pack no longer has to mean anything: `01.rdpack` works as well as
`v000002-<sha256>.rdpack`, because the version is inside the pack and the
hash comes from the catalog.

- *Export* tab → **File name on the download host**: type e.g. `01` once per
  content id. The archive keeps every version under its immutable versioned
  name; each export also writes the newest pack as `01.rdpack` next to them
  (upload it over the previous file and select the same file in the panel).
  Renaming applies at once, the old copy is removed, a file Studio did not
  write is never overwritten, rescans do not call the copy an orphan, and
  *Stage* writes it too (`src/main/hostCopy.ts`, tables `host_names` /
  `host_copies`, DB migration v7).
- One name rule for Studio, panel and Android (`src/shared/packNames.ts`,
  identical to the panel's `package-identity.js`, parity-tested): versioned
  `^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$` (canonical padding, must match
  the pack) or simple `^[a-z0-9][a-z0-9_-]{0,63}\.rdpack$` not starting with
  `v` + digit. Links: https, no credentials, query or fragment.
- `decideUpdate` checks the link before downloading (a versioned name must
  agree with the catalog; a simple name needs `packageSha256`), and
  `checkAgainstCatalog` reports a host that still serves the previous version
  under the simple name. *Publish* applies the same link rule and names the
  version the host actually serves.
- `contracts/fixtures/android-packs/` now has 15 packs (incl. `simple/*/01.rdpack`)
  and 35 cases, each catalog record with its `packageUrl`.
- Shared contract: `docs/interop/PACK_FILE_NAMES_FA.md`; prompts:
  `docs/prompts/ANDROID_SIMPLE_PACK_NAMES_PROMPT_FA.md` (the Android branch
  accepts simple names for songs and ReeTalk since `06244bb`; until it reads
  the panel catalog, see `docs/prompts/ANDROID_PACK_VERSIONS_FOLLOWUP_PROMPT_FA.md`) and
  `docs/prompts/PANEL_SIMPLE_PACK_NAMES_PROMPT_FA.md`.

**Package version inside the pack, ReeTalk pack-only (1.0.34)** — implements
the Studio part of the site-doc `docs/package-version-handoff.md`:

- The version the panel and the app trust is the one **inside** the pack:
  songs `lesson.json` → `release.contentVersionCode`, ReeTalk `dialogue.json`
  → `contentVersionCode` (integer 1…2147483647). The file name
  `v<code>-<sha256>.rdpack` repeats it; export and *Verify* fail if the two
  ever differ, and a song pack without `release` is refused.
- **Pack plus `catalog.json`:** no `latest.json` and no `manifests/` are
  written for any kind; since 1.0.73 there is no manifest or signing code at
  all. The panel's record is `catalog.json` next to the pack.
  *Publish* checks the hosted `.rdpack` link for both kinds.
- **ReeTalk id format:** `dialogueId` must be `<language>-t<NN>-s<NN>`
  (e.g. `en-t01-s01`) and start with the dialogue's own language; anything
  else (`greeting-dialogue`) is an import/validation error.
- **Stable identity:** the content id, language and (ReeTalk) `categoryId`
  never change between versions. Replacing the JSON refuses a new
  `categoryId`, and an export refuses a language or category that differs from
  any earlier export of the same id.
- The version code is chosen locally (next free number for this id on this
  PC). The operator decides what gets uploaded; the panel refuses the same
  version with different bytes, so never re-export an uploaded version on
  another machine without its archive.
- `src/main/packCheck.ts` is a pure module with the app-side rules
  (`inspectPack`, `parsePackName`, `decideUpdate`, `checkAgainstCatalog`), and
  `contracts/fixtures/android-packs/` holds real Studio packs (song v1/v2,
  ReeTalk `en-t01-s01` v1 without and v2 with a cover, and 6 broken packs)
  with `index.json` listing 23 catalog/installed cases and their expected
  outcomes for the Android device tests. Regenerate them with
  `npx tsx scripts/make-android-fixtures.ts`; `tests/pack-check.test.ts`
  checks the committed files.

**Flat admin-panel look (1.0.33)** — the whole Studio was restyled after the
site-doc admin panel: solid colours only (a CSS test fails the build if the
word *gradient* appears anywhere in the renderer), no drop shadows, 1px
borders, the Estedad font, a 250px sidebar with a «منوی اصلی» section, a 64px
top bar with breadcrumbs and icon buttons, stat cards with tinted icon tiles,
and Lucide line icons (`lucide-react`) instead of Unicode glyphs throughout
(tabs, transport, row actions, empty states). Light and dark palettes use the
same tokens as the site (`#2e70df` primary, `#121212`/`#f2f2f7` page).

**Sidebar by package type and language (1.0.32)** — the library is no longer
one mixed grid. The sidebar has a *Dashboard* plus two collapsible groups,
*Song packs* and *ReeTalk packs*; each lists every supported language with a
project count. A group shows that type grouped by language; a language shows
only that type in that language (projects, versions table, stats). Opening a
project and going back returns to the same section
(`src/renderer/components/Sidebar.tsx`, `src/renderer/libraryScope.ts`).

**Every song pack publishes everything (1.0.31)** — the three "default off"
publishing switches (*Publish highlights*, *Version inside lesson.json*, *Song
words in the story*) are gone: song packs always carry `highlights`,
`release` and the story song-word links (stale stored values are dropped).
Android 0.1.6 rejects `release` and story `lexemeId`, so new song packs need
Android 0.1.7. `contracts/fixtures/android-0.1.7-sample.lesson.json` is the
golden lesson the exporter writes (a test keeps it in sync). Agent guides for
this round: `docs/prompts/CONTENT_SONG_UPDATE_PROMPT_FA.md`,
`docs/prompts/ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md`; task list
`docs/prompts/SONG_UPDATE_TASKS_FA.md`.

**Song packs without a manifest (1.0.28)** — a song release is now just
`<archive>/<lang>/<songId>/v<code>-<sha256>.rdpack` plus a readable
`cover.jpg|png|webp` next to it (for the image link in the admin panel). No
`latest.json` and no `manifests/` are written for songs any more (since 1.0.34
ReeTalk is pack-only as well; 1.0.73 removed the cleanup code and all signing). The
version code is always in the file name, and since 1.0.31 the encrypted
`lesson.json` always carries `release: {contentVersionCode, displayVersion,
releasedAt}` too (`contracts/lesson-release.fragment.json`, merged in memory
like highlights) so the app can enforce anti-rollback from the content itself.
Android ≤ 0.1.6 rejects unknown lesson keys, so new song packs need Android
0.1.7. *Publish* for a song checks the hosted `.rdpack` link (HTTPS,
same origin, byte-for-byte sha256 and size). Android-side spec:
`docs/prompts/ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md`.

The UI is Persian-first with a full English switch, RTL, blue/white, ships
**dark, light and follow-system themes**, and uses
the Android app's launcher icon and splash (1.0.66, below) as window icon,
sidebar mark, installer icon and start-up screen.

## Two apps: Reedance Studio and Reedance Operator (1.0.55)

One codebase builds two Windows apps:

- **Reedance Studio** (`electron-builder.yml`, `com.hydroteam.reedance.studio`) is the owner's app. It is the only one that reviews, exports `.rdpack` files and publishes, and it is the only one that carries the pack key.
- **Reedance Operator** (`electron-builder.operator.yml`, `com.hydroteam.reedance.operator`) is the song operator's app. It does songs only: timeline, text and words, story, learning, quiz, teacher voices, the Android simulator, Whisper sync, LRCLIB, stems and Gemini. Each operator uses their own Gemini keys. It hands the song over as an encrypted **work package** (`.rdwork`), and the Studio imports, reviews and finally exports that package.

How the operator build works:

- `REEDANCE_EDITION=operator npm run build` sets `__REEDANCE_EDITION__` and swaps every studio-only module for a stub (`scripts/edition.mjs`, `src/main/operator/`, `src/renderer/operator/`). The studio-only modules are ReeTalk, ReeView, reels, stats, the exporter, the pack keys, publication, archive and ffmpeg.
- The build then runs `scripts/check-edition.mjs` on the esbuild/Vite module graphs and on every file in `dist/`. Any studio source, the pack key (hex, raw or base64) or any `RDPACK1` code fails the build.
- The main process also refuses every studio-only IPC channel (`STUDIO_ONLY_CHANNELS`).
- `tests/edition.test.ts` checks two things. First, every stub exports exactly the values of its real module. Second, the operator main process takes a song all the way to a work package that the Studio opens.

`.rdwork` format 2 (1.0.57, `src/main/workSeal.ts`) is sealed to its readers and signed by its maker:

- **Layout:** `RDWORK2\0`, then a JSON header, then the ZIP in 1 MiB AES-256-GCM segments (STREAM nonces, the header hash as AAD), then an Ed25519 signature over everything before it.
- **Readers:** the content key is wrapped for each reader with **X-Wing**, a hybrid of post-quantum ML-KEM-768 and X25519 (`@noble/post-quantum`), plus HKDF-SHA256.
- **Who can open what:** an operator package opens only in the Studio and for the operator who made it. A Studio package opens only for the operators chosen in the export dialog.
- **Keys:** every operator app makes its own key pair on first start and protects it with Windows DPAPI. The Studio's private key (`src/main/workStudioKey.ts`) is stubbed out of the operator build, and `check-edition.mjs` fails the build if its bytes leak into it.
- **Trust:** the Studio checks the signature first. It asks you to compare the fingerprint of an unknown operator key, remembers trusted keys, refuses blocked ones, flags a second key that uses a trusted name, and recognises a package it has already imported.
- **Old packages:** format 1 (`RDWORK1`, the shared `work-1` key, now Studio-only) still opens after an explicit confirmation.
- **Contents:** the ZIP is the same strict whitelist as before: `work.json` (now with `packageId` and the signer fingerprint, which must match the header), `draft.json`, `timing.json`, `media/*`, `voices/*`.
- **Section and type (1.0.58):** every package says which part of Reedance it belongs to, so the same `.rdwork` format can later carry the work of a ReeView (films) and a ReeTalk operator app. `content {section, type, schema}` is in `work.json` and `{section, type}` in the signed header, readable before decryption; both must agree. Sections are `song` (`song-project`), `reeview` (`reeview-film`) and `reetalk` (`reetalk-dialogue`) (`WORK_SECTIONS`, `WORK_SECTION_INFO`). This version builds and opens songs only: a ReeView or ReeTalk package is refused before decryption with the name of its app, an unknown section or a newer section schema asks for an update, and packages from before 1.0.58 (no section) are songs. `peekWorkContent` reads the section without a key.

See `docs/CRYPTO.md` and `src/shared/work.ts`.

## Download the installer

| file | size | SHA-256 |
| --- | --- | --- |
| `Reedance-Studio-Setup-1.0.74-x64.exe` (owner only) | 187,770,375 bytes | `d89286ae7457bc2fb8a6d78f629470c9a2ffceb3516471962d76d6da5e08499b` |
| `Reedance-Operator-Setup-1.0.74-x64.exe` (song operators) | 154,121,205 bytes | `99b0b842e56ec0bd011b40671c573663675b9b1df5a41b953780cd56071ac89d` |

Download them from the GitHub release
[`build-159`](https://github.com/khodehydro/reedance-desktop/releases/tag/build-159).
Give team members only the Operator installer.
It is unsigned, so Windows SmartScreen asks for **More info → Run anyway**.
See [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) for the Persian walkthrough, the
English summary and the timeline shortcuts.

## Why the export cannot be wrong by accident

The studio treats the draft as content only. Everything that makes a lesson
playable is produced here:

1. **Import** — the draft is validated against `contracts/draft.schema.json`
   plus semantic rules; any timing, media path or embedded base64 audio is
   rejected outright.
2. **Audio** — the operator picks a file from the OS. It is copied into the
   project folder, hashed (SHA-256), measured (duration, codec, bytes) and
   rendered as a waveform. Replacing it invalidates every mark and the approval.
3. **Timeline** — CapCut-style clip track: drag each line from the list onto the
   timeline, trim the selected clip with start/end handles or move it (previous
   clips are locked), snapping, deep zoom (0.25 ms/px) with a mini-map;
   mark/undo/redo, numeric edit, click-to-seek, `M` capture of a
   line start and `E` capture of a line end, `Space` play/pause, `J`/`K` line
   navigation, `A`/`B` loop, zoom, plus a **distribute evenly** action for long
   songs (46 lines in one click, then adjust the ones that matter). A line
   exported without a recorded end gets the next line's start (last line: the
   audio duration), so timing only the starts is enough — recorded ends stay
   untouched and are kept as silence gaps.
4. **Export** — one button, no password anywhere. The plain ZIP (`lesson.json`
   + audio + optional cover) is sealed with AES-256-GCM under the fixed
   distribution key `enc-main` into `v000001-<sha256>.rdpack`, with only a
   readable `cover.*` beside it (songs since 1.0.28, ReeTalk since 1.0.34). The
   version is inside the pack. The Android app already carries the same
   key, so it opens the file itself — the operator never creates, reads or types
   a secret. See [`docs/CRYPTO.md`](docs/CRYPTO.md).
5. **Publish** — optional HTTPS verification with size caps and redirect
   restrictions: the hosted `.rdpack` link is checked byte for byte (size and
   SHA-256) against the archived version, for songs and ReeTalk alike.

Only the three things that would make the package wrong block an export: no
audio, unmeasured duration, and lyric lines without a (strictly increasing,
in-range) start time — plus schema/semantic errors in the content itself.
Review flags, the rights checklist and a human approval are no longer part of
the flow; the studio never asks for keys either.

Version codes are reserved monotonically per `songId`; the library keeps every
version, its state (`built`, `verified`, `published`, `failed`), file sizes,
hashes, CSV/JSON statistics and the audit trail.

## Layout

```
contracts/            copy of the v1 JSON Schemas + TEST fixtures (no secrets)
src/shared/           domain types and the IPC channel names
src/main/             Electron main process (SQLite via sql.js, crypto, exports)
src/main/crypto/      pack (AES-GCM), zip (fflate, strict); no signing
src/main/operator/    stubs that replace studio-only main modules in Reedance Operator
src/renderer/operator/ stubs that replace studio-only pages in Reedance Operator
src/preload/          contextBridge API — the renderer has no Node access
src/renderer/         React UI (Persian/English, RTL, waveform editor)
tests/                contract, crypto, validation and end-to-end tests
scripts/              build pipeline (vite + esbuild)
build/                icon.ico / icon.png: the Android launcher icon (logo3), 1.0.66
```

## Develop

```bash
npm install
npm run dev          # Vite renderer with an in-memory mock API (browser only)
npm run build        # dist/renderer + dist/main + dist/preload
npm start            # build, then launch Electron
npm run typecheck
npm test             # node --import tsx --test tests/*.test.ts
```

`npm run dev` in a plain browser uses `src/renderer/dev/mock.ts`; the real
filesystem, SQLite database and crypto only exist in Electron.

### Checking drafts before import

```bash
npm run validate:draft -- path/to/drafts --strict   # file or directory, add --json for machine output
npm run validate:draft -- path/to/new --strict --baseline path/to/old   # migration: songId, line ids and lexemeIds must survive
npm run validate:draft -- path/to/drafts --strict --require-voices  # teacher voices (1.0.48): every draft must carry valid voices
```

Runs the exact checks the studio applies when it imports a draft: schema,
token reconstruction, lexeme links, foreign lines, questions and forbidden keys.
`--strict` also blocks on the editorial rules for generated content: no section
labels, a story of 25+ lines with a matching `<stem>.story.txt`, examples taken
from outside the song, conjugation tables and lexeme coverage. Use it together
with the content-agent prompt in
[`docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md`](docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md).

## Package the Windows installer

```bash
npm run dist:win     # electron-builder --win nsis --x64 → release/

# Reedance Operator (1.0.55) → release-operator/
REEDANCE_EDITION=operator npm run build      # also runs scripts/check-edition.mjs
npx electron-builder --win nsis --x64 --publish never --config electron-builder.operator.yml
```

CI builds both installers in one run and attaches both to the release. The
operator step fails if the edition check finds any studio code or key.

The CI workflow `.github/workflows/build-windows.yml` runs the type-check, the
tests and the NSIS build on `windows-latest` for every push and uploads
`Reedance-Studio-Setup-1.0.0-x64.exe` as an artifact. The installer is
unsigned by design: signing needs a certificate that must not be committed.

## There is no secret to handle

`Settings → File encryption key` only reports which key seals packs: the key id
(`enc-main`), where it came from and a truncated fingerprint — never key bytes.
Windows reads that key in this order: `REEDANCE_ENC_MAIN_KEY`, then
`…/studio/keys/enc-main.key`, then a key imported with the Settings button, then
the published **TEST** key so a fresh install can export immediately. Test-key
exports are badged in the UI, stored with `used_test_keys = 1` and must not be
published. Provision the real key once (file or button) and every later export
is encrypted with it; nothing is baked into the installer or committed to Git.

Because the key lives in the Windows app and in the Android app, this protects
the ZIP from tampering and casual redistribution — it is not DRM.

## Out of scope

No DRM, no subscription logic, no network calls at runtime except the explicit
publish verification, no production host names, no licensed audio.
