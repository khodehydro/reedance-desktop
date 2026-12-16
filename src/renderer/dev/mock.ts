import { planLyricSync, splitDraftSync } from "@shared/lyricsync";
import type {
  DraftContent,
  ExportOutcome,
  ExportSummary,
  KeyRecord,
  LibraryData,
  LyricMark,
  StoryMark,
  MediaInfo,
  PreflightGate,
  PreflightReport,
  HostCopyInfo,
  ProjectDetail,
  ProjectSummary,
  ReetalkDraft,
  RightsChecklist,
  Settings,
  StatsReport,
  StudioApi,
} from "@shared/types";
import { checkStorySync, storyTimingLines } from "@shared/storyTiming";
import { highlightCount } from "@shared/highlights";
import { workFileName } from "@shared/work";
import { EDITION } from "@shared/edition";
import { normalizeReelsDoc, REEL_ASSET_ID } from "@shared/reels";
import { normalizeRvReelsDoc, rekeyRvReels } from "@shared/reeviewReels";
import { censorKey, keptDurationMs } from "@shared/reeviewCensor";
import { alignSubtitles, draftCues, quantizeDb, speechActivity, SPEECH_FRAME_MS } from "@shared/reeviewSync";
import {
  classReadiness,
  classTrackOrder,
  emptyClassStore,
  mergeClassTimings,
  resolveClassTimings,
  type ClassState,
  type ClassStoreDoc,
} from "@shared/classStore";
import { classChunks, classSegmentKeys, estimateSegmentMs } from "@shared/songClass";
import { makeDemoClass } from "./demoClass";
import { makeDemoVoices } from "./demoVoices";
import { emptyVoicesStore, voicesReadiness, type VoicesState, type VoicesStoreDoc } from "@shared/voicesStore";
import { estimateBoxMs, validateVoicesSemantics, voiceScriptBoxes } from "@shared/songVoices";
import { ruleContext } from "@shared/songClass";
import { normalizeHostFileName } from "@shared/packNames";
import type { ContentAccessTier } from "@shared/access";
import { practiceSummary } from "@shared/practice";
import { DEFAULT_DOWNLOADER_OPTIONS, type DownloadProgress, type DownloadResult, type DownloaderOptions, type DownloaderStatus } from "@shared/songDownload";
import { AUTO_SYNC_MODELS, energyEnvelope, proposeTimings, type AutoSyncModelId, type WhisperWord } from "@shared/autoSync";
import { SEPARATOR_ENGINE_BUILD, SEPARATOR_MODEL, wavInterleaved } from "@shared/vocalSeparator";
import type { AutoSyncProgressEvent, MediaSlot, ReelAsset } from "@shared/types";

/** Deterministic 64-hex stand-in for a file hash (the preview has no file bytes). */
function fakeSha(seed: string): string {
  let out = "";
  for (let round = 0; out.length < 64; round += 1) {
    let hash = 0x811c9dc5 ^ round;
    for (let index = 0; index < seed.length; index += 1) hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193) >>> 0;
    out += hash.toString(16).padStart(8, "0");
  }
  return out.slice(0, 64);
}
import { LANGUAGE_META, type TargetLanguage } from "@shared/types";
import {
  DEFAULT_TTS_MODEL,
  autoVoices,
  estimateSeconds,
  narratorVoice,
  ttsRequestCount,
  ttsText,
  type TtsModelId,
  type TtsProgressEvent,
  type ApiKeyKind,
  type KeyListStatus,
  type TtsStatus,
} from "@shared/tts";
import {
  DEFAULT_IMAGE_MODEL,
  DEFAULT_IMAGE_SIZE,
  fallbackScene,
  imagePrice,
  sizeFor,
  type ImageModelId,
  type ImageProgressEvent,
  type ImageSize,
} from "@shared/image";
import reetalkDemo from "../../../tests/fixtures/reetalk-en-t01-s01.json";
import reeviewDemo from "../../../contracts/fixtures/reeview-lighthouse.reeview.json";
import {
  anchorsOf,
  IDENTITY_MAP,
  isReeviewDraft,
  originalTimesOf,
  reeviewRules,
  rekeyIds,
  rekeyTiming,
  summaryOf,
  type ReeviewDraft,
  type ReeviewProjectDoc,
  type ReeviewState,
} from "@shared/reeview";

/**
 * Browser-only preview bridge.
 *
 * `npm run dev` serves the renderer outside Electron so the layout can be
 * reviewed in a browser. This mock keeps every gate and every mutation in
 * memory and never touches a real file. It is never bundled into the packaged
 * app path (the preload bridge always wins when `window.reedance` exists) and
 * the UI shows a "browser preview" banner whenever it is active.
 */
const SETTINGS: Settings = {
  archiveDir: "(browser preview) no archive on disk",
  lang: "fa",
  theme: "dark",
  reducedMotion: false,
  allowTestKeys: true,
  operatorName: "",
  defaultManifestBaseUrl: "https://content.example.com/reedance",
};

const NOW = new Date().toISOString();

export function makeDemoContent(): DraftContent {
  const lines: DraftContent["lyrics"] = [
    {
      id: "line-1",
      text: "Streetlights paint the empty road",
      translationFa: "چراغ‌های خیابان جادهٔ خالی را رنگ می‌زنند",
      translationEn: "Streetlights colour the empty road",
      tokens: [
        { surface: "Streetlights", translationFa: "چراغ‌های خیابان", translationEn: "street lamps" },
        { surface: "paint", translationFa: "رنگ می‌زنند", translationEn: "colour", lexemeId: "en:paint" },
        { surface: "the", translationFa: "—", translationEn: "the article" },
        { surface: "empty", translationFa: "خالی", translationEn: "empty", lexemeId: "en:empty" },
        { surface: "road", translationFa: "جاده", translationEn: "road", lexemeId: "en:road" },
      ],
    },
    {
      id: "line-2",
      text: "I keep your voice inside my head",
      translationFa: "صدایت را در سرم نگه می‌دارم",
      translationEn: "I hold your voice in my mind",
      tokens: [
        { surface: "I", translationFa: "من", translationEn: "I" },
        { surface: "keep", translationFa: "نگه می‌دارم", translationEn: "keep", lexemeId: "en:keep" },
        { surface: "your", translationFa: "ـَت", translationEn: "your" },
        { surface: "voice", translationFa: "صدا", translationEn: "voice", lexemeId: "en:voice" },
        { surface: "inside", translationFa: "درون", translationEn: "inside" },
        { surface: "my", translationFa: "ـَم", translationEn: "my" },
        { surface: "head", translationFa: "سر", translationEn: "head", lexemeId: "en:head" },
      ],
    },
    {
      id: "line-3",
      text: "Every quiet step is a promise",
      translationFa: "هر قدم آرام یک وعده است",
      translationEn: "Each calm step is a promise",
      tokens: [
        { surface: "Every", translationFa: "هر", translationEn: "every" },
        { surface: "quiet", translationFa: "آرام", translationEn: "calm", lexemeId: "en:quiet" },
        { surface: "step", translationFa: "قدم", translationEn: "step", lexemeId: "en:step" },
        { surface: "is", translationFa: "است", translationEn: "is" },
        { surface: "a", translationFa: "یک", translationEn: "a" },
        { surface: "promise", translationFa: "وعده", translationEn: "promise", lexemeId: "en:promise" },
      ],
    },
    {
      id: "line-4",
      text: "We are learning how to stay",
      translationFa: "ما داریم یاد می‌گیریم چطور بمانیم",
      translationEn: "We are learning to remain",
      tokens: [
        { surface: "We", translationFa: "ما", translationEn: "we" },
        { surface: "are", translationFa: "هستیم", translationEn: "are" },
        { surface: "learning", translationFa: "یاد می‌گیریم", translationEn: "learning", lexemeId: "en:learn" },
        { surface: "how", translationFa: "چگونه", translationEn: "how" },
        { surface: "to", translationFa: "که", translationEn: "to" },
        { surface: "stay", translationFa: "بمانیم", translationEn: "stay", lexemeId: "en:stay" },
      ],
    },
    {
      id: "line-5",
      text: "Midnight avenue, hold the light",
      translationFa: "خیابان نیمه‌شب، نور را نگه دار",
      translationEn: "Midnight avenue, keep the light",
      tokens: [
        { surface: "Midnight", translationFa: "نیمه‌شب", translationEn: "midnight", lexemeId: "en:midnight" },
        { surface: "avenue", translationFa: "خیابان", translationEn: "avenue", lexemeId: "en:avenue" },
        { surface: "hold", translationFa: "نگه دار", translationEn: "hold", lexemeId: "en:keep" },
        { surface: "the", translationFa: "—", translationEn: "the article" },
        { surface: "light", translationFa: "نور", translationEn: "light", lexemeId: "en:light" },
      ],
    },
    {
      id: "line-6",
      text: "Tomorrow starts inside this room",
      translationFa: "فردا از درون همین اتاق شروع می‌شود",
      translationEn: "Tomorrow begins in this room",
      tokens: [
        { surface: "Tomorrow", translationFa: "فردا", translationEn: "tomorrow" },
        { surface: "starts", translationFa: "شروع می‌شود", translationEn: "begins" },
        { surface: "inside", translationFa: "درون", translationEn: "inside" },
        { surface: "this", translationFa: "این", translationEn: "this" },
        { surface: "room", translationFa: "اتاق", translationEn: "room", lexemeId: "en:room" },
      ],
    },
  ];

  return {
    draftSchemaVersion: 1,
    songId: "midnight-avenue",
    targetLanguage: "en",
    locale: "en-GB",
    title: "Midnight Avenue",
    artist: "Reedance Originals",
    level: "B1",
    createdAt: NOW,
    generator: "Reedance content agent (demo fixture)",
    sources: {
      lyrics: { description: "Original demo lyrics written for this repository", rightsStatus: "documented" },
      lesson: { description: "Lesson written by the content agent", rightsStatus: "documented" },
    },
    credits: {
      lyrics: "Original demo text — Reedance",
      noticeFa: "این درس برای نمایش جریان کاری استودیو ساخته شده است.",
      noticeEn: "This lesson exists to demonstrate the studio workflow.",
    },
    disclaimerFa: "صدای این نمونه تولیدشده و بی‌کلام است و متن آن خوانده نشده است.",
    disclaimerEn: "The demo audio is instrumental; the lyrics are not sung.",
    lyrics: lines,
    story: {
      title: "A quiet night on the avenue",
      pages: [
        {
          id: "page-1",
          lines: [
            {
              id: "page-1-line-1",
              text: "The street is empty after midnight.",
              translationFa: "بعد از نیمه‌شب خیابان خالی است.",
              translationEn: "The street is empty after midnight.",
              tokens: [
                { surface: "The", translationFa: "—", translationEn: "the" },
                { surface: "street", translationFa: "خیابان", translationEn: "street", lexemeId: "en:room" },
                { surface: "is", translationFa: "است", translationEn: "is" },
                { surface: "empty", translationFa: "خالی", translationEn: "empty", lexemeId: "en:empty" },
                { surface: "after", translationFa: "بعد از", translationEn: "after" },
                { surface: "midnight.", translationFa: "نیمه‌شب.", translationEn: "midnight", lexemeId: "en:midnight" },
              ],
            },
            {
              id: "page-1-line-2",
              text: "A lone figure keeps the light on.",
              translationFa: "شخصی تنها نور را روشن نگه می‌دارد.",
              translationEn: "A lone figure keeps the light on.",
              tokens: [
                { surface: "A", translationFa: "یک", translationEn: "a" },
                { surface: "lone", translationFa: "تنها", translationEn: "lone" },
                { surface: "figure", translationFa: "شخص", translationEn: "figure" },
                { surface: "keeps", translationFa: "نگه می‌دارد", translationEn: "keeps", lexemeId: "en:keep" },
                { surface: "the", translationFa: "—", translationEn: "the" },
                { surface: "light", translationFa: "نور", translationEn: "light", lexemeId: "en:light" },
                { surface: "on.", translationFa: "روشن.", translationEn: "on" },
              ],
            },
          ],
        },
        {
          id: "page-2",
          lines: [
            {
              id: "page-2-line-1",
              text: "Every quiet step is a promise.",
              translationFa: "هر قدم آرام یک وعده است.",
              translationEn: "Every calm step is a promise.",
              tokens: [
                { surface: "Every", translationFa: "هر", translationEn: "every" },
                { surface: "quiet", translationFa: "آرام", translationEn: "calm", lexemeId: "en:quiet" },
                { surface: "step", translationFa: "قدم", translationEn: "step", lexemeId: "en:step" },
                { surface: "is", translationFa: "است", translationEn: "is" },
                { surface: "a", translationFa: "یک", translationEn: "a" },
                { surface: "promise.", translationFa: "وعده.", translationEn: "promise", lexemeId: "en:promise" },
              ],
            },
          ],
        },
      ],
    },
    vocabulary: [
      {
        lexemeId: "en:quiet",
        lemma: "quiet",
        normalizedKey: "quiet",
        translationFa: "آرام",
        translationEn: "calm",
        ipa: "/ˈkwaɪət/",
        faReading: "کوایِت",
        partFa: "صفت",
        partEn: "adjective",
        tone: "mint",
        example: { text: "A quiet room.", translationFa: "اتاقی آرام.", translationEn: "A calm room." },
        synonyms: [
          { text: "calm", translationFa: "آرام", translationEn: "peaceful", faReading: "کام", noteFa: "بیشتر برای حال و هوا", noteEn: "more about mood" },
        ],
        antonyms: [{ text: "loud", translationFa: "پرسروصدا", translationEn: "noisy", faReading: "لاود" }],
      },
      {
        lexemeId: "en:keep",
        lemma: "keep",
        normalizedKey: "keep",
        translationFa: "نگه داشتن",
        translationEn: "to keep",
        ipa: "/kiːp/",
        faReading: "کیپ",
        partFa: "فعل",
        partEn: "verb",
        tone: "blue",
        example: { text: "Keep the light on.", translationFa: "نور را روشن نگه دار.", translationEn: "Leave the light on." },
        tables: [
          {
            titleFa: " صرف keep",
            titleEn: "Conjugation of keep",
            columns: ["subject", "present", "past"],
            rows: [
              ["I", "keep", "kept"],
              ["you", "keep", "kept"],
              ["she", "keeps", "kept"],
            ],
            rowHeader: true,
          },
        ],
      },
      {
        lexemeId: "en:learn",
        lemma: "learn",
        normalizedKey: "learn",
        translationFa: "یاد گرفتن",
        translationEn: "to learn",
        ipa: "/lɜːn/",
        faReading: "لِرن",
        partFa: "فعل",
        partEn: "verb",
        tone: "amber",
        example: { text: "We learn together.", translationFa: "با هم یاد می‌گیریم.", translationEn: "We study together." },
      },
      {
        lexemeId: "en:promise",
        lemma: "promise",
        normalizedKey: "promise",
        translationFa: "وعده",
        translationEn: "promise",
        partFa: "اسم",
        partEn: "noun",
        tone: "rose",
        example: { text: "That is a promise.", translationFa: "این یک وعده است.", translationEn: "That is a commitment." },
      },
      {
        lexemeId: "en:midnight",
        lemma: "midnight",
        normalizedKey: "midnight",
        translationFa: "نیمه‌شب",
        translationEn: "midnight",
        partFa: "اسم",
        partEn: "noun",
        tone: "coral",
        example: { text: "It is midnight.", translationFa: "نیمه‌شب است.", translationEn: "It is twelve at night." },
      },
      {
        lexemeId: "en:room",
        lemma: "room",
        normalizedKey: "room",
        translationFa: "اتاق",
        translationEn: "room",
        partFa: "اسم",
        partEn: "noun",
        tone: "apricot",
        example: { text: "The room is warm.", translationFa: "اتاق گرم است.", translationEn: "The room feels warm." },
      },
    ],
    grammar: [
      {
        id: "keep-object-adjective",
        lineIds: ["line-2"],
        conceptId: "en:keep-object",
        tagFa: "ساختار جمله",
        tagEn: "Sentence pattern",
        titleFa: "keep + مفعول + صفت",
        titleEn: "keep + object + adjective",
        bodyFa: "پس از keep می‌توان مفعول و سپس صفت آورد تا ادامهٔ یک حالت را نشان دهیم.",
        bodyEn: "An object followed by an adjective after keep expresses maintaining a state.",
        example: { text: "I keep hope alive.", translationFa: "امید را زنده نگه می‌دارم.", translationEn: "I preserve hope." },
        tone: "blue",
        takeawayFa: "keep حالت را حفظ می‌کند.",
        takeawayEn: "keep preserves a state.",
        check: {
          promptFa: "کدام جمله درست است؟",
          promptEn: "Which sentence is correct?",
          answerFa: "She keeps the light on.",
          answerEn: "She keeps the light on.",
        },
        tables: [
          {
            titleFa: "الگوی keep",
            titleEn: "The keep pattern",
            columns: ["فاعل", "فعل", "مفعول", "صفت"],
            rows: [
              ["I", "keep", "hope", "alive"],
              ["you", "keep", "the room", "warm"],
            ],
            rowHeader: true,
            footerFa: "صفت وضعیت مفعول را توضیح می‌دهد.",
            footerEn: "The adjective describes the object state.",
          },
        ],
      },
      {
        id: "present-continuous",
        lineIds: ["line-4"],
        tagFa: "زمان",
        tagEn: "Tense",
        titleFa: "حال استمراری",
        titleEn: "Present continuous",
        bodyFa: "برای کارهای در حال انجام از am/is/are + فعلing استفاده می‌کنیم.",
        bodyEn: "Use am/is/are + verb-ing for actions happening now.",
        example: { text: "We are learning how to stay.", translationFa: "ما داریم یاد می‌گیریم چطور بمانیم.", translationEn: "We learn how to remain." },
        tone: "mint",
        tables: [
          {
            titleFa: "ساخت حال استمراری",
            titleEn: "Present continuous forms",
            columns: ["subject", "be", "verb-ing"],
            rows: [
              ["I", "am", "learning"],
              ["she", "is", "learning"],
              ["we", "are", "learning"],
            ],
          },
        ],
      },
    ],
    idioms: [
      {
        id: "hold-the-light",
        text: "hold the light",
        translationFa: "امید را زنده نگه داشتن",
        translationEn: "to keep hope alive",
        contextFa: "در متن به معنی نگه‌داشتن امید است.",
        contextEn: "In the lyric it means keeping hope.",
        lineId: "line-5",
        tone: "amber",
      },
    ],
    sentences: [
      {
        id: "sentence-stay",
        text: "We are learning how to stay.",
        translationFa: "ما داریم یاد می‌گیریم چطور بمانیم.",
        translationEn: "We are learning to remain.",
        contextFa: "در گفت‌وگوی روزمره.",
        contextEn: "Useful in everyday conversation.",
        lineId: "line-4",
      },
      {
        id: "sentence-promise",
        text: "Every step is a promise.",
        translationFa: "هر قدم یک وعده است.",
        translationEn: "Each step is a commitment.",
        lineId: "line-3",
      },
    ],
    vocabularyTables: [
      {
        titleFa: "واژگان کلیدی",
        titleEn: "Key vocabulary",
        columns: ["word", "fa"],
        rows: [
          ["quiet", "آرام"],
          ["keep", "نگه داشتن"],
        ],
        rowHeader: false,
      },
    ],
    highlights: {
      vocabulary: [
        { lexemeId: "en:keep", reasonFa: "از پرکاربردترین فعل‌های گفت‌وگوی روزمره", reasonEn: "One of the most common everyday verbs" },
        { lexemeId: "en:learn", reasonFa: "برای حرف زدن از درس و کار هر روز لازم است", reasonEn: "Needed daily to talk about study and work" },
        { lexemeId: "en:room" },
      ],
      grammar: [{ grammarId: "present-continuous", reasonFa: "برای گفتن کاری که الان انجام می‌شود", reasonEn: "Used for what is happening right now" }],
    },
    questions: [
      {
        id: "q-quiet",
        type: "choice",
        skillFa: "درک واژه",
        skillEn: "Meaning",
        promptFa: "quiet در متن یعنی چه؟",
        promptEn: "What does quiet mean?",
        explanationFa: "quiet یعنی آرام.",
        explanationEn: "Quiet means calm.",
        lineId: "line-3",
        relatedLexemeIds: ["en:quiet"],
        options: [
          { id: "fast", fa: "سریع", en: "fast" },
          { id: "calm", fa: "آرام", en: "calm" },
          { id: "loud", fa: "بلند", en: "loud" },
        ],
        correctId: "calm",
      },
      {
        id: "q-match",
        type: "match",
        skillFa: "واژگان",
        skillEn: "Vocabulary",
        promptFa: "واژه و معنی را وصل کن.",
        promptEn: "Match each word with its meaning.",
        explanationFa: "هر واژه یک معنی دارد.",
        explanationEn: "Each word maps to one meaning.",
        pairs: [
          { id: "p-quiet", text: "quiet", fa: "آرام", en: "calm", lexemeId: "en:quiet" },
          { id: "p-keep", text: "keep", fa: "نگه داشتن", en: "keep", lexemeId: "en:keep" },
          { id: "p-room", text: "room", fa: "اتاق", en: "room", lexemeId: "en:room" },
        ],
      },
      {
        id: "q-order",
        type: "order",
        skillFa: "ساخت جمله",
        skillEn: "Sentence order",
        promptFa: "جمله را مرتب کن.",
        promptEn: "Put the sentence in order.",
        explanationFa: "ترتیب درست: We are learning how to stay.",
        explanationEn: "Correct order: We are learning how to stay.",
        chunks: [
          { id: "c1", text: "We" },
          { id: "c2", text: "are learning" },
          { id: "c3", text: "how to stay" },
        ],
      },
      {
        id: "q-typing",
        type: "typing",
        skillFa: "املای واژه",
        skillEn: "Spelling",
        promptFa: "واژهٔ جاافتاده را بنویس.",
        promptEn: "Type the missing word.",
        explanationFa: "واژهٔ درست quiet است.",
        explanationEn: "The missing word is quiet.",
        context: "Every ___ step is a promise.",
        accepted: ["quiet"],
        relatedLexemeIds: ["en:quiet"],
      },
    ],
  };
}

function makeDemoAudio(): Blob {
  const sampleRate = 8000;
  const seconds = 24;
  const samples = sampleRate * seconds;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i += 1) {
    const t = i / sampleRate;
    const beat = Math.sin(2 * Math.PI * 110 * t) * 0.18 + Math.sin(2 * Math.PI * 220 * t) * 0.07;
    const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * 0.5 * t);
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, beat * pulse)) * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/** `?demo=reetalk` loads the real reetalk-docs scenario en-t01-s01 into the mock. */
function demoCoverUrl(): string {
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='500' height='300' viewBox='0 0 500 300'>" +
    "<rect width='500' height='300' fill='#34506b'/><circle cx='170' cy='150' r='54' fill='#ffd66e' opacity='0.85'/>" +
    "<circle cx='330' cy='150' r='54' fill='#9bc4ff' opacity='0.85'/><text x='250' y='272' font-family='sans-serif' font-size='22' fill='#fff' text-anchor='middle'>Hello, Sara and Amir</text></svg>";
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Placeholder 5:3 "illustration" drawn in the browser preview (nothing is sent to Google). */
async function mockCoverJpeg(seed: number): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 768;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!g || typeof g.fillRect !== "function") return new ArrayBuffer(0);
  const hue = (seed * 67) % 360;
  g.fillStyle = `hsl(${hue} 45% 30%)`;
  g.fillRect(0, 0, 1280, 768);
  g.fillStyle = `hsl(${(hue + 180) % 360} 60% 60% / 0.25)`;
  g.beginPath();
  g.moveTo(0, 768);
  g.lineTo(520, 260);
  g.lineTo(1280, 640);
  g.lineTo(1280, 768);
  g.fill();
  const person = (x: number, color: string): void => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x - 150, 768);
    g.lineTo(x - 90, 470);
    g.lineTo(x + 90, 470);
    g.lineTo(x + 150, 768);
    g.fill();
    g.beginPath();
    g.moveTo(x, 210);
    g.lineTo(x + 95, 300);
    g.lineTo(x + 70, 430);
    g.lineTo(x - 70, 430);
    g.lineTo(x - 95, 300);
    g.closePath();
    g.fillStyle = "#f2c9a0";
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = "#1c1c28";
    g.stroke();
    g.fillStyle = "#e8828a";
    g.fillRect(x - 60, 350, 26, 14);
    g.fillRect(x + 34, 350, 26, 14);
  };
  person(420, "#ffcf5a");
  person(860, "#7fb3ff");
  // Test environments without a real canvas never call back: give up after a moment.
  const blob = await Promise.race([
    new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob(resolve, "image/jpeg", 0.9);
      } catch {
        resolve(null);
      }
    }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
  ]);
  return blob ? blob.arrayBuffer() : new ArrayBuffer(0);
}

export function createMockBridge(): StudioApi {
  const demoReetalk = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("demo") === "reetalk";
  const dialogue = reetalkDemo as unknown as ReetalkDraft;
  const content = makeDemoContent();
  if (!demoReetalk) content.class = makeDemoClass(content);
  if (!demoReetalk) content.voices = makeDemoVoices(content);
  let voicesDoc: VoicesStoreDoc = emptyVoicesStore();
  const mockVoicesState = (): VoicesState => ({
    doc: voicesDoc,
    readiness: voicesReadiness(content, voicesDoc, content.voices ? validateVoicesSemantics(content.voices, ruleContext(content)) : []),
    urls: { files: {} },
  });
  const mockAsset = (seed: string, durationMs: number) => ({
    assetId: `${mockHex(seed)}.mp3`,
    sha256: fakeSha(seed),
    extension: "mp3" as const,
    mimeType: "audio/mpeg" as const,
    durationMs,
    bytes: Math.round(durationMs * 8),
    label: seed,
    createdAt: new Date().toISOString(),
  });
  let classDoc: ClassStoreDoc = emptyClassStore();
  const mockClassState = (): ClassState => ({
    doc: classDoc,
    timings: Object.fromEntries(resolveClassTimings(content.class, classDoc)),
    readiness: classReadiness(content, classDoc),
    urls: {},
  });
  if (demoReetalk) {
    content.songId = dialogue.dialogueId;
    content.title = dialogue.title.fa;
    content.lyrics = dialogue.turns.map((turn) => ({
      id: turn.id,
      text: turn.text,
      translationFa: turn.translation.fa,
      translationEn: turn.translation.en,
      tokens: [],
    }));
  }
  const audioBlob = makeDemoAudio();
  const audioUrl = URL.createObjectURL(audioBlob);
  let hostFileName: string | null = null;
  let accessTier: ContentAccessTier | null = null;
  let rights: RightsChecklist = {
    audioRights: false,
    lyricsRights: true,
    coverRights: false,
    offlineDownloadAllowed: false,
    demoAudioDisclosure: true,
    evidenceRef: "",
    notes: "",
    audioCredit: "",
    coverCredit: "",
  };
  let media: MediaInfo = {
    audioPath: "browser-preview://midnight-avenue/audio.wav",
    audioFileName: "audio.wav",
    audioSha256: "4d3b8a6f1e2c9a7b5d8e0f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e",
    mimeType: "audio/wav",
    extension: "wav",
    durationMs: 24000,
    bytes: 384044,
    importedAt: NOW,
    sourceName: "midnight-avenue-demo.wav",
    ...(demoReetalk
      ? {
          coverPath: "browser-preview://cover.svg",
          coverSha256: "c".repeat(64),
          coverMimeType: "image/png" as const,
          coverExtension: "png" as const,
          coverBytes: 2048,
        }
      : {}),
  };
  let marks: LyricMark[] = content.lyrics.map((line, index) => ({
    lineId: line.id,
    startMs: demoReetalk ? index * 2900 + 200 : index * 4000,
    endMs: demoReetalk ? (index % 3 === 1 ? index * 2900 + 2600 : null) : (index + 1) * 4000 - 250,
    reviewed: index < 2,
    reviewedAudioSha: index < 2 ? media.audioSha256 : null,
    reviewedLineSha: index < 2 ? "reviewed" : null,
  }));
  let storyMarks: StoryMark[] = [];
  // Media undo in the preview: every replaced/removed slot is kept by sha (the app keeps the files).
  const SLOT_KEYS: Record<MediaSlot, (keyof MediaInfo)[]> = {
    audio: ["audioPath", "audioFileName", "audioSha256", "mimeType", "extension", "durationMs", "bytes", "importedAt", "sourceName"],
    cover: ["coverPath", "coverSha256", "coverMimeType", "coverExtension", "coverBytes"],
    story: ["storyAudioPath", "storyAudioFileName", "storyAudioSha256", "storyAudioMimeType", "storyAudioExtension", "storyAudioDurationMs", "storyAudioBytes"],
  };
  const keptSlots = new Map<string, Partial<MediaInfo>>();
  const slotSha = (slot: MediaSlot): string | undefined =>
    slot === "audio" ? media.audioSha256 : slot === "cover" ? media.coverSha256 : media.storyAudioSha256;
  const keepSlot = (slot: MediaSlot): void => {
    const sha = slotSha(slot);
    if (!sha) return;
    keptSlots.set(`${slot}:${sha}`, Object.fromEntries(SLOT_KEYS[slot].map((key) => [key, media[key]])) as Partial<MediaInfo>);
  };
  const emptySlot = (slot: MediaSlot): Partial<MediaInfo> => Object.fromEntries(SLOT_KEYS[slot].map((key) => [key, undefined])) as Partial<MediaInfo>;
  const downloadedModels = new Set<AutoSyncModelId>();
  let separatorDownloaded = false;
  const syncListeners = new Set<(event: AutoSyncProgressEvent) => void>();
  const autoSyncStatus = () => ({
    engineAvailable: true,
    engineBuild: "preview",
    models: AUTO_SYNC_MODELS.map((model) => ({
      id: model.id,
      labelFa: model.labelFa,
      labelEn: model.labelEn,
      bytes: model.bytes,
      recommended: model.recommended,
      downloaded: downloadedModels.has(model.id),
      partialBytes: 0,
    })),
    busy: "idle" as const,
    threads: 4,
    separator: {
      engineAvailable: true,
      engineBuild: SEPARATOR_ENGINE_BUILD,
      model: {
        id: SEPARATOR_MODEL.id,
        labelFa: SEPARATOR_MODEL.labelFa,
        labelEn: SEPARATOR_MODEL.labelEn,
        creditEn: SEPARATOR_MODEL.creditEn,
        bytes: SEPARATOR_MODEL.bytes,
        downloaded: separatorDownloaded,
        partialBytes: 0,
      },
      threads: 4,
    },
  });
  const storyIds = (): string[] => storyTimingLines(content).map((line) => line.id);
  let approvedAt: string | null = null;
  let approvedBy: string | null = null;
  let exportsList: ExportSummary[] = [];
  let settings = { ...SETTINGS };
  const lineHash = (line: DraftContent["lyrics"][number]): string => JSON.stringify([line.text, line.translationFa, line.translationEn, line.tokens]);

  const reviewedCount = (): number =>
    marks.filter((mark) => {
      const line = content.lyrics.find((candidate) => candidate.id === mark.lineId);
      return mark.startMs !== null && mark.reviewedAudioSha === media.audioSha256 && !!line && mark.reviewedLineSha === lineHash(line);
    }).length;

  const gates = (): PreflightGate[] => {
    const timed = marks.filter((mark) => mark.startMs !== null);
    const ascending = timed.every((mark, index) => index === 0 || (mark.startMs ?? 0) > (timed[index - 1].startMs ?? 0));
    return [
      { key: "audio", labelFa: "فایل صوتی انتخاب شده است", labelEn: "Audio selected", ok: true, detail: media.audioFileName },
      { key: "duration", labelFa: "مدت صوت اندازه‌گیری شده", labelEn: "Duration measured", ok: true, detail: `${media.durationMs} ms` },
      {
        key: "timed",
        labelFa: "همهٔ سطرها زمان دارند",
        labelEn: "All lines timed",
        ok: timed.length === content.lyrics.length,
        detail: `${timed.length}/${content.lyrics.length}`,
      },
      { key: "timing", labelFa: "زمان‌ها صعودی‌اند", labelEn: "Timings ascending", ok: ascending, detail: ascending ? "ok" : "out of order" },
      (() => {
        const check = checkStorySync(content, storyMarks, media.storyAudioDurationMs ?? 0);
        return media.storyAudioPath
          ? { key: "story-timed", labelFa: "سطرهای داستان سینک شده‌اند", labelEn: "Story synced", ok: check.ok, detail: `${check.timed}/${check.total}` }
          : { key: "story-timed", labelFa: "سطرهای داستان سینک شده‌اند", labelEn: "Story synced", ok: true, detail: "no story audio" };
      })(),
      { key: "content", labelFa: "محتوا بدون خطاست", labelEn: "Content valid", ok: true, detail: "0" },
      {
        key: "highlights",
        labelFa: "«مهم‌ها» (اختیاری)",
        labelEn: "Highlights (optional)",
        ok: true,
        detail: content.highlights ? `${highlightCount(content)} · در بسته منتشر می‌شود` : "تعریف نشده",
      },
    ];
  };

  const preflight = (): PreflightReport => ({
    projectId: "prj-preview",
    canExport: gates()
      .filter((gate) => ["audio", "duration", "timed", "timing", "story-timed", "content"].includes(gate.key))
      .every((gate) => gate.ok),
    gates: gates(),
    issues: [],
    nextVersionCode: exportsList.length + 1,
    contentHash: "preview-content-hash",
    timelineHash: JSON.stringify(marks.map((mark) => mark.startMs)),
    audioSha256: media.audioSha256,
  });

  const summary = (): ProjectSummary => ({
    projectId: "prj-preview",
    kind: demoReetalk ? "reetalk" : "song",
    songId: content.songId,
    targetLanguage: content.targetLanguage,
    locale: content.locale,
    title: content.title,
    artist: content.artist ?? "",
    level: content.level ?? "",
    state: approvedAt ? "approved" : reviewedCount() === content.lyrics.length ? "review-ready" : "sync-incomplete",
    createdAt: NOW,
    updatedAt: new Date().toISOString(),
    approvedAt,
    approvedBy,
    audio: {
      fileName: media.audioFileName,
      sha256: media.audioSha256,
      durationMs: media.durationMs,
      bytes: media.bytes,
      mimeType: media.mimeType,
      hasCover: false,
    },
    lineCount: content.lyrics.length,
    timedCount: marks.filter((mark) => mark.startMs !== null).length,
    reviewedCount: reviewedCount(),
    exportCount: exportsList.length,
    latestExportVersion: exportsList[0]?.versionCode ?? null,
    issueCount: 0,
    warningCount: 0,
  });

  const hostCopyNow = (): HostCopyInfo | null =>
    hostFileName && exportsList[0]
      ? {
          fileName: hostFileName,
          path: `(preview)/en/${content.songId}/${hostFileName}`,
          versionCode: exportsList[0].versionCode,
          sha256: exportsList[0].packSha256,
          present: true,
        }
      : null;

  const detail = (): ProjectDetail => ({
    summary: summary(),
    hostFileName,
    hostCopy: hostCopyNow(),
    accessTier,
    content: demoReetalk ? (JSON.parse(JSON.stringify(dialogue)) as ReetalkDraft) : (JSON.parse(JSON.stringify(content)) as DraftContent),
    marks: marks.map((mark) => ({ ...mark })),
    storyMarks: media.storyAudioPath ? storyMarks.map((mark) => ({ ...mark })) : [],
    media,
    rights,
    rawSha256: "preview",
    rawJsonPath: "(browser preview) no snapshot",
    contentEditedAt: new Date().toISOString(),
    revisionCount: approvedAt ? 1 : 0,
    issues: [],
    warnings: [],
    exports: exportsList,
    preflight: preflight(),
  });

  /** Extra library rows so the sidebar's package groups show several types and languages (list only). */
  const showcase = (): ProjectSummary[] => {
    const rows: [ProjectSummary["kind"], TargetLanguage, string, string, ProjectSummary["state"], number | null, string][] = [
      ["song", "en", "Golden Hour", "song-golden-hour", "approved", 3, "JVKE"],
      ["song", "en", "Paper Planes", "song-paper-planes", "sync-incomplete", null, "M.I.A."],
      ["song", "en", "Ocean Eyes", "song-ocean-eyes", "review-ready", 1, "Billie Eilish"],
      ["song", "en", "Lovely", "song-lovely", "approved", 2, "Billie Eilish"],
      ["song", "tr", "Gül Pembe", "song-gul-pembe", "review-ready", 1, "Barış Manço"],
      ["song", "es", "Bésame Mucho", "song-besame-mucho", "approved", 2, "Consuelo Velázquez"],
      ["reetalk", "en", "At the airport", "en-t01-s01", "approved", 1, "travel"],
      ["reetalk", "en", "Hotel check-in", "en-t01-s02", "review-ready", null, "travel"],
      ["reetalk", "en", "Ordering coffee", "en-t02-s01", "sync-incomplete", null, "food"],
      ["reetalk", "tr", "Otelde", "tr-t01-s01", "audio-selected", null, "travel"],
    ];
    return rows.map(([kind, language, title, songId, state, version, extra], index) => ({
      ...summary(),
      projectId: `prj-showcase-${index}`,
      kind,
      songId,
      targetLanguage: language,
      locale: LANGUAGE_META[language].locale,
      title,
      artist: kind === "song" ? extra : "",
      ...(kind === "reetalk" ? { categoryId: extra } : {}),
      state,
      timedCount: state === "approved" || state === "review-ready" ? 12 : 5,
      reviewedCount: state === "approved" ? 12 : 3,
      lineCount: 12,
      issueCount: 0,
      exportCount: version ?? 0,
      latestExportVersion: version,
      updatedAt: new Date(Date.parse(NOW) - (index + 1) * 3_600_000).toISOString(),
    }));
  };

  const library = (): LibraryData => ({
    projects: [summary(), ...showcase()],
    exports: exportsList,
    archiveDir: settings.archiveDir,
    dataDir: "(browser preview) memory only",
    counts: {
      songs: 1 + showcase().length,
      projects: 1 + showcase().length,
      exports: exportsList.length,
      published: exportsList.filter((item) => item.publication).length,
      missing: 0,
    },
  });

  const mockExport = (options: {
    encryptionKeyId: string;
    signatureKeyId: string;
    displayVersion: string;
    manifestBaseUrl: string;
    useTestKeys: boolean;
    access?: ContentAccessTier;
  }): ExportOutcome => {
    if (options.access) accessTier = options.access;
    const tier = accessTier;
    if (!tier) throw new Error("اول نوع دسترسی بسته را انتخاب کنید: رایگان یا پریمیوم");
    const versionCode = exportsList.length + 1;
    const sha = Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    exportsList = [
      {
        exportId: `exp-preview-${versionCode}`,
        projectId: "prj-preview",
        songId: content.songId,
        targetLanguage: content.targetLanguage,
        title: content.title,
        versionCode,
        displayVersion: options.displayVersion,
        packPath: `(preview)/en/${content.songId}/v${String(versionCode).padStart(6, "0")}-${sha}.rdpack`,
        packSha256: sha,
        packSize: 412000,
        manifestPath: "",
        manifestSha256: "",
        encryptionKeyId: options.encryptionKeyId,
        signatureKeyId: options.signatureKeyId,
        exportedAt: new Date().toISOString(),
        usedTestKeys: true,
        accessTier: tier,
        fileState: "present",
        superseded: false,
        publication: null,
      },
      ...exportsList.map((item) => ({ ...item, superseded: true })),
    ];
    return {
      exportId: `exp-preview-${versionCode}`,
      versionCode,
      displayVersion: options.displayVersion,
      packPath: `(preview)/en/${content.songId}/v${String(versionCode).padStart(6, "0")}-${sha}.rdpack`,
      packSha256: sha,
      packSize: 412000,
      // Songs ship as the bare .rdpack since 1.0.28 (cover next to it).
      manifestPath: "",
      manifestSha256: "",
      manifestUrlHint: "",
      coverPath: `(preview)/en/${content.songId}/cover.jpg`,
      ...(hostCopyNow() ? { hostCopy: hostCopyNow()! } : {}),
      releaseEmbedded: true,
      access: { tier },
      practice: practiceSummary(content),
      storage: { keptBytes: 96_000, removableBytes: 6_100_000, groups: [{ group: "song", bytes: 5_200_000 }, { group: "story", bytes: 900_000 }] },
      usedTestKeys: true,
      verification: {
        packLength: 412000,
        packSha256: sha,
        audioSha256: media.audioSha256,
        lessonSchemaOk: true,
        signatureVerified: false,
        zipEntries: ["lesson.json", "audio.wav"],
        nonceBase64url: "previewnonce",
      },
    };
  };

  // Browser preview: keys are kept only in memory, nothing is sent to Google.
  const keyStore: Record<ApiKeyKind, { keys: Map<number, string>; next: number; active: number | null }> = {
    tts: { keys: new Map(), next: 0, active: null },
    image: { keys: new Map(), next: 0, active: null },
  };
  const keyListStatus = (kind: ApiKeyKind): KeyListStatus => {
    const store = keyStore[kind];
    const slots = [...store.keys.keys()].sort((a, b) => a - b);
    return {
      kind,
      configured: slots.length > 0,
      keys: slots.map((slot) => ({
        slot,
        configured: true,
        last4: store.keys.get(slot)?.slice(-4) ?? null,
        encrypted: false,
        exhaustedUntil: null,
        invalid: null,
        lastOkAt: null,
      })),
      activeSlot: store.active !== null && store.keys.has(store.active) ? store.active : (slots[0] ?? null),
    };
  };
  const testKey = async (kind: ApiKeyKind, slot: number) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (!keyStore[kind].keys.has(slot)) throw new Error("this key is not stored any more / این کلید دیگر ذخیره نیست");
    return {
      slot,
      ok: true,
      status: 200,
      model: kind === "image" ? imageOptions.model : ttsModelValue.current,
      modelAvailable: true,
      models: kind === "image" ? ["gemini-3-pro-image", "gemini-nano-banana-2.1"] : ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"],
      latencyMs: 300,
      message: "Connected (browser preview) / اتصال برقرار است (پیش‌نمایش مرورگر)",
    };
  };
  const ttsModelValue: { current: TtsModelId } = { current: DEFAULT_TTS_MODEL };
  const imageOptions: { model: ImageModelId; size: ImageSize } = { model: DEFAULT_IMAGE_MODEL, size: DEFAULT_IMAGE_SIZE };
  const scenes = new Map<string, string>();
  const candidates = new Map<string, true>();
  const imageListeners = new Set<(event: ImageProgressEvent) => void>();
  let imageCount = 0;
  const imageStatus = () => ({ keys: keyStore.image.keys.size, ttsKeys: keyStore.tts.keys.size, model: imageOptions.model, size: imageOptions.size });

  // ReeView (1.0.50): one demo film; no real video in the browser preview.
  const reeviewDocs = new Map<string, ReeviewProjectDoc>();
  const addReeview = (draft: ReeviewDraft): ReeviewProjectDoc => {
    const stamp = new Date().toISOString();
    const doc: ReeviewProjectDoc = {
      version: 1,
      id: draft.movieId,
      createdAt: stamp,
      updatedAt: stamp,
      sourceName: `${draft.movieId}.reeview.json`,
      sourceSha256: "0".repeat(64),
      draft: structuredClone(draft),
      original: originalTimesOf(draft),
      pinned: [],
      needsFix: [],
      map: IDENTITY_MAP,
      clips: {},
      contentVersionCode: 1,
      exports: [],
    };
    reeviewDocs.set(doc.id, doc);
    return doc;
  };
  addReeview(reeviewDemo as unknown as ReeviewDraft);
  const reeviewDoc = (projectId: string): ReeviewProjectDoc => {
    const doc = reeviewDocs.get(projectId);
    if (!doc) throw new Error(`no ReeView project ${projectId}`);
    return doc;
  };
  const reeviewStateOf = (doc: ReeviewProjectDoc): ReeviewState => ({
    doc: structuredClone(doc),
    issues: reeviewRules(doc.draft, doc.video?.durationMs),
    urls: { video: null, clips: {} },
    videoMissing: false,
    media: { engine: doc.video?.engine ?? "browser", ffmpeg: true, previewNeeded: doc.video?.engine === "ffmpeg", previewReady: false },
  });

  return {
    reeview: {
      list: async () => [...reeviewDocs.values()].map((doc) => summaryOf(doc, reeviewRules(doc.draft))),
      state: async (projectId) => reeviewStateOf(reeviewDoc(projectId)),
      importDraft: async () => {
        const doc = reeviewDoc((reeviewDemo as unknown as ReeviewDraft).movieId);
        return { projectId: doc.id, title: doc.draft.title.fa, replaced: true, cards: doc.draft.cards.length, warnings: reeviewRules(doc.draft).length, kept: [] };
      },
      remove: async (projectId) => {
        reeviewDocs.delete(projectId);
      },
      saveDraft: async (projectId, draft, renamed, timing) => {
        if (!isReeviewDraft(draft)) throw new Error("not a ReeView draft");
        const doc = reeviewDoc(projectId);
        const cardIds = draft.cards.map((card) => card.id);
        if (renamed && Object.keys(renamed).length) {
          const lineIds = draft.cards.flatMap((card) => card.lines.map((line) => line.id));
          doc.original = { cards: rekeyIds(doc.original.cards, renamed, cardIds), lines: rekeyIds(doc.original.lines, renamed, lineIds) };
          doc.clips = rekeyIds(doc.clips, renamed, cardIds);
          Object.assign(doc, rekeyTiming(doc, renamed, cardIds));
        }
        if (timing?.pinned) doc.pinned = timing.pinned.filter((id) => cardIds.includes(id));
        if (timing?.needsFix) doc.needsFix = timing.needsFix.filter((id) => cardIds.includes(id));
        if (timing?.map) doc.map = { ...timing.map };
        doc.draft = structuredClone(draft);
        try {
          const key = `reedance.mock.rvreels.${projectId}`;
          const stored = window.localStorage.getItem(key);
          if (stored) {
            const next = rekeyRvReels(normalizeRvReelsDoc(JSON.parse(stored)), renamed ?? {}, draft.cards);
            if (next.changed) window.localStorage.setItem(key, JSON.stringify(next.doc));
          }
        } catch {
          /* the mock's reels are a convenience */
        }
        for (const card of draft.cards) {
          doc.original.cards[card.id] ??= [card.startMs, card.endMs];
          for (const line of card.lines) doc.original.lines[line.id] ??= [line.startMs, line.endMs];
        }
        doc.updatedAt = new Date().toISOString();
        return reeviewStateOf(doc);
      },
      timing: async (projectId, input) => {
        const doc = reeviewDoc(projectId);
        if (input.pinned) doc.pinned = [...input.pinned];
        if (input.needsFix) doc.needsFix = [...input.needsFix];
        if (input.map) doc.map = { ...input.map };
        return reeviewStateOf(doc);
      },
      restore: async (projectId, input) => {
        const doc = reeviewDoc(projectId);
        const cardIds = input.draft.cards.map((card) => card.id);
        const clips = rekeyIds(doc.clips, input.renamed, cardIds);
        for (const id of cardIds) if (!clips[id] && input.clips[id]) clips[id] = input.clips[id];
        Object.assign(doc, {
          draft: structuredClone(input.draft),
          original: structuredClone(input.original),
          clips,
          pinned: [...input.pinned],
          needsFix: [...input.needsFix],
          map: { ...input.map },
        });
        return reeviewStateOf(doc);
      },
      linkVideo: async (projectId) => {
        const doc = reeviewDoc(projectId);
        doc.video = { path: "C:/Films/demo.mp4", fileName: "demo.mp4", bytes: 1_500_000_000, mtimeMs: 0, key: "f".repeat(64), linkedAt: new Date().toISOString() };
        return reeviewStateOf(doc);
      },
      videoProbe: async (projectId, probe) => {
        const doc = reeviewDoc(projectId);
        const { audioTrackId, ...rest } = probe;
        if (doc.video) doc.video = { ...doc.video, ...rest, ...(typeof audioTrackId === "number" ? { audioTrackId } : {}) };
        return reeviewStateOf(doc);
      },
      storeClip: async (projectId, cardId, bytes, meta) => {
        const doc = reeviewDoc(projectId);
        doc.clips[cardId] = { assetId: `${"a".repeat(24)}.mp4`, sha256: "a".repeat(64), bytes: bytes.byteLength, cutAt: new Date().toISOString(), ...meta };
        return reeviewStateOf(doc);
      },
      saveJson: async (projectId) => `C:/Films/${projectId}.reeview.json`,
      syncSubtitle: async (projectId, action) => {
        const doc = reeviewDoc(projectId);
        if (action === "forget") delete doc.syncSubtitle;
        else {
          const cues = Object.values(doc.original.lines).sort((a, b) => a[0] - b[0]);
          doc.syncSubtitle = { fileName: `${projectId}.en.srt`, sha256: "c".repeat(64), cues, match: 1, addedAt: new Date().toISOString() };
        }
        return reeviewStateOf(doc);
      },
      autoSync: async (projectId) => {
        // The browser preview has no film: a made-up audio track where the subtitle slips 4.3 % (23.976 → 25 fps) after 1.2 s.
        const doc = reeviewDoc(projectId);
        const truth = (ms: number): number => ms * (25 / 23.976) + 1200;
        const lines = Object.values(doc.original.lines);
        const filmMs = Math.max(120_000, ...lines.map((pair) => truth(pair[1]) + 30_000));
        const loudness = new Uint8Array(Math.ceil(filmMs / SPEECH_FRAME_MS)).fill(quantizeDb(-48));
        for (const [start, end] of lines) for (let at = Math.round(truth(start) / SPEECH_FRAME_MS); at < truth(end) / SPEECH_FRAME_MS; at += 1) loudness[at] = quantizeDb(-18);
        const result = alignSubtitles({
          activity: speechActivity(loudness),
          cues: draftCues(doc.original.lines),
          cards: doc.draft.cards.map((card) => ({ id: card.id, lines: card.lines.map((line) => doc.original.lines[line.id]).filter(Boolean) })),
          fixed: anchorsOf(doc.draft, doc.original, new Set(doc.pinned)),
        });
        return {
          ...result,
          source: doc.syncSubtitle ? "subtitle" : "draft",
          subtitleName: doc.syncSubtitle?.fileName ?? null,
          subtitleMatch: doc.syncSubtitle?.match ?? null,
          cueCount: lines.length,
          filmMs,
          audioTrack: { id: 1, language: "eng", channels: 6 },
          cached: false,
          anchors: doc.pinned.length,
          at: new Date().toISOString(),
        };
      },
      exportPack: async (projectId, access) => {
        const doc = reeviewDoc(projectId);
        if (access) doc.access = access;
        const tier = doc.access ?? null;
        if (!tier) throw new Error("اول نوع دسترسی بسته را انتخاب کنید: رایگان یا پریمیوم");
        const missing = doc.draft.cards.filter((card) => !doc.clips[card.id]).map((card) => card.id);
        if (missing.length) throw new Error(`clip of ${missing.join(", ")} is missing`);
        doc.contentVersionCode += 1;
        const fileName = `v${String(doc.contentVersionCode).padStart(6, "0")}-${"b".repeat(64)}.rdpack`;
        return { packPath: `C:/Archive/${doc.draft.targetLanguage}/${projectId}/${fileName}`, fileName, sha256: "b".repeat(64), bytes: 64_000_000, versionCode: doc.contentVersionCode, clips: doc.draft.cards.length, clipBytes: 63_000_000, access: { tier }, storage: { keptBytes: 900_000, removableBytes: 63_000_000, groups: [{ group: "clips", bytes: 63_000_000 }] } };
      },
      setAccess: async (projectId, tier) => {
        const doc = reeviewDoc(projectId);
        if (tier) doc.access = tier;
        else delete doc.access;
        return reeviewStateOf(doc);
      },
      useFfmpeg: async (projectId) => {
        const doc = reeviewDoc(projectId);
        if (doc.video) doc.video = { ...doc.video, engine: "ffmpeg", canDecodeVideo: true, canDecodeAudio: true };
        return reeviewStateOf(doc);
      },
      buildPreview: async (projectId) => reeviewStateOf(reeviewDoc(projectId)),
      cutWithFfmpeg: async (projectId, cardIds) => {
        const doc = reeviewDoc(projectId);
        for (const cardId of cardIds) {
          const card = doc.draft.cards.find((item) => item.id === cardId);
          if (!card) continue;
          doc.clips[cardId] = {
            assetId: `${"c".repeat(24)}.mp4`,
            sha256: "c".repeat(64),
            bytes: 4_000_000,
            durationMs: keptDurationMs(card),
            width: 1280,
            height: 720,
            startMs: card.startMs,
            endMs: card.endMs,
            videoKey: doc.video?.key ?? "",
            videoCodec: "avc",
            audioCodec: "aac",
            cutAt: new Date().toISOString(),
            ...(censorKey(card) ? { censorKey: censorKey(card) } : {}),
          };
        }
        return { made: cardIds.length, errors: [], cancelled: false, state: reeviewStateOf(doc) };
      },
      cancelFfmpeg: async () => undefined,
      loadReels: async (projectId) => {
        try {
          return normalizeRvReelsDoc(JSON.parse(window.localStorage.getItem(`reedance.mock.rvreels.${projectId}`) ?? "{}"));
        } catch {
          return { version: 1, reels: [] };
        }
      },
      saveReels: async (projectId, doc) => {
        const clean = normalizeRvReelsDoc(doc);
        window.localStorage.setItem(`reedance.mock.rvreels.${projectId}`, JSON.stringify(clean));
        return clean;
      },
      onProgress: () => () => undefined,
    },
    keys: {
      status: async (kind) => keyListStatus(kind),
      add: async (kind, text) => {
        const store = keyStore[kind];
        const parts = text.split(/[\s,;]+/).filter(Boolean);
        let added = 0;
        let duplicates = 0;
        let invalid = 0;
        for (const part of parts) {
          if (part.length < 20 || !/^[A-Za-z0-9_\-.]+$/.test(part)) invalid += 1;
          else if ([...store.keys.values()].includes(part)) duplicates += 1;
          else {
            store.keys.set(store.next, part);
            store.next += 1;
            added += 1;
          }
        }
        if (added === 0 && invalid > 0 && duplicates === 0) throw new Error("this does not look like a Google AI Studio API key / این شبیه کلید API گوگل نیست");
        if (added === 0 && duplicates > 0 && invalid === 0) throw new Error("this key is already in the list / این کلید قبلاً در فهرست هست");
        return { status: keyListStatus(kind), added, duplicates, invalid };
      },
      remove: async (kind, slot) => {
        keyStore[kind].keys.delete(slot);
        return keyListStatus(kind);
      },
      reset: async (kind) => keyListStatus(kind),
      test: (kind, slot) => testKey(kind, slot),
      testAll: async (kind) => Promise.all([...keyStore[kind].keys.keys()].sort((a, b) => a - b).map((slot) => testKey(kind, slot))),
    },
    image: {
      status: async () => imageStatus(),
      setOptions: async (options) => {
        if (options.model) imageOptions.model = options.model;
        if (options.size) imageOptions.size = options.size;
        return imageStatus();
      },
      plan: async (projectId) => {
        const cast = dialogue.speakers.map((speaker) => ({ name: speaker.name, gender: speaker.gender }));
        const saved = scenes.get(projectId);
        return {
          title: dialogue.title.en,
          cast,
          scene: saved ?? fallbackScene(cast, dialogue.title.en),
          sceneSaved: !!saved,
          hasCover: !!media.coverBytes,
          hasAudio: true,
          packageDir: `C:\\Users\\operator\\AppData\\Roaming\\Reedance Studio\\studio\\archive\\${dialogue.targetLanguage}\\${dialogue.dialogueId}`,
        };
      },
      writeScene: async () => {
        if (keyStore.image.keys.size + keyStore.tts.keys.size === 0) throw new Error("add an API key in Settings first / اول در تنظیمات کلید API وارد کنید");
        await new Promise((resolve) => setTimeout(resolve, 900));
        const [a, b] = dialogue.speakers;
        return {
          scene:
            `${a.name} greets ${b.name} with a warm, open smile and a small wave, while ${b.name} leans in, curious and a little shy, answering with a friendly nod. ` +
            "The current venue and contact channel are not established. Use a neutral abstract background, with no identifiable cafe, school, home, park, or institutional room. The two figures represent the speaking roles without asserting a physical meeting.",
          model: "gemini-3.8-flash",
          keySlot: keyListStatus(keyStore.image.keys.size > 0 ? "image" : "tts").activeSlot,
        };
      },
      saveScene: async (projectId, scene) => {
        scenes.set(projectId, scene);
      },
      generate: async (projectId, input) => {
        if (keyStore.image.keys.size === 0) {
          throw new Error(
            "add a Google AI Studio API key for images in Settings first (image models need billing) / اول در تنظیمات یک کلید API برای ساخت تصویر وارد کنید (مدل‌های تصویر به پرداخت نیاز دارند)",
          );
        }
        scenes.set(projectId, input.scene);
        const slot = keyListStatus("image").activeSlot ?? 0;
        imageListeners.forEach((listener) => listener({ phase: "request", keySlot: slot }));
        await new Promise((resolve) => setTimeout(resolve, 1400));
        imageListeners.forEach((listener) => listener({ phase: "crop", keySlot: slot }));
        imageCount += 1;
        const data = await mockCoverJpeg(imageCount);
        const token = `${imageCount}`.padStart(24, "0");
        candidates.set(token, true);
        const size = sizeFor(imageOptions.model, imageOptions.size);
        const fileName = `cover-20261125-1432${String(imageCount).padStart(2, "0")}-${token.slice(0, 8)}.jpg`;
        return {
          token,
          filePath: `C:\\Users\\operator\\AppData\\Roaming\\Reedance Studio\\studio\\archive\\${dialogue.targetLanguage}\\${dialogue.dialogueId}\\generated-covers\\${fileName}`,
          fileName,
          width: 1280,
          height: 768,
          bytes: data.byteLength,
          data,
          model: imageOptions.model,
          size,
          priceUsd: imagePrice(imageOptions.model, size),
          keySlot: slot,
          keySwitches: 0,
          sourceWidth: 1376,
          sourceHeight: 768,
        };
      },
      apply: async (_projectId, token) => {
        if (!candidates.has(token)) throw new Error("this image is no longer available — generate it again / این تصویر دیگر موجود نیست؛ دوباره بسازید");
        media = { ...media, coverBytes: 180_000, coverMimeType: "image/jpeg", coverExtension: "jpg" };
        return { media, warnings: [], durationSource: "container" as const };
      },
      cancel: async () => undefined,
      onProgress: (callback) => {
        imageListeners.add(callback);
        return () => imageListeners.delete(callback);
      },
    },
    app: {
      info: async () => ({
        version: "1.0.0 (browser preview)",
        electron: "—",
        chrome: navigator.userAgent,
        node: "—",
        platform: "browser preview",
        dataDir: "(browser preview) memory only",
        archiveDir: settings.archiveDir,
        safeStorage: false,
      }),
      rescan: async () => ({ scanned: 0, present: 0, missing: [], orphans: [], warnings: ["Browser preview: no archive folder."] }),
      openExternal: async () => undefined,
      showItemInFolder: async () => undefined,
      saveTextFile: async () => null,
      onLibraryChanged: () => () => undefined,
      onCommand: () => () => undefined,
    },
    settings: {
      get: async () => settings,
      set: async (patch) => {
        settings = { ...settings, ...patch };
        return settings;
      },
      pickFolder: async () => "(browser preview) memory only",
    },
    library: { list: async () => library() },
    work: {
      // Browser preview: the package is described, never written.
      export: async (_projectId, note) => {
        const name = settings.operatorName.trim();
        if (!name) throw new Error("enter your name in Settings first: it goes into every work package / اول نام خود را در تنظیمات بنویسید");
        const timed = marks.filter((mark) => mark.startMs !== null).length;
        return {
          path: `(browser preview) ${workFileName(content.songId, content.targetLanguage, new Date())}`,
          bytes: 0,
          manifest: {
            format: "reedance-work",
            formatVersion: 2,
            createdAt: new Date().toISOString(),
            content: { section: "song", type: "song-project", schema: 1 },
            app: { edition: EDITION, version: "preview" },
            operator: { name },
            note,
            project: { kind: "song", songId: content.songId, targetLanguage: content.targetLanguage, title: content.title, artist: content.artist ?? "", level: content.level ?? "" },
            media: {},
            files: {},
            summary: { lines: content.lyrics.length, timed, reviewed: 0, storyLines: storyTimingLines(content).length, storyTimed: 0, voiceBoxes: content.voices?.boxes.length ?? 0, voiceFiles: 0, errors: 0, warnings: 0 },
          },
        };
      },
      preview: async () => null,
      import: async () => {
        throw new Error("Browser preview: work packages are opened in the desktop app");
      },
      origin: async () => null,
      // Browser preview: a fixed demo fingerprint; keys live only in the desktop app.
      identity: async () => ({ kind: EDITION, fingerprint: "7f3a91c20b5ed4a8".repeat(4), createdAt: "2026-11-25T09:00:00.000Z", protected: true }),
      resetIdentity: async () => {
        throw new Error("Browser preview: the identity lives in the desktop app");
      },
      saveIdentityCard: async () => null,
      operators: async () => [],
      addOperatorCard: async () => null,
      setOperatorStatus: async () => [],
      removeOperator: async () => [],
    },
    projects: {
      importDraft: async () => null,
      createEmpty: async () => ({ projectId: "prj-preview", songId: content.songId, title: content.title, issues: [], warnings: [] }),
      get: async () => detail(),
      saveContent: async (_projectId, next) => {
        Object.assign(content, next);
        if (!("class" in next)) delete content.class;
        return detail();
      },
      saveRights: async (_projectId, next) => {
        rights = { ...rights, ...next };
        return detail();
      },
      setHostFileName: async (_projectId, next) => {
        hostFileName = next === null || next.trim() === "" ? null : normalizeHostFileName(next);
        return detail();
      },
      setAccess: async (_projectId, tier) => {
        accessTier = tier;
        return detail();
      },
      // No file picker in the browser preview.
      replaceDraft: async () => null,
      // No file manager in the browser preview: report the folder that would open.
      openFolder: async () => "C:\\Users\\you\\Reedance Studio\\archive\\en\\song-id",
      remove: async () => undefined,
    },
    media: {
      // A dropped file (browser preview: name and size only) is recorded like an import.
      selectAudio: async (_projectId, file) => {
        if (file) {
          keepSlot("audio");
          media = {
            ...media,
            audioFileName: file.name,
            sourceName: file.name,
            bytes: file.size || media.bytes,
            importedAt: new Date().toISOString(),
            audioSha256: fakeSha(`audio:${file.name}:${file.size}`),
          };
        }
        return { media, warnings: [], durationSource: "container" as const };
      },
      selectCover: async (_projectId, file) => {
        if (file) {
          keepSlot("cover");
          media = {
            ...media,
            coverPath: "browser-preview://cover.svg",
            coverSha256: fakeSha(`cover:${file.name}:${file.size}`),
            coverBytes: file.size || media.coverBytes || 2048,
            coverMimeType: (file.type as MediaInfo["coverMimeType"]) || media.coverMimeType || "image/png",
            coverExtension: media.coverExtension ?? "png",
          };
        }
        return { media, warnings: [], durationSource: "container" as const };
      },
      removeCover: async () => {
        keepSlot("cover");
        media = { ...media, ...emptySlot("cover") };
        return { media, warnings: [], durationSource: "container" as const };
      },
      coverFromAudio: async () => {
        keepSlot("cover");
        media = {
          ...media,
          coverPath: "browser-preview://cover.svg",
          coverSha256: fakeSha(`cover:embedded:${media.audioSha256}`),
          coverBytes: 184_320,
          coverMimeType: "image/jpeg",
          coverExtension: "jpg",
        };
        return { media, warnings: [], durationSource: "container" as const, cover: { status: "applied" as const, width: 1000, height: 1000, bytes: 184_320, extension: "jpg" as const } };
      },
      selectStoryAudio: async (_projectId, file) => {
        keepSlot("story");
        storyMarks = [];
        media = {
          ...media,
          storyAudioFileName: file?.name ?? "story.mp3",
          storyAudioDurationMs: 42_000,
          storyAudioBytes: 1_048_576,
          storyAudioMimeType: "audio/mpeg",
          storyAudioSha256: fakeSha(`story:${file?.name ?? "story.mp3"}:${file?.size ?? 0}`),
          storyAudioExtension: "mp3",
          storyAudioPath: media.audioPath,
        };
        return { media, warnings: [], durationSource: "container" as const };
      },
      removeStoryAudio: async () => {
        keepSlot("story");
        storyMarks = [];
        media = { ...media, ...emptySlot("story") };
        return { media, warnings: [], durationSource: "container" as const };
      },
      // Undo / redo of media: the kept slot fields come back (like media-history/ in the app).
      restore: async (_projectId, slot, target) => {
        if (slot === "audio" && !target) throw new Error("the song audio can be replaced but not removed");
        const fields = target ? keptSlots.get(`${slot}:${target.sha256}`) : emptySlot(slot);
        if (!fields) throw new Error("the earlier file is no longer kept");
        keepSlot(slot);
        if (slot === "story") storyMarks = [];
        media = { ...media, ...fields };
        return { media, warnings: [], durationSource: "container" as const };
      },
      reportDuration: async () => ({ media, warnings: [], durationSource: "container" }),
      playUrl: async (_projectId, kind) => (kind === "cover" ? (demoReetalk ? demoCoverUrl() : null) : audioUrl),
      bytes: async () => audioBlob.arrayBuffer(),
      speak: async () => true,
    },
    downloader: (() => {
      // Browser preview of «دانلود آهنگ از لینک» (1.0.64): a pretend download with real-looking progress.
      const listeners = new Set<(progress: DownloadProgress) => void>();
      let options: DownloaderOptions = { ...DEFAULT_DOWNLOADER_OPTIONS };
      let secret = false;
      let cancelled = false;
      const status = (running = false): DownloaderStatus => ({
        ready: true,
        problems: [],
        engine: { spotdl: { version: "4.6.0", source: "bundled" }, ytdlp: { version: "2026.12.12", source: "bundled" }, denoVersion: "2.9.9" },
        deno: true,
        ffmpeg: true,
        options,
        folder: options.folder || "C:\\Users\\you\\Music\\Reedance",
        spotifySecretSet: secret,
        running,
      });
      const pretend = async (links: string[]): Promise<DownloadResult> => {
        cancelled = false;
        const names = links.map((link, index) => (link.includes("://") ? `Artist ${index + 1} - Song ${index + 1}` : link));
        const stages: [DownloadProgress["songs"][number]["stage"], number][] = [["searching", 3], ["queued", 8], ["downloading", 40], ["downloading", 80], ["embedding", 95], ["done", 100]];
        for (const [stage, percent] of stages) {
          if (cancelled) break;
          await new Promise((resolve) => setTimeout(resolve, 450));
          const done = stage === "done" ? names.length : 0;
          for (const listener of listeners) listener({ phase: "downloading", total: names.length, completed: done, songs: names.map((name) => ({ name, stage, percent, ...(stage === "downloading" ? { speed: 2_400_000 } : {}) })) });
        }
        const folder = status().folder;
        const ext = options.format;
        const files = cancelled ? [] : names.map((name) => ({ path: `${folder}\\${name}.${ext}`, name: `${name}.${ext}`, bytes: 4_812_345, extension: ext, tagged: true }));
        return { folder, files, failures: [], cancelled };
      };
      return {
        status: async () => status(),
        setOptions: async (patch: Partial<DownloaderOptions>) => {
          options = { ...options, ...patch };
          return status();
        },
        setSpotifySecret: async (value: string | null) => {
          secret = !!value;
          return status();
        },
        chooseFolder: async () => {
          options = { ...options, folder: "D:\\Songs" };
          return status();
        },
        chooseCookieFile: async () => {
          options = { ...options, cookieFile: "C:\\Users\\you\\Downloads\\cookies.txt" };
          return status();
        },
        run: async (text: string) => pretend(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)),
        toProject: async (_projectId: string, link: string) => {
          const result = await pretend([link]);
          const file = result.files[0];
          if (!file) return { result };
          keepSlot("audio");
          keepSlot("cover");
          media = {
            ...media,
            audioFileName: file.name,
            sourceName: file.name,
            coverPath: "browser-preview://cover.svg",
            coverSha256: fakeSha(`cover:downloaded:${file.name}`),
            coverBytes: 98_304,
            coverMimeType: "image/jpeg",
            coverExtension: "jpg",
          };
          return { result, file, outcome: { media, warnings: [], durationSource: "container" as const, cover: { status: "applied" as const, width: 640, height: 640, bytes: 98_304, extension: "jpg" as const } } };
        },
        cancel: async () => {
          cancelled = true;
          return true;
        },
        showFile: async () => undefined,
        openFolder: async () => status().folder,
        checkUpdate: async () => ({
          newer: false,
          tools: [
            { tool: "ytdlp" as const, current: "2026.12.12", latest: "2026.12.12", newer: false, bytes: 23_676_803, publishedAt: "2026-12-13T00:00:00Z", notesUrl: "https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12" },
            { tool: "spotdl" as const, current: "4.6.0", latest: "4.6.0", newer: false, bytes: 46_939_120, publishedAt: "2026-10-26T03:47:47Z", notesUrl: "https://github.com/spotDL/spotify-downloader/releases/tag/v4.6.0" },
          ],
        }),
        update: async () => status(),
        resetEngine: async () => status(),
        onProgress: (callback: (progress: DownloadProgress) => void) => {
          listeners.add(callback);
          return () => listeners.delete(callback);
        },
      };
    })(),
    marks: {
      distribute: async () => {
        const step = media.durationMs / content.lyrics.length;
        content.lyrics.forEach((line, index) => {
          const mark = marks.find((candidate) => candidate.lineId === line.id);
          if (!mark) return;
          mark.startMs = Math.min(media.durationMs - 1, Math.round(step * index));
          mark.endMs = null;
          mark.reviewed = false;
          mark.reviewedAudioSha = null;
        });
        return detail();
      },
      save: async (_projectId, patch) => {
        for (const item of patch) {
          const existing = marks.find((mark) => mark.lineId === item.lineId);
          if (!existing) continue;
          if (existing.startMs !== item.startMs || existing.endMs !== item.endMs) {
            existing.startMs = item.startMs;
            existing.endMs = item.endMs;
            existing.reviewedAudioSha = null;
            existing.reviewedLineSha = null;
          }
          const source = item.startMs === null ? "manual" : (item.source ?? "manual");
          existing.source = source;
          existing.confidence = source === "manual" ? null : (item.confidence ?? null);
        }
        return detail();
      },
      // A demo synced draft (lyrics[].sync): every line but the second, one of them unsure.
      loadLyricSync: async () => {
        const step = Math.max(1000, Math.floor(media.durationMs / Math.max(1, content.lyrics.length)));
        const synced = {
          songId: content.songId,
          targetLanguage: content.targetLanguage,
          lyrics: content.lyrics.map((line, index) =>
            index === 1
              ? line
              : {
                  ...line,
                  sync: { startMs: 400 + index * step, endMs: 400 + index * step + step - 300, confidence: index === 2 ? 0.42 : 0.93, source: "provider-a" },
                },
          ),
        };
        const { sync } = splitDraftSync(synced);
        return {
          fileName: `${content.songId}.rddraft.json`,
          plan: planLyricSync(
            sync!,
            { songId: content.songId, targetLanguage: content.targetLanguage, lines: content.lyrics },
            { durationMs: media.durationMs },
          ),
        };
      },
      // A demo LRCLIB answer: one synced record (lower case, no punctuation, an extra
      // ad-lib, the second line missing) and one record with plain lyrics only.
      searchLrclib: async (query) => {
        await new Promise((resolve) => setTimeout(resolve, 60));
        const step = Math.max(1000, Math.floor(media.durationMs / Math.max(1, content.lyrics.length + 1)));
        const stamp = (ms: number): string => `[${String(Math.floor(ms / 60_000)).padStart(2, "0")}:${((ms % 60_000) / 1000).toFixed(2).padStart(5, "0")}]`;
        const lrc = [
          `${stamp(200)} (ooh)`,
          ...content.lyrics
            .map((line, index) => (index === 1 ? "" : `${stamp(600 + index * step)} ${line.text.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, "")}`))
            .filter(Boolean),
          `${stamp(600 + content.lyrics.length * step)}`,
        ].join("\n");
        const seconds = Math.round(media.durationMs / 1000);
        return [
          {
            id: 4242,
            trackName: query.trackName || content.title,
            artistName: query.artistName || content.artist || "",
            albumName: "Demo Album",
            durationSec: seconds,
            instrumental: false,
            hasPlainLyrics: true,
            syncedLyrics: lrc,
          },
          {
            id: 4243,
            trackName: `${query.trackName || content.title} (Live)`,
            artistName: query.artistName || content.artist || "",
            albumName: "Live",
            durationSec: seconds + 14,
            instrumental: false,
            hasPlainLyrics: true,
            syncedLyrics: null,
          },
        ];
      },
      setReviewed: async (_projectId, lineIds, reviewed) => {
        for (const lineId of lineIds) {
          const mark = marks.find((candidate) => candidate.lineId === lineId);
          const line = content.lyrics.find((candidate) => candidate.id === lineId);
          if (!mark || !line) continue;
          mark.reviewedAudioSha = reviewed ? media.audioSha256 : null;
          mark.reviewedLineSha = reviewed ? lineHash(line) : null;
        }
        return detail();
      },
    },
    storyMarks: {
      distribute: async () => {
        const ids = storyIds();
        const duration = media.storyAudioDurationMs ?? 0;
        const step = duration / Math.max(1, ids.length);
        storyMarks = ids.map((lineId, index) => ({
          lineId,
          startMs: Math.min(duration - 1, Math.round(step * index)),
          endMs: null,
          audioSha: media.storyAudioSha256 ?? null,
        }));
        return detail();
      },
      save: async (_projectId, patch) => {
        for (const item of patch) {
          const existing = storyMarks.find((mark) => mark.lineId === item.lineId);
          if (existing) {
            existing.startMs = item.startMs;
            existing.endMs = item.startMs === null ? null : item.endMs;
          } else storyMarks.push({ lineId: item.lineId, startMs: item.startMs, endMs: item.endMs, audioSha: media.storyAudioSha256 ?? null });
        }
        return detail();
      },
    },
    tts: (() => {
      // Browser preview: nothing is sent to Google; generation is simulated.
      const keys = keyStore.tts.keys;
      const listeners = new Set<(event: TtsProgressEvent) => void>();
      const status = (): TtsStatus => ({ ...keyListStatus("tts"), model: ttsModelValue.current });
      const scriptLines = (target: "dialogue" | "story") =>
        target === "dialogue"
          ? dialogue.turns.map((turn) => ({ id: turn.id, text: turn.text }))
          : storyTimingLines(content).map((line) => ({ id: line.id, text: line.text }));
      return {
        status: async () => status(),
        setModel: async (value: TtsModelId) => {
          ttsModelValue.current = value;
          return status();
        },
        plan: async (_projectId: string, target: "dialogue" | "story") => {
          const lines = scriptLines(target);
          const characters = lines.reduce((sum, line) => sum + ttsText(line.text).length, 0);
          const speakers =
            target === "dialogue"
              ? dialogue.speakers.map((speaker) => ({ id: speaker.id, name: speaker.name, gender: speaker.gender }))
              : [{ id: "narrator", name: "Narrator", gender: "woman" as const }];
          const picks = autoVoices(
            dialogue.dialogueId,
            speakers.map((speaker) => speaker.gender),
          );
          return {
            target,
            speakers,
            voices:
              target === "dialogue"
                ? Object.fromEntries(speakers.map((speaker, index) => [speaker.id, picks[index]]))
                : { narrator: narratorVoice(content.songId) },
            lines: lines.length,
            characters,
            requests: { together: ttsRequestCount(lines, "together"), "per-line": ttsRequestCount(lines, "per-line") },
            estimatedSeconds: estimateSeconds(characters, lines.length),
            replaces: target === "dialogue" ? true : !!media.storyAudioSha256,
            existingMarks: target === "dialogue" ? marks.filter((mark) => mark.startMs !== null).length : storyMarks.length,
          };
        },
        generate: async (_projectId, input) => {
          if (keys.size === 0) throw new Error("add your Google AI Studio API key in Settings first / اول کلید API را در تنظیمات وارد کنید");
          const lines = scriptLines(input.target);
          const total = ttsRequestCount(lines, input.mode);
          const slots = [...keys.keys()].sort((a, b) => a - b);
          let slot = status().activeSlot ?? slots[0];
          let switches = 0;
          const used = new Set<number>([slot]);
          for (let done = 0; done <= total; done += 1) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            // With several keys the preview simulates the first one running out halfway.
            if (slots.length > 1 && switches === 0 && done === Math.ceil(total / 2) && total > 1) {
              const next = slots[(slots.indexOf(slot) + 1) % slots.length];
              listeners.forEach((listener) => listener({ phase: "switch", done, total, fromSlot: slot, keySlot: next, reason: "daily" }));
              await new Promise((resolve) => setTimeout(resolve, 500));
              slot = next;
              switches += 1;
              used.add(slot);
            }
            listeners.forEach((listener) => listener({ phase: "request", done, total, keySlot: slot }));
          }
          keyStore.tts.active = slot;
          listeners.forEach((listener) => listener({ phase: "encode", done: total, total }));
          await new Promise((resolve) => setTimeout(resolve, 300));
          return {
            target: input.target,
            mode: input.mode,
            model: ttsModelValue.current,
            requests: total,
            cached: 0,
            durationMs: 24000,
            bytes: 384000,
            timed: input.mode === "per-line",
            voices: input.voices,
            keySlots: [...used].sort((a, b) => a - b),
            keySwitches: switches,
          };
        },
        cancel: async () => undefined,
        voiceSample: async () => {
          throw new Error("voice samples need the desktop app / نمونه صدا فقط در برنامه دسکتاپ");
        },
        convertWav: async (_projectId, kind) => ({ kind, beforeBytes: 384044, afterBytes: 48000, durationMs: 24046, keptMarks: marks.length }),
        onProgress: (callback) => {
          listeners.add(callback);
          return () => listeners.delete(callback);
        },
      };
    })(),
    autoSync: {
      status: async () => autoSyncStatus(),
      downloadModel: async (modelId) => {
        const spec = AUTO_SYNC_MODELS.find((model) => model.id === modelId);
        for (let percent = 0; percent <= 100; percent += 10) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          const received = Math.round(((spec?.bytes ?? 0) * percent) / 100);
          syncListeners.forEach((listener) => listener({ phase: "download", percent, receivedBytes: received, totalBytes: spec?.bytes, bytesPerSecond: 60e6 }));
        }
        downloadedModels.add(modelId);
        return autoSyncStatus();
      },
      deleteModel: async (modelId) => {
        downloadedModels.delete(modelId);
        return autoSyncStatus();
      },
      downloadSeparator: async () => {
        for (let percent = 0; percent <= 100; percent += 20) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          const received = Math.round((SEPARATOR_MODEL.bytes * percent) / 100);
          syncListeners.forEach((listener) =>
            listener({ phase: "download", percent, receivedBytes: received, totalBytes: SEPARATOR_MODEL.bytes, bytesPerSecond: 40e6 }),
          );
        }
        separatorDownloaded = true;
        return autoSyncStatus();
      },
      deleteSeparator: async () => {
        separatorDownloaded = false;
        return autoSyncStatus();
      },
      separate: async (_projectId, input) => {
        // Browser preview: no network model; the "vocal" is the song itself.
        for (let percent = 0; percent <= 100; percent += 10) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          syncListeners.forEach((listener) => listener({ phase: "separate", percent }));
        }
        const pcm = new Int16Array(input.pcm.buffer.slice(input.pcm.byteOffset, input.pcm.byteOffset + input.pcm.byteLength));
        return { wav: wavInterleaved(pcm, input.sampleRate, input.channels), cached: false, elapsedMs: 1300, quality: input.quality, threads: 4 };
      },
      cancel: async () => undefined,
      onProgress: (callback) => {
        syncListeners.add(callback);
        return () => syncListeners.delete(callback);
      },
      run: async (_projectId, input) => {
        // Browser preview: no whisper. Words are simulated by spreading the
        // story text over the narration; the waveform refinement is real.
        for (let percent = 0; percent <= 100; percent += 20) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          syncListeners.forEach((listener) => listener({ phase: "transcribe", percent }));
        }
        const mode = demoReetalk ? "dialogue" : input.target === "lyrics" ? "lyrics" : "story";
        const lines = demoReetalk
          ? dialogue.turns.map((turn) => ({ id: turn.id, text: turn.text }))
          : mode === "lyrics"
            ? content.lyrics.map((line) => ({ id: line.id, text: line.text }))
            : storyTimingLines(content).map((line) => ({ id: line.id, text: line.text }));
        const pcm = new Int16Array(input.pcm.buffer.slice(input.pcm.byteOffset, input.pcm.byteOffset + input.pcm.byteLength));
        const durationMs =
          (demoReetalk || mode === "lyrics" ? media.durationMs : media.storyAudioDurationMs) ?? Math.round((pcm.length / input.sampleRate) * 1000);
        const words: WhisperWord[] = [];
        const total = lines.reduce((sum, line) => sum + line.text.length + 8, 0);
        let cursor = 0;
        for (const line of lines) {
          const span = ((line.text.length + 8) / total) * durationMs;
          const parts = line.text.split(/\s+/).filter(Boolean);
          parts.forEach((part, index) => {
            const startMs = Math.round(cursor + (span * 0.9 * index) / parts.length);
            words.push({ text: part, startMs, endMs: Math.round(startMs + (span * 0.9) / parts.length), p: 0.9 });
          });
          cursor += span;
        }
        const language = demoReetalk ? dialogue.targetLanguage : content.targetLanguage;
        const proposal = proposeTimings({ lines, words, language, durationMs, envelope: energyEnvelope(pcm, input.sampleRate), mode });
        return { ...proposal, mode, modelId: input.modelId, language, cached: false, elapsedMs: 900, durationMs };
      },
    },
    review: {
      approve: async (_projectId, input) => {
        approvedAt = new Date().toISOString();
        approvedBy = input.approver;
        return detail();
      },
      revoke: async () => {
        approvedAt = null;
        approvedBy = null;
        return detail();
      },
    },
    exports: {
      preflight: async () => preflight(),
      run: async (_projectId, options) => mockExport(options),
      quick: async (_projectId, input) =>
        mockExport({
          encryptionKeyId: "enc-main",
          signatureKeyId: "sig-studio-preview",
          displayVersion: input?.displayVersion ?? "1.0.0",
          manifestBaseUrl: input?.manifestBaseUrl ?? "",
          useTestKeys: true,
          ...(input?.access ? { access: input.access } : {}),
        }),
      verify: async () => ({ ...preflight(), verified: true, detail: ["Browser preview: nothing is written to disk."] }),
      stage: async () => null,
      publish: async (_exportId, manifestUrl) => ({
        exportId: "exp-preview",
        manifestUrl,
        remotePackSha256: exportsList[0]?.packSha256 ?? "",
        remoteManifestSha256: exportsList[0]?.manifestSha256 ?? "",
        verifiedAt: new Date().toISOString(),
        publishedAt: new Date().toISOString(),
      }),
      openFolder: async () => undefined,
    },
    stats: {
      get: async (scope): Promise<StatsReport> => ({
        generatedAt: new Date().toISOString(),
        scope: scope.scope,
        targetLanguage: scope.targetLanguage ?? "all",
        sourcesHash: "preview-sources-hash",
        songs: 1,
        versions: exportsList.length,
        languages: [
          {
            targetLanguage: "en",
            songs: 1,
            versions: exportsList.length,
            uniqueLexemes: new Set(content.vocabulary.map((word) => word.normalizedKey)).size,
            lexemeEntries: content.vocabulary.length,
            sentences: content.sentences.length,
            grammarCards: content.grammar.length,
            idioms: content.idioms.length,
            lyricLines: content.lyrics.length,
            questions: content.questions.length,
            vocabTables: content.vocabularyTables.length,
            published: 0,
            missingFiles: 0,
          },
        ],
        notices: ["Browser preview: numbers are computed from the in-memory demo project."],
      }),
      save: async () => null,
    },
    // Reels (1.0.45): specs in localStorage, media as object URLs of dropped files (or drawn demo images).
    reels: {
      load: async (projectId) => {
        try {
          return normalizeReelsDoc(JSON.parse(window.localStorage.getItem(`reedance.mock.reels.${projectId}`) ?? "{}"));
        } catch {
          return { version: 1, reels: [] };
        }
      },
      save: async (projectId, doc) => {
        const clean = normalizeReelsDoc(JSON.parse(JSON.stringify(doc)));
        window.localStorage.setItem(`reedance.mock.reels.${projectId}`, JSON.stringify(clean));
        return clean;
      },
      importMedia: async (kind, files) => {
        if (files && files.length > 0) {
          return files.slice(0, kind === "video" ? 1 : 30).map((file) => {
            const ext = (file.name.split(".").pop() ?? "").toLowerCase();
            const fallback = kind === "video" ? "mp4" : "png";
            const assetId = `${mockHex(`${file.name}:${file.size}:${file.lastModified}`)}.${REEL_ASSET_ID.test(`${"0".repeat(24)}.${ext}`) ? ext : fallback}`;
            const asset: ReelAsset = { assetId, kind, name: file.name, bytes: file.size, url: URL.createObjectURL(file) };
            mockReelAssets.set(assetId, asset);
            return asset;
          });
        }
        if (kind === "video") return [];
        const assets: ReelAsset[] = [];
        for (let index = 0; index < 3; index += 1) {
          const seed = mockReelAssets.size + index;
          const url = mockReelImage(seed);
          const assetId = `${mockHex(`demo-image-${seed}`)}.png`;
          const asset: ReelAsset = { assetId, kind: "image", name: `demo-${seed + 1}.svg`, bytes: url.length, url };
          mockReelAssets.set(assetId, asset);
          assets.push(asset);
        }
        return assets;
      },
      describe: async (assets) => assets.map((entry) => mockReelAssets.get(entry.assetId)).filter((entry): entry is ReelAsset => entry !== undefined),
      saveOutput: async (input) => {
        const blob = new Blob([input.bytes], { type: input.kind === "mp4" ? "video/mp4" : "image/png" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = input.defaultName;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return `browser-download://${input.defaultName}`;
      },
    },
    songClass: {
      state: async () => mockClassState(),
      importAudio: async () => mockClassState(),
      removeAudio: async (_projectId, track) => {
        delete classDoc.tracks[track];
        classDoc.timings[track] = {};
        return mockClassState();
      },
      saveTimings: async (_projectId, track, entries, overwrite) => {
        if (!content.class) throw new Error("no class");
        const merged = mergeClassTimings(classDoc, content.class, track, entries, overwrite === true);
        classDoc = merged.doc;
        return { applied: merged.applied, kept: merged.kept, state: mockClassState() };
      },
      clearTimings: async (_projectId, track, segmentIds) => {
        if (!segmentIds) classDoc.timings[track] = {};
        else if (content.class) {
          const keys = classSegmentKeys(content.class);
          for (const segment of content.class.segments) if (segmentIds.includes(segment.id)) delete classDoc.timings[track][keys.get(segment.id)!];
        }
        return mockClassState();
      },
      setVoices: async (_projectId, voices) => {
        classDoc.voices = { ...voices };
        return mockClassState();
      },
      ttsPlan: async (_projectId, track) => {
        const segments = (content.class?.segments ?? []).filter((segment) => segment.track === track);
        const characters = segments.reduce((sum, segment) => sum + segment.text.length, 0);
        return {
          track,
          segments: segments.length,
          characters,
          requests: content.class ? classChunks(content.class, track).length : 0,
          cachedRequests: 0,
          estimatedSeconds: Math.round(characters / 12 + segments.length * 0.7),
          voices: track === "teacher" ? { teacher: classDoc.voices.teacher ?? "Kore" } : { modelA: classDoc.voices.modelA ?? "Puck" },
          genders: track === "teacher" ? { teacher: content.class?.voices.teacher ?? "woman" } : { modelA: content.class?.voices.model ?? "man" },
          twoSpeakers: false,
          replaces: !!classDoc.tracks[track],
        };
      },
      ttsGenerate: async (_projectId, input) => {
        // Browser preview: no speech; the "recording" is laid out from the estimates so the simulator has timings.
        if (!content.class) throw new Error("no class");
        let cursor = 300;
        const order = classTrackOrder(content.class, input.track);
        classDoc.timings[input.track] = {};
        const keys = classSegmentKeys(content.class);
        for (const segment of order) {
          const length = estimateSegmentMs(segment);
          classDoc.timings[input.track][keys.get(segment.id)!] = { startMs: cursor, endMs: cursor + length, source: "tts", confidence: 0.75 };
          cursor += length + 700;
        }
        classDoc.tracks[input.track] = {
          assetId: `${mockHex(`class-${input.track}`)}.mp3`,
          sha256: fakeSha(`class-${input.track}`),
          extension: "mp3",
          mimeType: "audio/mpeg",
          durationMs: cursor,
          bytes: Math.round(cursor * 8),
          source: "tts",
          label: "Gemini TTS (preview)",
          createdAt: new Date().toISOString(),
          order: order.map((segment) => keys.get(segment.id)!),
        };
        return {
          track: input.track,
          model: "gemini-3.8-flash-tts",
          requests: 0,
          cached: 0,
          durationMs: cursor,
          bytes: Math.round(cursor * 8),
          timed: order.length,
          lowConfidence: 0,
          voices: input.voices,
          keySlots: [],
          keySwitches: 0,
          suspectShort: false,
        };
      },
    },
    voices: {
      state: async () => mockVoicesState(),
      importBox: async (_projectId, boxId) => {
        voicesDoc.files[boxId] = { ...mockAsset(`voice-${boxId}`, 120_000), origin: "upload" };
        return mockVoicesState();
      },
      removeBox: async (_projectId, boxId) => {
        delete voicesDoc.files[boxId];
        return mockVoicesState();
      },
      importSource: async () => {
        const total = (content.voices?.boxes ?? []).reduce((sum, box) => sum + estimateBoxMs(box) + 2000, 500);
        voicesDoc = { ...voicesDoc, source: { ...mockAsset("voices-source", total), origin: "import" }, bounds: {} };
        return mockVoicesState();
      },
      removeSource: async () => {
        delete voicesDoc.source;
        voicesDoc.bounds = {};
        return mockVoicesState();
      },
      saveBounds: async (_projectId, entries, overwrite) => {
        let applied = 0;
        let kept = 0;
        for (const entry of entries) {
          const existing = voicesDoc.bounds[entry.boxId];
          if (existing && (existing.confirmed || existing.source === "manual") && !overwrite && entry.source !== "manual") {
            kept += 1;
            continue;
          }
          voicesDoc.bounds[entry.boxId] = { ...entry };
          applied += 1;
        }
        return { applied, kept, state: mockVoicesState() };
      },
      cut: async (_projectId, input) => {
        for (const slice of input.slices) {
          const bound = voicesDoc.bounds[slice.boxId];
          voicesDoc.files[slice.boxId] = {
            ...mockAsset(`cut-${slice.boxId}`, Math.round((slice.pcm.byteLength / 2 / input.sampleRate) * 1000)),
            origin: "cut",
            ...(bound && voicesDoc.source ? { cutFrom: { sourceSha: voicesDoc.source.sha256, startMs: bound.startMs, endMs: bound.endMs } } : {}),
          };
        }
        return mockVoicesState();
      },
      record: async (_projectId, input) => {
        const ms = Math.round((input.pcm.byteLength / 2 / input.sampleRate) * 1000);
        if (input.target === "source") voicesDoc = { ...voicesDoc, source: { ...mockAsset("voices-recorded", ms), origin: "record" }, bounds: {} };
        else voicesDoc.files[input.target] = { ...mockAsset(`record-${input.target}`, ms), origin: "record" };
        return mockVoicesState();
      },
      setVoice: async (_projectId, voice) => {
        if (voice) voicesDoc.voice = voice;
        else delete voicesDoc.voice;
        return mockVoicesState();
      },
      ttsPlan: async () => {
        const boxes = voiceScriptBoxes(content.voices);
        const characters = boxes.reduce((sum, box) => sum + box.text.length + 2, 0);
        return {
          boxes: boxes.length,
          characters,
          requests: 1,
          cachedRequests: 0,
          estimatedSeconds: Math.round(characters / 13 + Math.max(0, boxes.length - 1) * 2),
          gender: content.voices?.teacher?.gender === "man" ? "man" : "woman",
          voice: voicesDoc.voice ?? (content.voices?.teacher?.gender === "man" ? "Puck" : "Kore"),
          missingScripts: boxes.filter((box) => !box.text).map((box) => box.id),
          replaces: !!voicesDoc.source,
        };
      },
      ttsGenerate: async (_projectId, input) => {
        // Browser preview: no speech; the "recording" and its box files are laid out from the script estimates.
        const boxes = content.voices?.boxes ?? [];
        let cursor = 300;
        const bounds: VoicesStoreDoc["bounds"] = {};
        const files: VoicesStoreDoc["files"] = {};
        for (const box of boxes) {
          const length = Math.max(4000, estimateBoxMs(box));
          bounds[box.id] = { startMs: cursor, endMs: cursor + length, source: "tts", confidence: 0.8 };
          files[box.id] = {
            ...mockAsset(`tts-${box.id}`, length),
            origin: "cut",
            cutFrom: { sourceSha: fakeSha("voices-tts"), startMs: cursor, endMs: cursor + length },
          };
          cursor += length + 2000;
        }
        voicesDoc = { ...voicesDoc, source: { ...mockAsset("voices-tts", cursor), sha256: fakeSha("voices-tts"), origin: "tts" }, bounds, files };
        return {
          model: "gemini-3.8-flash-tts",
          requests: 0,
          cached: 0,
          durationMs: cursor,
          bytes: Math.round(cursor * 8),
          voice: input.voice ?? "Kore",
          boxes: boxes.length,
          lowConfidence: 0,
          keySlots: [],
          keySwitches: 0,
          suspectShort: false,
        };
      },
      saveSheet: async () => null,
    },
  };
}

const mockReelAssets = new Map<string, ReelAsset>();

function mockHex(seed: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  let out = "";
  for (let round = 0; out.length < 24; round += 1) {
    for (const char of `${seed}:${round}`) {
      a = Math.imul(a ^ char.charCodeAt(0), 16777619) >>> 0;
      b = Math.imul(b + char.charCodeAt(0), 2246822519) >>> 0;
    }
    out += ((a ^ b) >>> 0).toString(16).padStart(8, "0");
  }
  return out.slice(0, 24);
}

/** Flat-colour demo photo for the browser preview (no network). */
function mockReelImage(seed: number): string {
  const hue = (seed * 83 + 200) % 360;
  const circles = Array.from({ length: 7 }, (_, index) => {
    const x = 120 + ((index * 173) % 520);
    const y = 160 + ((index * 241) % 980);
    const r = 80 + ((index * 37) % 140);
    return `<circle cx='${x}' cy='${y}' r='${r}' fill='hsl(${(hue + index * 40) % 360},70%,60%)' fill-opacity='0.35'/>`;
  }).join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='720' height='1280' viewBox='0 0 720 1280'><rect width='720' height='1280' fill='hsl(${hue},45%,28%)'/>${circles}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
