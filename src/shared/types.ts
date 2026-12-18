/**
 * Shared contract between the Electron main process, the preload bridge and the
 * React renderer. Everything here is data only: no Node APIs are exposed to the
 * renderer and every IPC payload is validated again in the main process.
 *
 * The content shapes mirror `contracts/v1/*.schema.json` (Reedance v1).
 */
import type {
  WorkExportOutcome,
  WorkIdentityInfo,
  WorkImportConfirm,
  WorkImportOutcome,
  WorkOperatorRecord,
  WorkOperatorStatus,
  WorkOrigin,
  WorkPreview,
} from "./work";
import type { AutoSyncMode, AutoSyncModelId, AutoSyncProposal } from "./autoSync";
import type { SeparatorQuality } from "./vocalSeparator";
import type { ReelAssetKind, ReelsDoc } from "./reels";
import type { RvReelsDoc } from "./reeviewReels";
import type { SongVoices } from "./songVoices";
import type { VoiceBoundSource, VoicesState } from "./voicesStore";
import type { LyricSyncPlan, LyricSyncSkipReason } from "./lyricsync";
import type { ContentAccess, ContentAccessTier } from "./access";
import type { PackStorage } from "./packMedia";
import type { PackCatalog } from "./catalog";
import type { CoverCandidate, CoverPlan, CoverSceneResult, ImageModelId, ImageProgressEvent, ImageSize, ImageStatus } from "./image";
import type {
  ApiKeyKind,
  KeyAddResult,
  KeyListStatus,
  KeyTestResult,
  VoicesTtsInput,
  VoicesTtsPlan,
  VoicesTtsResult,
  Mp3ConvertResult,
  TtsGenerateInput,
  TtsGenerateResult,
  TtsModelId,
  TtsPlan,
  TtsProgressEvent,
  TtsStatus,
  TtsTarget,
  TtsTestResult,
  TtsVoiceName,
} from "./tts";

export type { AutoSyncMode, AutoSyncModelId, AutoSyncProposal, AutoSyncLine, AutoSyncReason } from "./autoSync";

/**
 * Languages the studio can build packs for.
 *
 * `contracts/lesson.schema.json` lists the same seven codes (in this order) and
 * is the copy the Android app vendors byte-identically. `tr` shipped with
 * Android 0.1.1; `de`, `fr` and `ru` were added in Studio 1.0.17 and need the
 * Android update described in `docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md` —
 * until then they are flagged (see `ANDROID_PENDING_LANGUAGES`).
 */
export const SUPPORTED_LANGUAGES = ["en", "es", "ko", "tr", "de", "fr", "ru"] as const;
export type TargetLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * Languages the released Android app (0.1.3, `reedance-android@b2a263d`) does
 * not install yet: its installer, settings and vendored lesson schema still pin
 * en/es/ko/tr. Packs in these languages are exported normally but carry a
 * warning so nobody publishes them before the Android update ships.
 */
export const ANDROID_PENDING_LANGUAGES: readonly TargetLanguage[] = ["de", "fr", "ru"];

export interface LanguageMeta {
  fa: string;
  en: string;
  native: string;
  locale: string;
  flag: string;
  experimental?: boolean;
}

export const LANGUAGE_META: Record<TargetLanguage, LanguageMeta> = {
  en: { fa: "انگلیسی", en: "English", native: "English", locale: "en-GB", flag: "EN" },
  es: { fa: "اسپانیایی", en: "Spanish", native: "Español", locale: "es-ES", flag: "ES" },
  ko: { fa: "کره‌ای", en: "Korean", native: "한국어", locale: "ko-KR", flag: "KO" },
  tr: { fa: "ترکی استانبولی", en: "Turkish", native: "Türkçe", locale: "tr-TR", flag: "TR" },
  de: { fa: "آلمانی", en: "German", native: "Deutsch", locale: "de-DE", flag: "DE", experimental: true },
  fr: { fa: "فرانسوی", en: "French", native: "Français", locale: "fr-FR", flag: "FR", experimental: true },
  ru: { fa: "روسی", en: "Russian", native: "Русский", locale: "ru-RU", flag: "RU", experimental: true },
};

export function isTargetLanguage(value: unknown): value is TargetLanguage {
  return typeof value === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}
export type Level = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
export type Tone = "blue" | "mint" | "amber" | "coral" | "rose" | "apricot";
export type CellDir = "auto" | "ltr" | "rtl";

export interface Example {
  text: string;
  translationFa: string;
  translationEn: string;
}

export interface Token {
  surface: string;
  translationFa: string;
  translationEn: string;
  lexemeId?: string;
}

export interface LyricLine {
  id: string;
  /**
   * Optional ISO code (`^[a-z]{2,3}$`) for a line sung in another language than
   * the song (e.g. `en` in an `es` song). Android shows it as a language badge;
   * the studio keeps such a line out of the lesson (no lexemes, no links from
   * cards or questions). Omitted = inherits `targetLanguage`.
   */
  language?: string;
  text: string;
  translationFa: string;
  translationEn: string;
  tokens: Token[];
}

/** The line's language when it differs from the song language, else null. */
export function alternateLineLanguage(songLanguage: string, line: { language?: string }): string | null {
  const code = line.language;
  return code && /^[a-z]{2,3}$/.test(code) && code !== songLanguage ? code : null;
}

/**
 * A story is a second, shorter text that ships with every song. It mirrors the
 * Android story reader (`SongStory.kt`): title + pages, and every line carries
 * its own line translation plus word-by-word glosses. The studio edits the
 * same four things a lyric line has (text / translation FA / translation EN /
 * tokens) and additionally can speak the page text with the OS voice.
 */
export interface StoryLine {
  id: string;
  text: string;
  translationFa: string;
  translationEn: string;
  tokens: Token[];
}

export interface StoryPage {
  id: string;
  lines: StoryLine[];
}

export interface StoryDraft {
  title: string;
  pages: StoryPage[];
}

/** Story shape written into the published `lesson.json` (read by Android). */
export interface LessonStoryGloss {
  text: string;
  meaningFa: string;
  meaningEn: string;
  /**
   * 1.0.30: present only on a word borrowed from the song lyrics (its lexeme
   * is heard on a song-language lyric line); Android draws it bold. Always
   * written since 1.0.31.
   */
  lexemeId?: string;
}

export interface LessonStoryLine {
  text: string;
  meaningFa: string;
  meaningEn: string;
  words: LessonStoryGloss[];
  /** Narration timing (only when `media.storyAudio` ships; then on every line). */
  startMs?: number;
  endMs?: number;
}

export interface LessonStoryPage {
  lines: LessonStoryLine[];
}

export interface LessonStory {
  title: string;
  pages: LessonStoryPage[];
}

export interface CellObject {
  fa: string;
  en: string;
  dir?: CellDir;
  locale?: string;
}

export type TableCell = string | CellObject;

export interface LearningTable {
  titleFa: string;
  titleEn: string;
  introFa?: string;
  introEn?: string;
  footerFa?: string;
  footerEn?: string;
  rowHeader?: boolean;
  columns: TableCell[];
  rows: TableCell[][];
}

export interface Word {
  lexemeId: string;
  lemma: string;
  normalizedKey: string;
  translationFa: string;
  translationEn: string;
  ipa?: string;
  faReading?: string;
  partFa?: string;
  partEn?: string;
  article?: string;
  genderFa?: string;
  genderEn?: string;
  plural?: string;
  tone?: Tone;
  example: Example;
  tables?: LearningTable[];
  /** Words with (nearly) the same meaning — see docs/interop/SYNONYMS_ANTONYMS_FA.md. 1–8 when published. */
  synonyms?: RelatedWord[];
  /** Words with the opposite meaning. 1–8 when published. */
  antonyms?: RelatedWord[];
}

/** A synonym or antonym shown on a word card (lesson v1 `$defs/relatedWord`). */
export interface RelatedWord {
  /** The related word in the song language (lemma form). */
  text: string;
  translationFa: string;
  translationEn: string;
  faReading?: string;
  /** Short nuance, e.g. "رسمی‌تر" / "more formal". */
  noteFa?: string;
  noteEn?: string;
  /** Only when the related word has its own card in this song's vocabulary. */
  lexemeId?: string;
}

export interface GrammarCheck {
  promptFa: string;
  promptEn: string;
  answerFa: string;
  answerEn: string;
}

export interface GrammarItem {
  id: string;
  conceptId?: string;
  tagFa: string;
  tagEn: string;
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  example: Example;
  tone?: Tone;
  tables?: LearningTable[];
  takeawayFa?: string;
  takeawayEn?: string;
  check?: GrammarCheck;
  /**
   * Lyric line(s) the card explains, used to play that part of the song.
   * Published in lesson.json since Studio 1.0.12 / Android 0.1.1 (1–50 ids,
   * lyric order); an empty list stays in the draft only.
   */
  lineIds?: string[];
}

/**
 * "Sentences & expressions" (1.0.74): ONE list for useful sentences and for
 * idioms, fixed expressions, phrasal verbs and slang — an idiom is a kind of
 * sentence item, not a separate section. Same in songs and ReeView cards.
 */
export type SentenceKind = "sentence" | "idiom" | "expression" | "phrasalVerb" | "slang";

export const SENTENCE_KINDS: readonly SentenceKind[] = ["sentence", "idiom", "expression", "phrasalVerb", "slang"];

export const SENTENCE_KIND_LABELS: Record<SentenceKind, { fa: string; en: string }> = {
  sentence: { fa: "جملهٔ کاربردی", en: "Useful sentence" },
  idiom: { fa: "اصطلاح", en: "Idiom" },
  expression: { fa: "عبارت ثابت", en: "Expression" },
  phrasalVerb: { fa: "فعل عبارتی", en: "Phrasal verb" },
  slang: { fa: "عامیانه", en: "Slang" },
};

export interface Sentence {
  id: string;
  kind: SentenceKind;
  text: string;
  translationFa: string;
  translationEn: string;
  /** Word-for-word meaning when it differs from the real one (idioms). */
  literalFa?: string;
  literalEn?: string;
  contextFa?: string;
  contextEn?: string;
  lineId?: string;
  tone?: Tone;
}

/**
 * Notes (1.0.74): extra points that are NOT grammar — a cultural point, the
 * background of the song or film, how people really speak, pronunciation,
 * usage, a common mistake, humor, listening. Grammar stays in `grammar`.
 * `lineIds` are optional: a note without lines is about the whole song/scene.
 */
export type NoteKind = "culture" | "background" | "colloquial" | "pronunciation" | "usage" | "mistake" | "humor" | "listening";

export const NOTE_KINDS: readonly NoteKind[] = ["culture", "background", "colloquial", "pronunciation", "usage", "mistake", "humor", "listening"];

/**
 * Kinds offered when writing a note. Notes teach the language only, so
 * "background" (the story of a song, artist or film) is no longer offered; it
 * stays in the contract so older packs still open, and a note that already has
 * it keeps it in its own menu until the author changes it.
 */
export function authoringNoteKinds(current?: NoteKind): NoteKind[] {
  return NOTE_KINDS.filter((kind) => kind !== "background" || kind === current);
}

export const NOTE_KIND_LABELS: Record<NoteKind, { fa: string; en: string }> = {
  culture: { fa: "نکتهٔ فرهنگی", en: "Culture" },
  background: { fa: "پیش‌زمینه", en: "Background" },
  colloquial: { fa: "محاوره و شکسته", en: "Colloquial" },
  pronunciation: { fa: "تلفظ", en: "Pronunciation" },
  usage: { fa: "کاربرد واقعی", en: "Usage" },
  mistake: { fa: "اشتباه رایج فارسی‌زبان‌ها", en: "Common mistake" },
  humor: { fa: "شوخی و طعنه", en: "Humor" },
  listening: { fa: "شنیدن (وصل‌گویی، حذف)", en: "Listening" },
};

export interface Note {
  id: string;
  kind: NoteKind;
  titleFa: string;
  titleEn?: string;
  bodyFa: string;
  bodyEn?: string;
  lineIds?: string[];
}

/**
 * A listening question (1.0.61, contracts/lesson-practice.fragment.json): the
 * app plays exactly these consecutive lyric lines and hides their text until
 * the answer. `startMs`/`endMs` are written by the Studio at export from the
 * lyric timing (src/shared/practice.ts `listenClip`); a draft leaves them out.
 */
export interface QuestionListen {
  lineIds: string[];
  startMs?: number;
  endMs?: number;
}

export interface QuestionBase {
  id: string;
  type: "choice" | "match" | "order" | "typing" | "speak";
  skillFa: string;
  skillEn: string;
  promptFa: string;
  promptEn: string;
  explanationFa: string;
  explanationEn: string;
  context?: string;
  /** Meaning of the sentence (lesson v1); required on an order question in the song's language since 1.0.61. */
  translationFa?: string;
  translationEn?: string;
  lineId?: string;
  speech?: string;
  relatedLexemeIds?: string[];
  /** Listening question (choice, order, typing only). */
  listen?: QuestionListen;
}

export interface ChoiceOption {
  id: string;
  fa: string;
  en: string;
}

export interface ChoiceQuestion extends QuestionBase {
  type: "choice";
  options: ChoiceOption[];
  correctId: string;
}

export interface MatchPair {
  id: string;
  text: string;
  fa: string;
  en: string;
  lexemeId: string;
}

export interface MatchQuestion extends QuestionBase {
  type: "match";
  pairs: MatchPair[];
  meaningOrder?: string[];
}

export interface OrderChunk {
  id: string;
  text: string;
}

export interface OrderQuestion extends QuestionBase {
  type: "order";
  chunks: OrderChunk[];
  presentationOrder?: string[];
  /** Wrong pieces shown with the right ones (1.0.61); never part of the answer. */
  extraChunks?: OrderChunk[];
  /** `fa`: the learner builds the Persian meaning (1.0.61). Default: the song's language. */
  chunksLanguage?: "target" | "fa";
}

export interface TypingQuestion extends QuestionBase {
  type: "typing";
  context: string;
  accepted: string[];
}

/** What a song export wrote of practice v2 (shown in the export result). */
export interface PracticeSummary {
  /** Questions with `listen`. */
  listening: number;
  /** `speak` questions. */
  speaking: number;
  /** Lines with a gap, per level. */
  gapFill: { easy: number; medium: number; hard: number } | null;
  /** Lines of «گوش بده و بخون». */
  echo: number;
}

/** Speaking practice (Android 0.1.11 `speak`; Studio 1.0.61): say `text`, scored offline. */
export interface SpeakQuestion extends QuestionBase {
  type: "speak";
  text: string;
  accepted?: string[];
  minScore?: number;
}

export type Question = ChoiceQuestion | MatchQuestion | OrderQuestion | TypingQuestion | SpeakQuestion;

/** One line of a "listen and fill in" level: hidden token indices and wrong choices. */
export interface GapFillLine {
  lineId: string;
  tokens: number[];
  distractors?: string[];
}

export type GapLevel = "easy" | "medium" | "hard";

/** "Listen and fill in" (contracts/lesson-practice.fragment.json `gapFill`). */
export interface GapFill {
  version: 1;
  levels: Partial<Record<GapLevel, GapFillLine[]>>;
}

/** "Listen and say": the lines the learner repeats (`echo`, 1.0.61). */
export interface EchoLines {
  version: 1;
  lineIds: string[];
}

export interface SourceClaim {
  description: string;
  rightsStatus: "unverified" | "documented";
  sourceReference?: string;
  permissionRef?: string;
  attribution?: string;
}

export interface IdAlias {
  kind: "lexeme" | "line" | "grammar" | "sentence" | "note";
  from: string;
  to: string;
}

/**
 * `highlights` (1.0.26): the ordered "most important" selection of a song.
 * Contract: contracts/lesson-highlights.fragment.json (merged into lesson v1
 * in memory until the vendored Android copy carries it). Every entry points
 * at an item of the same lesson; the reason is optional, shown in the app.
 */
export interface HighlightReason {
  reasonFa?: string;
  reasonEn?: string;
}
export interface HighlightWord extends HighlightReason {
  lexemeId: string;
}
export interface HighlightGrammar extends HighlightReason {
  grammarId: string;
}
export interface HighlightSentence extends HighlightReason {
  sentenceId: string;
}
export interface LessonHighlights {
  vocabulary?: HighlightWord[];
  grammar?: HighlightGrammar[];
  sentences?: HighlightSentence[];
}

export interface DraftCredits {
  lyrics?: string;
  noticeFa?: string;
  noticeEn?: string;
}

/**
 * Content-only `.rddraft.json` (v1). No media, no keys, no published timings.
 * A delivered draft may suggest line timings in `lyrics[].sync` (1.0.41); they
 * are taken out on import, so a project's content never holds them.
 */
export interface DraftContent {
  draftSchemaVersion: 1;
  songId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  title: string;
  artist?: string;
  level?: Level;
  /**
   * Teaching language of this content file (1.0.75): the language that fills
   * the `*Fa` slots. Only a translated copy of a base lesson carries it
   * (`"tr"`, `"ja"`, …); the base content itself never does — Persian is the
   * implicit base and English already travels in the `*En` slots.
   */
  contentLanguage?: string;
  createdAt: string;
  generator: string;
  /** Internal team notes; never shipped. Learner notes are `notes`. */
  authorNotes?: string;
  sources: { lyrics: SourceClaim; lesson: SourceClaim };
  credits?: DraftCredits;
  disclaimerFa?: string;
  disclaimerEn?: string;
  lyrics: LyricLine[];
  story?: StoryDraft;
  vocabulary: Word[];
  grammar: GrammarItem[];
  sentences: Sentence[];
  notes: Note[];
  vocabularyTables: LearningTable[];
  questions: Question[];
  idAliases?: IdAlias[];
  highlights?: LessonHighlights;
  /** Teacher voices tab (1.0.48, docs/interop/SONG_VOICES_FA.md): text and scripts only, no audio. */
  voices?: SongVoices;
  /** "Listen and fill in" (1.0.61): authored gaps per level. */
  gapFill?: GapFill;
  /** "Listen and say" (1.0.61): authored lines. */
  echo?: EchoLines;
}

/* ------------------------------------------------------------------ */
/* ReeTalk — timed two-speaker dialogue packages.                       */
/* Contract: reedance-android docs/interop/REETALK_PACKAGE_FA.md.      */
/* ------------------------------------------------------------------ */

/** Localized text carried by every ReeTalk content field. */
export interface ReetalkLocalized {
  fa: string;
  en: string;
}

export interface ReetalkSpeaker {
  id: string;
  name: string;
  gender: "woman" | "man";
}

export interface ReetalkToken {
  surface: string;
  gloss: ReetalkLocalized;
}

/** One dialogue turn as authored (no timings). */
export interface ReetalkTurn {
  id: string;
  speakerId: string;
  text: string;
  translation: ReetalkLocalized;
  tokens: ReetalkToken[];
}

/** A published turn carries its recorded interval against the final audio. */
export type ReetalkTimedTurn = ReetalkTurn & { startMs: number; endMs: number };

export interface ReetalkWord {
  id: string;
  text: string;
  pronunciation: { faReading: string; ipa: string };
  meaning: ReetalkLocalized;
  example: { text: string; translation: ReetalkLocalized };
  /** Turns where the word is heard; the card plays them like a question's evidence. */
  evidenceTurnIds?: string[];
}

/** A table cell is target-language text ({text}) or a localized pair ({fa,en}). */
export type ReetalkTableCell = { text: string } | { fa: string; en: string };

export interface ReetalkTable {
  title: ReetalkLocalized;
  columns: ReetalkLocalized[];
  rows: ReetalkTableCell[][];
}

export interface ReetalkGrammar {
  id: string;
  title: ReetalkLocalized;
  explanation: ReetalkLocalized;
  example: { text: string; translation: ReetalkLocalized };
  takeaway: ReetalkLocalized;
  tables: ReetalkTable[];
  evidenceTurnIds?: string[];
}

/** One item of "sentences & expressions" (1.0.74): a useful sentence, idiom, expression, phrasal verb or slang. */
export interface ReetalkSentence {
  id: string;
  kind: SentenceKind;
  text: string;
  pronunciation: { faReading: string; ipa: string };
  meaning: ReetalkLocalized;
  context: ReetalkLocalized;
  example: { text: string; translation: ReetalkLocalized };
  evidenceTurnIds?: string[];
}

/** A note that is not grammar (1.0.74): culture, background, colloquial, pronunciation, usage, mistake, humor, listening. */
export interface ReetalkNote {
  id: string;
  kind: NoteKind;
  title: ReetalkLocalized;
  body: ReetalkLocalized;
  /** Turns it explains; none = a note about the whole dialogue. */
  evidenceTurnIds?: string[];
}

export interface ReetalkOption {
  id: string;
  text: ReetalkLocalized;
}

export interface ReetalkQuestion {
  id: string;
  stage: "gist" | "detail" | "review";
  /** v1 supports multiple choice only. */
  type: "multiple_choice";
  prompt: ReetalkLocalized;
  options: ReetalkOption[];
  correctOptionId: string;
  explanation: ReetalkLocalized;
  evidenceTurnIds: string[];
}

export interface ReetalkLearning {
  words: ReetalkWord[];
  grammar: ReetalkGrammar[];
  sentences: ReetalkSentence[];
  notes: ReetalkNote[];
  questions: ReetalkQuestion[];
}

/** Content-only `.reetalkdraft.json` (draftSchemaVersion 1). No media, no timings. */
export interface ReetalkDraft {
  draftSchemaVersion: 1;
  contentType: "reetalk";
  dialogueId: string;
  categoryId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  level: Level;
  title: ReetalkLocalized;
  objective: ReetalkLocalized;
  /** Exactly two speakers. */
  speakers: ReetalkSpeaker[];
  /** 8–120 turns, at least 4 per speaker, array order is conversation order. */
  turns: ReetalkTurn[];
  learning: ReetalkLearning;
}

export interface ReetalkMediaAudio {
  path: "audio.mp3" | "audio.m4a" | "audio.wav";
  mimeType: "audio/mpeg" | "audio/mp4" | "audio/wav";
  durationMs: number;
  sha256: string;
}

export interface ReetalkMediaCover {
  path: "cover.jpg" | "cover.png" | "cover.webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sha256: string;
}

/** Published `dialogue.json` inside a ReeTalk `.rdpack`. */
export interface ReetalkDialogue {
  contentType: "reetalk";
  schemaVersion: 1;
  contentVersionCode: number;
  dialogueId: string;
  categoryId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  level: Level;
  title: ReetalkLocalized;
  objective: ReetalkLocalized;
  speakers: ReetalkSpeaker[];
  turns: ReetalkTimedTurn[];
  learning: ReetalkLearning;
  /** `cover` is optional since Studio 1.0.24: the app can show a catalog image link instead. */
  media: { audio: ReetalkMediaAudio; cover?: ReetalkMediaCover };
  /** Free / premium (1.0.59), same block as lesson.json; every pack carries it (1.0.62). */
  access: ContentAccess;
}

/** Either the song lesson draft or a ReeTalk dialogue draft. */
export type ProjectContent = DraftContent | ReetalkDraft;

export function isReeTalkContent(value: unknown): value is ReetalkDraft {
  return (
    !!value &&
    typeof value === "object" &&
    (value as { contentType?: unknown }).contentType === "reetalk" &&
    (value as { draftSchemaVersion?: unknown }).draftSchemaVersion === 1
  );
}

export type ContentKind = "song" | "reetalk";

export function contentKindOf(value: unknown): ContentKind {
  return isReeTalkContent(value) ? "reetalk" : "song";
}

export interface MediaInfo {
  audioPath: string;
  audioFileName: string;
  audioSha256: string;
  mimeType: string;
  extension: "mp3" | "m4a" | "wav";
  durationMs: number;
  bytes: number;
  importedAt: string;
  sourceName: string;
  coverPath?: string;
  coverSha256?: string;
  coverMimeType?: string;
  coverExtension?: "jpg" | "png" | "webp";
  coverBytes?: number;
  storyAudioPath?: string;
  storyAudioFileName?: string;
  storyAudioSha256?: string;
  storyAudioMimeType?: string;
  storyAudioExtension?: "mp3" | "m4a" | "wav";
  storyAudioDurationMs?: number;
  storyAudioBytes?: number;
}

export interface LessonCredits {
  audio: string;
  lyrics: string;
  cover?: string;
  noticeFa: string;
  noticeEn: string;
}

export interface LessonAudio {
  path: "audio.mp3" | "audio.m4a" | "audio.wav" | "story.mp3" | "story.m4a" | "story.wav";
  mimeType: "audio/mpeg" | "audio/mp4" | "audio/wav";
  durationMs: number;
  sha256: string;
}

export interface LessonCover {
  path: "cover.jpg" | "cover.png" | "cover.webp";
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sha256: string;
}

/** Published lesson (v1) that lives inside the encrypted `.rdpack`. */
export interface Lesson {
  schemaVersion: 1;
  songId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  title: string;
  artist: string;
  level: Level;
  disclaimerFa?: string;
  disclaimerEn?: string;
  credits: LessonCredits;
  media: { audio: LessonAudio; cover?: LessonCover; storyAudio?: LessonAudio };
  lyrics: (Omit<LyricLine, never> & { startMs: number; endMs?: number })[];
  story?: LessonStory;
  vocabulary: Word[];
  grammar: GrammarItem[];
  sentences: Sentence[];
  notes: Note[];
  vocabularyTables: LearningTable[];
  questions: Question[];
  idAliases?: IdAlias[];
  highlights?: LessonHighlights;
  /** Pack version inside the pack (1.0.28, contracts/lesson-release.fragment.json). */
  release?: LessonRelease;
  /** Free / premium, chosen at the final export (1.0.59, contracts/lesson-access.fragment.json); every pack carries it (1.0.62). */
  access: ContentAccess;
  /** Teacher voices, one audio file per box (1.0.48, contracts/lesson-voices.fragment.json). */
  voices?: SongVoices;
  /** Practice v2 (1.0.61, contracts/lesson-practice.fragment.json): authored in the draft, always published. */
  gapFill?: GapFill;
  echo?: EchoLines;
}

/** 1.0.72: no date (packs are deterministic); the version is chosen by the owner. */
export interface LessonRelease {
  contentVersionCode: number;
  displayVersion: string;
}

/** Operator rights checklist recorded in the local project (never in the pack). */
export interface RightsChecklist {
  audioRights: boolean;
  lyricsRights: boolean;
  coverRights: boolean;
  offlineDownloadAllowed: boolean;
  demoAudioDisclosure: boolean;
  evidenceRef: string;
  notes: string;
  /**
   * Audio/cover credits are operator-owned project fields: the content-only
   * draft schema forbids `credits.audio` and `credits.cover` (there is no media
   * yet when the agent writes the draft), while `lesson.json` requires them.
   */
  audioCredit: string;
  coverCredit: string;
  completedAt?: string;
  completedBy?: string;
}

export interface LyricMark {
  lineId: string;
  startMs: number | null;
  endMs: number | null;
  /** true when this mark was reviewed against the current audio and line text. */
  reviewed: boolean;
  reviewedAudioSha: string | null;
  reviewedLineSha?: string | null;
  /** Where the timing came from (1.0.40); absent / null = made by hand (or before 1.0.40). */
  source?: MarkSource | null;
  /** 0..1 for imported / Whisper timings; null otherwise. */
  confidence?: number | null;
}

/** Origin of a lyric timing: the operator, imported `lyrics[].sync` of a draft, or the automatic Whisper sync. */
export type MarkSource = "manual" | "imported" | "whisper";

/** One row sent by the timeline when it saves (source/confidence optional: absent = manual). */
export interface MarkPatch {
  lineId: string;
  startMs: number | null;
  endMs: number | null;
  source?: MarkSource;
  confidence?: number | null;
}

/** What happened to the timings a draft carried on its lines (`lyrics[].sync`, 1.0.41). */
export interface LyricSyncReport {
  fileName: string;
  /** Lines that got an imported timing. */
  applied: number;
  /** …of which under the low-confidence threshold (yellow on the timeline). */
  lowConfidence: number;
  skipped: number;
  skippedReasons: Partial<Record<LyricSyncSkipReason, number>>;
  /** Lines the file lists as not found in its sources. */
  unmatched: number;
  lineCount: number;
  /** Set when the whole file was refused (the draft itself is imported anyway). */
  rejected: string | null;
  warnings: string[];
}

/** A sync file read for the timeline: checked, not applied yet (the timeline applies it as one undo step). */
export interface LyricSyncLoad {
  fileName: string;
  plan: LyricSyncPlan;
}

/** What the LRCLIB dialog searches for (1.0.42). */
export interface LrclibQuery {
  trackName: string;
  artistName?: string;
  albumName?: string;
  /** Audio duration in seconds: enables the exact-signature lookup (±2 s). */
  durationSec?: number | null;
}

/** One LRCLIB record, trimmed to what the studio uses. */
export interface LrclibRecord {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  durationSec: number | null;
  instrumental: boolean;
  hasPlainLyrics: boolean;
  /** LRC text (line timestamps); null = the record has no synced lyrics. */
  syncedLyrics: string | null;
}

/**
 * Story narration timing (1.0.15): one row per published story line, keyed by
 * the draft line id. Stored apart from the lyric marks and valid only for the
 * story audio it was made against (`audioSha`).
 */
export interface StoryMark {
  lineId: string;
  startMs: number | null;
  endMs: number | null;
  audioSha: string | null;
}

export interface Issue {
  path: string;
  message: string;
  severity: "error" | "warning";
}

export type ProjectState = "raw-imported" | "audio-selected" | "sync-incomplete" | "review-ready" | "approved";

export interface ExportSummary {
  exportId: string;
  projectId: string;
  songId: string;
  targetLanguage: TargetLanguage;
  title: string;
  versionCode: number;
  displayVersion: string;
  packPath: string;
  packSha256: string;
  packSize: number;
  encryptionKeyId: string;
  exportedAt: string;
  /** Tier written inside this pack (1.0.59; every pack carries one since 1.0.62). */
  accessTier: ContentAccessTier | null;
  fileState: "present" | "missing";
  superseded: boolean;
  publication: {
    packUrl: string;
    verifiedAt: string;
    publishedAt: string;
    remotePackSha256: string;
  } | null;
}

export interface ProjectSummary {
  projectId: string;
  /** Content profile: a song lesson or a ReeTalk dialogue. */
  kind: ContentKind;
  songId: string;
  targetLanguage: TargetLanguage;
  locale: string;
  title: string;
  artist: string;
  /** ReeTalk: the dialogue's category (library filter hint); absent for songs. */
  categoryId?: string;
  level: string;
  state: ProjectState;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  approvedBy: string | null;
  audio: {
    fileName: string;
    sha256: string;
    durationMs: number;
    bytes: number;
    mimeType: string;
    hasCover: boolean;
  } | null;
  lineCount: number;
  timedCount: number;
  reviewedCount: number;
  exportCount: number;
  latestExportVersion: number | null;
  issueCount: number;
  warningCount: number;
}

export interface PreflightGate {
  key: string;
  labelFa: string;
  labelEn: string;
  ok: boolean;
  detail: string;
}

export interface PreflightReport {
  projectId: string;
  canExport: boolean;
  gates: PreflightGate[];
  issues: Issue[];
  nextVersionCode: number;
  contentHash: string;
  timelineHash: string;
  audioSha256: string | null;
}

/**
 * The simple-name copy of the newest pack for the download host (1.0.35):
 * `<archive>/<lang>/<id>/<fileName>` next to the versioned archive files.
 */
export interface HostCopyInfo {
  /** e.g. `01.rdpack` (rule: src/shared/packNames.ts, same as the panel). */
  fileName: string;
  path: string;
  /** The export version the copy currently holds (always the newest export). */
  versionCode: number;
  sha256: string;
  /** False when the file was moved or deleted outside Studio (re-export or save the name again). */
  present: boolean;
}

export interface ProjectLanguage {
  /** The `contentLanguage` of the stored file (e.g. `tr`); the pack entry is `lang-<language>.json`. */
  language: string;
  addedAt: string;
  /** Canonical sha256 of the stored content (`hashJson`), the same way `content_hash` hashes the base. */
  sha256: string;
  /** The file name the operator chose (dialog or drop), for the list in Studio. */
  sourceName: string | null;
  /** The base content changed after this file was added: re-check the translation before the next export. */
  baseContentChanged: boolean;
}

export interface ProjectDetail {
  summary: ProjectSummary;
  /** Simple host file name chosen for this content id (null = versioned name only). */
  hostFileName: string | null;
  hostCopy: HostCopyInfo | null;
  /** Free / premium chosen for this content id (1.0.59); null = not chosen yet. */
  accessTier: ContentAccessTier | null;
  /** The stored draft: a song lesson or a ReeTalk dialogue (see `summary.kind`). */
  content: ProjectContent;
  /** Translated teaching-language files stored for this project (1.0.75); empty for ReeTalk. */
  languages: ProjectLanguage[];
  marks: LyricMark[];
  /** Story narration timing (song projects with a story audio; empty otherwise). */
  storyMarks: StoryMark[];
  media: MediaInfo | null;
  rights: RightsChecklist;
  rawSha256: string;
  rawJsonPath: string;
  contentEditedAt: string;
  revisionCount: number;
  issues: Issue[];
  warnings: Issue[];
  exports: ExportSummary[];
  preflight: PreflightReport;
}

export interface LibraryData {
  projects: ProjectSummary[];
  exports: ExportSummary[];
  archiveDir: string;
  dataDir: string;
  counts: { songs: number; projects: number; exports: number; published: number; missing: number };
}

export interface ImportOutcome {
  projectId: string;
  songId: string;
  title: string;
  issues: Issue[];
  warnings: Issue[];
  /** Present when the draft carried timings on its lines (`lyrics[].sync`). */
  lyricSync?: LyricSyncReport;
  /** A ReeView film JSON was dropped on the general import (1.0.50): open it in the ReeView section. */
  kind?: "reeview";
}

export interface ReeviewImportResult {
  projectId: string;
  title: string;
  replaced: boolean;
  cards: number;
  warnings: number;
  kept: string[];
}

/** What deleting a project removed (1.0.73: songs, ReeTalk dialogues and ReeView films). */
export interface ProjectRemoveOutcome {
  /** Export records of the project that were removed (ReeView keeps them inside the project file: its count). */
  exportsRemoved: number;
  /** The package folder in the archive (`<archive>/<lang>/<id>/`), or null when no archive was given. */
  packageDir: string | null;
  /** True when the package folder (packs, catalog.json, cover) was deleted too. */
  packagesDeleted: boolean;
  /** Other projects with the same content id: then the folder and the id's settings stay. */
  sharedWith: number;
}

export interface ReeviewExportResult {
  packPath: string;
  fileName: string;
  /** 1.0.72: "same" = the export produced byte for byte the file already there. */
  placement: PackPlacementKind;
  sha256: string;
  bytes: number;
  versionCode: number;
  clips: number;
  clipBytes: number;
  /** Access tier written into reeview.json (1.0.59; required since 1.0.62). */
  access: { tier: ContentAccessTier };
  /** Installed size on the phone: reeview.json stays, the clips can be removed (1.0.60). */
  storage?: PackStorage;
  /** `catalog.json` written next to the pack (1.0.73): the panel's record, read back from the pack. */
  catalogPath: string;
}

export interface ReeviewFfProgress {
  projectId: string;
  phase: "preview" | "cut" | "sync";
  fraction: number;
  cardId?: string;
  index?: number;
  total?: number;
  stored?: string;
}

export interface ReeviewFfCutResult {
  made: number;
  errors: string[];
  cancelled: boolean;
  state: import("./reeview").ReeviewState;
}

export interface ReeviewVideoProbe {
  durationMs?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  canDecodeVideo?: boolean;
  canDecodeAudio?: boolean;
  audioTracks?: import("./reeview").ReeviewAudioTrack[];
  /** The original-language track to cut from; null clears the choice. */
  audioTrackId?: number | null;
}

export interface ReeviewClipInput {
  startMs: number;
  endMs: number;
  videoKey: string;
  durationMs: number;
  width: number;
  height: number;
  videoCodec?: string;
  audioCodec?: string;
  /** The card's censor key the clip was cut with (1.0.56). */
  censorKey?: string;
}

/** Result of replacing a project's JSON with a new draft file. */
export interface ReplaceDraftOutcome {
  detail: ProjectDetail;
  /** Lines (song) or turns (ReeTalk) in the new draft. */
  total: number;
  added: number;
  removed: number;
  /** Lines/turns whose sung or spoken text changed: timing kept, review reset. */
  changed: number;
  timingsKept: number;
  /** Timings that followed their text to a new id (renumbered / inserted lines). */
  timingsMoved: number;
  /** Timings brought back from the parking (the line had disappeared earlier). */
  timingsRestored: number;
  /** Timings whose line is gone: parked, not deleted; they return with the line. */
  timingsParked: number;
  /** Story narration sync (songs; zeros for ReeTalk). */
  story: { total: number; kept: number; moved: number; restored: number; parked: number; needTiming: number };
  nextVersionCode: number;
  warnings: number;
  /** Present when the new draft carried timings on its lines (`lyrics[].sync`). */
  lyricSync?: LyricSyncReport;
}

/** One media file of a project, by content (undo / redo of media, 1.0.39). */
export interface MediaFileRef {
  sha256: string;
  extension: string;
}

export type MediaSlot = "audio" | "cover" | "story";

export interface MediaOutcome {
  media: MediaInfo;
  warnings: Issue[];
  durationSource: "container" | "decoder" | "unknown";
  /** Song audio import / «کاور از فایل آهنگ» (1.0.63): what happened with the picture in the song's metadata. */
  cover?: EmbeddedCoverReport;
}

/**
 * The cover embedded in the song file (ID3 APIC, M4A covr):
 * - `applied`: it is now the project cover;
 * - `same`: the project cover already is that picture;
 * - `kept`: the file has a picture, but a cover chosen by hand stays (use «کاور از فایل آهنگ» to take it);
 * - `none`: the file carries no picture;
 * - `unusable`: it has one the app cannot ship (`reason`: not JPG/PNG/WEBP, too large…).
 * `stale` (with `none` / `unusable`): the current cover came from the previous audio file.
 */
export interface EmbeddedCoverReport {
  status: "applied" | "same" | "kept" | "none" | "unusable";
  reason?: string;
  stale?: boolean;
  width?: number;
  height?: number;
  bytes?: number;
  extension?: "jpg" | "png" | "webp";
}

/** The version field of an export section (1.0.72): the newest version built on this computer and the one the field starts with. */
export interface PackVersionInfo {
  highest: number;
  suggested: number;
}

/** "new" = first file of this version; "same" = exactly the file that was already there; "replaced" = an unpublished version rebuilt. */
export type PackPlacementKind = "new" | "same" | "replaced";

export interface ExportOutcome {
  exportId: string;
  versionCode: number;
  displayVersion: string;
  packPath: string;
  /** 1.0.72: deterministic packs; "same" means the export produced byte for byte the file already there. */
  placement: PackPlacementKind;
  packSha256: string;
  packSize: number;
  /** `catalog.json` written next to the pack (1.0.73): the panel's record, read back from the pack. */
  catalogPath: string;
  catalog: PackCatalog;
  /** Readable cover written next to the pack (for the panel's image link), when there is one. */
  coverPath?: string;
  /** The same pack under the simple host file name, when one is set (1.0.35). */
  hostCopy?: HostCopyInfo;
  /** Set when the export succeeded but the host copy could not be written. */
  hostCopyError?: string;
  /** Song packs: whether lesson.json carries `release` (Settings). */
  releaseEmbedded?: boolean;
  /** Teacher voices (1.0.48): set when the draft has voices. */
  voicesPublished?: boolean;
  voicesSkippedReason?: string;
  voicesSkippedReasonFa?: string;
  /** Access tier written inside the pack (1.0.59; required since 1.0.62). */
  access?: { tier: ContentAccessTier };
  /** Installed size on the phone, split into the lesson that stays and the media the user can remove (1.0.60). */
  storage?: PackStorage;
  /** Practice v2 (1.0.61): what went into lesson.json (src/shared/practice.ts practiceSummary). */
  practice?: PracticeSummary;
  /** Teaching languages (1.0.75): `lang-XX.json` entries that went into the pack. */
  languagesPublished?: string[];
  /** A stored language file that could not go into this pack (schema, identity or line ids); the pack ships without it. */
  languagesSkipped?: { language: string; reason: string }[];
  /** The base content changed after a language file was added: shipped as is, but the translation may be behind. */
  languagesStale?: { language: string; missing: number; extra: number }[];
  /** Web sidecar (1.0.75): `vXXXXXX.web/` next to the pack — lesson.json + sync.json + audio (+ language files). */
  webBundlePath?: string;
  /** Set when the pack shipped but the web folder could not be written. */
  webBundleError?: string;
  verification: {
    packLength: number;
    packSha256: string;
    audioSha256: string;
    lessonSchemaOk: boolean;
    zipEntries: string[];
    nonceBase64url: string;
  };
}

export interface RescanReport {
  scanned: number;
  present: number;
  missing: string[];
  orphans: string[];
  warnings: string[];
}

export interface StatsScope {
  scope: "latest-published" | "latest-exported" | "drafts" | "all-versions";
  targetLanguage?: TargetLanguage | "all";
}

export interface LanguageStats {
  targetLanguage: TargetLanguage;
  songs: number;
  versions: number;
  uniqueLexemes: number;
  lexemeEntries: number;
  sentences: number;
  grammarCards: number;
  notes: number;
  lyricLines: number;
  questions: number;
  vocabTables: number;
  published: number;
  missingFiles: number;
}

export interface StatsReport {
  generatedAt: string;
  scope: StatsScope["scope"];
  targetLanguage: TargetLanguage | "all";
  sourcesHash: string;
  songs: number;
  versions: number;
  languages: LanguageStats[];
  notices: string[];
}

export interface AppInfo {
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  dataDir: string;
  archiveDir: string;
  safeStorage: boolean;
}

export interface StagedBundle {
  folder: string;
  packPath: string;
  /** `catalog.json` copied next to the pack, when the archive has one for this version (1.0.73). */
  catalogPath?: string;
  /** Readable cover copied next to the pack, when the export has one. */
  coverPath?: string;
  /** The pack copied under the simple host file name too (1.0.35), when one is set. */
  hostCopyPath?: string;
  /** The `vXXXXXX.web/` folder copied next to the pack (1.0.75), when the export wrote one. */
  webBundlePath?: string;
  packSha256: string;
}

export interface PublicationOutcome {
  exportId: string;
  packUrl: string;
  remotePackSha256: string;
  verifiedAt: string;
  publishedAt: string;
}

export type ThemeMode = "dark" | "light" | "system";

export interface Settings {
  archiveDir: string;
  lang: "fa" | "en";
  theme: ThemeMode;
  reducedMotion: boolean;
  /**
   * «نام اپراتور» (1.0.55): who made a work package (.rdwork). Written with the
   * date into every package and shown in the studio when it is imported.
   */
  operatorName: string;
  /** Folder of the last saved work package (the save dialog opens there). */
  workDir?: string;
  lastProjectId?: string;
  complianceAckAt?: string;
}

/* ---- Automatic sync: story narration (1.0.16) and ReeTalk turns (1.0.18) ---- */

export interface AutoSyncModelStatus {
  id: AutoSyncModelId;
  labelFa: string;
  labelEn: string;
  bytes: number;
  recommended: boolean;
  downloaded: boolean;
  /** Bytes of an interrupted download that the next download resumes from. */
  partialBytes: number;
}

/** The neural vocal separator for the song lyric sync (1.0.37). */
export interface VocalSeparatorStatus {
  /** stems-split is installed with the app. */
  engineAvailable: boolean;
  engineBuild: string;
  model: {
    id: string;
    labelFa: string;
    labelEn: string;
    creditEn: string;
    bytes: number;
    downloaded: boolean;
    partialBytes: number;
  };
  threads: number;
}

export interface AutoSyncStatus {
  /** whisper-cli is installed with the app. */
  engineAvailable: boolean;
  engineBuild: string;
  models: AutoSyncModelStatus[];
  busy: "idle" | "downloading" | "transcribing" | "separating";
  threads: number;
  separator: VocalSeparatorStatus;
}

export type AutoSyncPhase = "download" | "prepare" | "separate" | "transcribe" | "align";

export interface AutoSyncProgressEvent {
  phase: AutoSyncPhase;
  /** 0..100 */
  percent: number;
  receivedBytes?: number;
  totalBytes?: number;
  bytesPerSecond?: number;
}

export interface AutoSyncRunInput {
  /** 16-bit mono PCM: the story narration (song project) or the dialogue recording (ReeTalk). */
  pcm: Uint8Array;
  sampleRate: number;
  modelId: AutoSyncModelId;
  /** Ignore the cached recognition of this narration and run whisper again. */
  fresh?: boolean;
  /**
   * Song projects: what to sync. `story` (default) = the story narration,
   * `lyrics` = the sung lyric lines on the song audio (1.0.36). Ignored for ReeTalk.
   */
  target?: "story" | "lyrics" | "voices";
  /** The PCM is the isolated vocal of the song (kept apart in the recognition cache). */
  vocals?: boolean;
  /**
   * Which isolation made the vocal (1.0.37): absent = the 1.0.36 DSP
   * isolation, otherwise the separator tag, e.g. `roformer-kim-fast`.
   * Each source has its own recognition cache.
   */
  vocalSource?: string;
}

/** Song audio for the neural vocal separator (1.0.37). */
export interface AutoSyncSeparateInput {
  /** Interleaved 16-bit PCM of the song as decoded by the renderer. */
  pcm: Uint8Array;
  sampleRate: number;
  channels: 1 | 2;
  quality: SeparatorQuality;
  /** Separate again even when this song already has a cached vocal. */
  fresh?: boolean;
}

export interface AutoSyncSeparateResult {
  /** WAV of the separated vocal (44.1 kHz stereo, 16-bit). */
  wav: Uint8Array;
  cached: boolean;
  elapsedMs: number;
  quality: SeparatorQuality;
  threads: number;
}

export interface AutoSyncRunResult extends AutoSyncProposal {
  /** `story` / `lyrics` for a song project, `dialogue` for a ReeTalk project. */
  mode: AutoSyncMode;
  modelId: AutoSyncModelId;
  language: string;
  /** Recognition came from the cache of this exact narration + model. */
  cached: boolean;
  elapsedMs: number;
  durationMs: number;
}

/** Menu commands sent to the renderer. */
export type AppCommand = "import-draft" | "import-work" | "new-project" | "open-settings" | "open-stats";

export interface StudioApi {
  app: {
    info(): Promise<AppInfo>;
    rescan(): Promise<RescanReport>;
    openExternal(url: string): Promise<void>;
    showItemInFolder(target: string): Promise<void>;
    saveTextFile(options: { defaultName: string; contents: string; filters?: { name: string; extensions: string[] }[] }): Promise<string | null>;
    onLibraryChanged(cb: () => void): () => void;
    onCommand(cb: (command: AppCommand) => void): () => void;
  };
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<Settings>;
    pickFolder(title: string): Promise<string | null>;
  };
  library: {
    list(): Promise<LibraryData>;
  };
  /** Work package `.rdwork` (1.0.55): the operator's hand-off to the studio, both editions. */
  work: {
    /**
     * Save dialog, then the sealed, signed package of this song; null when
     * cancelled. The studio names the operator fingerprints it goes to
     * (1.0.57); an operator package always goes to the studio.
     */
    export(projectId: string, note: string, recipients?: string[]): Promise<WorkExportOutcome | null>;
    /** Open (or take the dropped) package and show who made it; nothing changes yet. */
    preview(file?: File): Promise<WorkPreview | null>;
    /** Import the previewed package (creates the project or updates the same song). */
    import(ticket: string, confirm?: WorkImportConfirm): Promise<WorkImportOutcome>;
    /** The last package this project came from. */
    origin(projectId: string): Promise<WorkOrigin | null>;
    /** This app's work-package key (fingerprint only; 1.0.57). */
    identity(): Promise<WorkIdentityInfo>;
    /** Operator: replace the key pair (the studio then sees a new fingerprint). */
    resetIdentity(): Promise<WorkIdentityInfo>;
    /** Operator: save the public identity card (.rdid) for the studio; null when cancelled. */
    saveIdentityCard(): Promise<string | null>;
    /** Studio: the operator keys it knows. */
    operators(): Promise<WorkOperatorRecord[]>;
    /** Studio: add an operator from an identity card (dialog or dropped file); null when cancelled. */
    addOperatorCard(file?: File): Promise<WorkOperatorRecord | null>;
    setOperatorStatus(fingerprint: string, status: WorkOperatorStatus): Promise<WorkOperatorRecord[]>;
    removeOperator(fingerprint: string): Promise<WorkOperatorRecord[]>;
  };
  projects: {
    /** Open dialog, or import `file` when a draft was dropped onto the window. */
    importDraft(file?: File): Promise<ImportOutcome | null>;
    createEmpty(input: { songId: string; title: string; artist: string; targetLanguage: TargetLanguage; locale: string; level: Level }): Promise<ImportOutcome>;
    get(projectId: string): Promise<ProjectDetail>;
    saveContent(projectId: string, content: ProjectContent): Promise<ProjectDetail>;
    /** Pick a new draft file for this project (same id + profile); null when cancelled. */
    replaceDraft(projectId: string): Promise<ReplaceDraftOutcome | null>;
    saveRights(projectId: string, rights: RightsChecklist): Promise<ProjectDetail>;
    /** Simple file name for the download host (e.g. "01" → 01.rdpack); null/"" turns it off. */
    setHostFileName(projectId: string, fileName: string | null): Promise<ProjectDetail>;
    /** Free / premium for the next exports (1.0.59); null clears the choice. */
    setAccess(projectId: string, tier: ContentAccessTier | null): Promise<ProjectDetail>;
    /**
     * Store a translated teaching-language content file for this project
     * (1.0.75): the file's own `contentLanguage` names the language; null when
     * the dialog was cancelled.
     */
    addLanguage(projectId: string, file?: File): Promise<ProjectDetail | null>;
    /** Remove a stored teaching-language file; the pack keeps the rest. */
    removeLanguage(projectId: string, language: string): Promise<ProjectDetail>;
    /** Open the package folder (`<archive>/<lang>/<id>/`, created if missing) in the file manager; returns its path. */
    openFolder(projectId: string): Promise<string>;
    /** Delete the project and its export records; `deletePackages` also deletes its package folder in the archive (1.0.73). */
    remove(projectId: string, options?: { deletePackages?: boolean }): Promise<ProjectRemoveOutcome>;
  };
  media: {
    /**
     * Open dialog (starting in the last folder used), or — when `file` is
     * given — import a file dropped onto the zone. The preload resolves the
     * dropped File to its path; the main process re-validates it.
     */
    selectAudio(projectId: string, file?: File): Promise<MediaOutcome | null>;
    selectCover(projectId: string, file?: File): Promise<MediaOutcome | null>;
    removeCover(projectId: string): Promise<MediaOutcome>;
    /** «کاور از فایل آهنگ» (1.0.63): the picture in the song file's metadata becomes the cover. */
    coverFromAudio(projectId: string): Promise<MediaOutcome>;
    selectStoryAudio(projectId: string, file?: File): Promise<MediaOutcome | null>;
    removeStoryAudio(projectId: string): Promise<MediaOutcome>;
    /**
     * Undo / redo of a media change: put an earlier file back into `slot`
     * (`null` empties the cover / story slot). Earlier files are kept in the
     * project's media-history folder whenever a file is replaced or removed.
     */
    restore(projectId: string, slot: MediaSlot, target: MediaFileRef | null): Promise<MediaOutcome>;
    reportDuration(projectId: string, durationMs: number, kind?: "audio" | "story-audio"): Promise<MediaOutcome>;
    playUrl(projectId: string, kind: "audio" | "cover" | "story-audio"): Promise<string | null>;
    bytes(projectId: string, kind: "audio" | "cover" | "story-audio"): Promise<ArrayBuffer | null>;
    /**
     * Speak `text` with the OS voice. Used by the story editor to preview the
     * narration of a story page; never writes or transmits anything.
     */
    speak(input: { text: string; lang: string }): Promise<boolean>;
  };
  marks: {
    save(projectId: string, marks: MarkPatch[]): Promise<ProjectDetail>;
    distribute(projectId: string): Promise<ProjectDetail>;
    setReviewed(projectId: string, lineIds: string[], reviewed: boolean): Promise<ProjectDetail>;
    /** Pick a synced draft and check its `lyrics[].sync` against the song (null = cancelled). Nothing is written. */
    loadLyricSync(projectId: string): Promise<LyricSyncLoad | null>;
    /** Search synced lyrics on LRCLIB (online, only on request). Only the timestamps are used. */
    searchLrclib(query: LrclibQuery): Promise<LrclibRecord[]>;
  };
  /** Story narration sync: same shape as `marks`, timed against `media.storyAudio`. */
  storyMarks: {
    save(projectId: string, marks: { lineId: string; startMs: number | null; endMs: number | null }[]): Promise<ProjectDetail>;
    distribute(projectId: string): Promise<ProjectDetail>;
  };
  /** Automatic story sync with local Whisper (1.0.16). */
  autoSync: {
    status(): Promise<AutoSyncStatus>;
    downloadModel(modelId: AutoSyncModelId): Promise<AutoSyncStatus>;
    deleteModel(modelId: AutoSyncModelId): Promise<AutoSyncStatus>;
    run(projectId: string, input: AutoSyncRunInput): Promise<AutoSyncRunResult>;
    /** Vocal separator (1.0.37): download/delete its model, separate a song's vocal. */
    downloadSeparator(): Promise<AutoSyncStatus>;
    deleteSeparator(): Promise<AutoSyncStatus>;
    separate(projectId: string, input: AutoSyncSeparateInput): Promise<AutoSyncSeparateResult>;
    cancel(): Promise<void>;
    onProgress(callback: (event: AutoSyncProgressEvent) => void): () => void;
  };
  /** Gemini speech generation with the operator's own API key (1.0.20). */
  tts: {
    status(): Promise<TtsStatus>;
    setModel(model: TtsModelId): Promise<TtsStatus>;
    plan(projectId: string, target: TtsTarget): Promise<TtsPlan>;
    generate(projectId: string, input: TtsGenerateInput): Promise<TtsGenerateResult>;
    cancel(): Promise<void>;
    /** Short MP3 sample of one studio voice (cached after the first time). */
    voiceSample(voice: TtsVoiceName): Promise<ArrayBuffer>;
    /** Re-encode the project's WAV audio / story audio as MP3 128 kbps. */
    convertWav(projectId: string, kind: "audio" | "story-audio"): Promise<Mp3ConvertResult>;
    onProgress(callback: (event: TtsProgressEvent) => void): () => void;
  };
  /** Google AI Studio keys, any number per kind: speech (TTS) and cover images (1.0.22). */
  keys: {
    status(kind: ApiKeyKind): Promise<KeyListStatus>;
    /** Store (encrypted) one or more keys pasted together. Keys never come back to the renderer. */
    add(kind: ApiKeyKind, keys: string): Promise<KeyAddResult>;
    remove(kind: ApiKeyKind, slot: number): Promise<KeyListStatus>;
    /** Forget the "quota used up" / "invalid" mark of a key (e.g. after enabling billing). */
    reset(kind: ApiKeyKind, slot: number): Promise<KeyListStatus>;
    /** Checks one stored key and the selected model without spending quota. */
    test(kind: ApiKeyKind, slot: number): Promise<KeyTestResult>;
    testAll(kind: ApiKeyKind): Promise<KeyTestResult[]>;
  };
  /** ReeTalk cover illustrations with Gemini image models (1.0.22). */
  image: {
    status(): Promise<ImageStatus>;
    setOptions(options: { model?: ImageModelId; size?: ImageSize }): Promise<ImageStatus>;
    plan(projectId: string): Promise<CoverPlan>;
    /** The free text model reads the dialogue and writes the scene (not saved until generate/save). */
    writeScene(projectId: string): Promise<CoverSceneResult>;
    saveScene(projectId: string, scene: string): Promise<void>;
    /** Paid request: one image, cut to 5:3. Not attached until `apply`. */
    generate(projectId: string, input: { scene: string; prompt?: string }): Promise<CoverCandidate>;
    apply(projectId: string, token: string): Promise<MediaOutcome>;
    cancel(): Promise<void>;
    onProgress(callback: (event: ImageProgressEvent) => void): () => void;
  };
  review: {
    approve(projectId: string, input: { approver: string; note: string }): Promise<ProjectDetail>;
    revoke(projectId: string): Promise<ProjectDetail>;
  };
  exports: {
    /** One-click export: the key and the version are resolved by the app. */
    /**
     * 1.0.72: `versionCode` is the owner's version (omitted = rebuild the newest built one); `replaceVersion`
     * rebuilds a version whose file has other bytes (only for a version never published).
     */
    quick(
      projectId: string,
      input?: { displayVersion?: string; access?: ContentAccessTier; versionCode?: number; replaceVersion?: boolean },
    ): Promise<ExportOutcome>;
    /** The version field of the export section (1.0.72). */
    versionInfo(projectId: string): Promise<PackVersionInfo>;
    preflight(projectId: string): Promise<PreflightReport>;
    run(
      projectId: string,
      options: {
        encryptionKeyId: string;
        displayVersion: string;
      },
    ): Promise<ExportOutcome>;
    verify(exportId: string): Promise<PreflightReport & { verified: boolean; detail: string[] }>;
    stage(exportId: string): Promise<StagedBundle | null>;
    /** Check that the hosted `.rdpack` at `packUrl` is exactly this version, then record it as published. */
    publish(exportId: string, packUrl: string): Promise<PublicationOutcome>;
    openFolder(exportId: string): Promise<void>;
  };
  stats: {
    get(scope: StatsScope): Promise<StatsReport>;
    save(scope: StatsScope, format: "csv" | "json"): Promise<string | null>;
  };
  /** Reels / social content builder (1.0.45). Never part of a draft or pack. */
  reels: {
    load(projectId: string): Promise<ReelsDoc>;
    save(projectId: string, doc: ReelsDoc): Promise<ReelsDoc>;
    /**
     * Copy videos / images into the reels store: the open dialog (several
     * images at once) or — when `files` is given — files dropped onto the zone.
     * Empty when cancelled.
     */
    importMedia(kind: ReelAssetKind, files?: File[]): Promise<ReelAsset[]>;
    /** Stored assets by id (missing ones are left out). */
    describe(assets: { assetId: string; name: string }[]): Promise<ReelAsset[]>;
    /** Save dialog for a rendered video / frame; returns the path or null. */
    saveOutput(input: { bytes: ArrayBuffer; defaultName: string; kind: "mp4" | "png" }): Promise<string | null>;
  };
  /** Teacher voices (1.0.48): box recordings, the single recording and its bounds (the box texts live in the content). */
  voices: {
    state(projectId: string): Promise<VoicesState>;
    /** A separate recording for one box: open dialog (or the dropped file); null when cancelled. */
    importBox(projectId: string, boxId: string, file?: File): Promise<VoicesState | null>;
    removeBox(projectId: string, boxId: string): Promise<VoicesState>;
    /** The single recording of all boxes; null when cancelled. */
    importSource(projectId: string, file?: File): Promise<VoicesState | null>;
    removeSource(projectId: string): Promise<VoicesState>;
    /** Box boundaries in the single recording; confirmed and manual ones are only replaced with `overwrite`. */
    saveBounds(projectId: string, entries: VoiceBoundInput[], overwrite?: boolean): Promise<{ applied: number; kept: number; state: VoicesState }>;
    /** Box slices of the single recording (16-bit mono PCM), each stored as the box's own MP3. */
    cut(projectId: string, input: { sampleRate: number; slices: { boxId: string; pcm: Uint8Array }[] }): Promise<VoicesState>;
    /** A take recorded in the Studio (16-bit mono PCM): one box's voice, or the single recording of every box (1.0.49). */
    record(projectId: string, input: { target: "source" | string; sampleRate: number; pcm: Uint8Array }): Promise<VoicesState>;
    setVoice(projectId: string, voice: TtsVoiceName | null): Promise<VoicesState>;
    ttsPlan(projectId: string, voice?: TtsVoiceName): Promise<VoicesTtsPlan>;
    /** One Gemini request for every box; progress on `tts.onProgress`, `tts.cancel` stops it. */
    ttsGenerate(projectId: string, input: VoicesTtsInput): Promise<VoicesTtsResult>;
    /** Save the teacher's recording sheet (.txt); the path or null. */
    saveSheet(projectId: string): Promise<string | null>;
  }
  /** ReeView: films and animations (1.0.50, docs/interop/REEVIEW_FA.md). */
  reeview: {
    list(): Promise<import("./reeview").ReeviewSummary[]>;
    state(projectId: string): Promise<import("./reeview").ReeviewState>;
    importDraft(file?: File): Promise<ReeviewImportResult | null>;
    /** Delete the film project, its clips and previews; `deletePackages` also deletes its package folder (1.0.73). */
    remove(projectId: string, options?: { deletePackages?: boolean }): Promise<ProjectRemoveOutcome>;
    /**
     * `renamed`: id changes from `renumberDraft` (cards added or removed), so times, clips and marks follow.
     * `timing` (1.0.53): the pinned / needs-fix lists and the map saved with the draft.
     */
    saveDraft(
      projectId: string,
      draft: import("./reeview").ReeviewDraft,
      renamed?: Record<string, string>,
      timing?: Partial<import("./reeview").ReeviewTiming>,
    ): Promise<import("./reeview").ReeviewState>;
    timing(projectId: string, input: Partial<import("./reeview").ReeviewTiming>): Promise<import("./reeview").ReeviewState>;
    /** Undo / redo (1.0.53): an earlier draft with its subtitle times, marks, map and the clips of returning cards. */
    restore(projectId: string, input: import("./reeview").ReeviewRestoreRequest): Promise<import("./reeview").ReeviewState>;
    linkVideo(projectId: string, file?: File): Promise<import("./reeview").ReeviewState | null>;
    videoProbe(projectId: string, probe: ReeviewVideoProbe): Promise<import("./reeview").ReeviewState>;
    storeClip(projectId: string, cardId: string, bytes: Uint8Array, meta: ReeviewClipInput): Promise<import("./reeview").ReeviewState>;
    /** Saves the edited film JSON (with the synced times) where the operator chooses. */
    saveJson(projectId: string): Promise<string | null>;
    /** Seals reeview.json + the clips into `<archive>/<lang>/<movieId>/v000003.rdpack` (1.0.72: the owner's version, deterministic bytes). */
    exportPack(projectId: string, access?: ContentAccessTier, version?: { versionCode?: number; replaceVersion?: boolean }): Promise<ReeviewExportResult>;
    /** The version field of the ReeView export (1.0.72). */
    packVersion(projectId: string): Promise<PackVersionInfo>;
    /** Free / premium for this film's next packs (1.0.59); null clears it. */
    setAccess(projectId: string, tier: ContentAccessTier | null): Promise<import("./reeview").ReeviewState>;
    /** The renderer could not decode the film: let ffmpeg read it instead (1.0.52). */
    useFfmpeg(projectId: string): Promise<import("./reeview").ReeviewState>;
    /** Builds the timeline preview of a film only ffmpeg reads. */
    buildPreview(projectId: string): Promise<import("./reeview").ReeviewState>;
    /** Cuts the cards from the original film with ffmpeg (main process). */
    cutWithFfmpeg(projectId: string, cardIds: string[], size: "720" | "540"): Promise<ReeviewFfCutResult>;
    cancelFfmpeg(): Promise<void>;
    /**
     * 1.0.58: the whole subtitle file the JSON came from, for the automatic sync ("pick" opens a dialog
     * unless a file is dropped; "forget" goes back to the card sentences). Null when the dialog was closed.
     */
    syncSubtitle(projectId: string, action: "pick" | "forget", file?: File): Promise<import("./reeview").ReeviewState | null>;
    /** 1.0.58: listens to the film and proposes a map (nothing changes until the renderer applies it). */
    autoSync(projectId: string): Promise<import("./reeviewSync").ReeviewSyncSuggestion>;
    /** Social reels made from this film's cards (1.0.54); never part of the JSON or the pack. */
    loadReels(projectId: string): Promise<RvReelsDoc>;
    saveReels(projectId: string, doc: RvReelsDoc): Promise<RvReelsDoc>;
    onProgress(callback: (progress: ReeviewFfProgress) => void): () => void;
  };
}

export interface VoiceBoundInput {
  boxId: string;
  startMs: number;
  endMs: number;
  source: VoiceBoundSource;
  confidence?: number;
  confirmed?: boolean;
}

/** A video or image in the reels store (`url` loads it in the renderer). */
export interface ReelAsset {
  assetId: string;
  kind: ReelAssetKind;
  name: string;
  bytes: number;
  url: string;
}
