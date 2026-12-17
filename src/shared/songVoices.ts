import type { DraftContent, Issue, LyricLine } from "./types";
import { normalizeVoiceAnswer } from "./voiceAnswer";

/**
 * Teacher voices tab «ویس‌ها» (Studio 1.0.48, docs/interop/SONG_VOICES_FA.md,
 * contracts/lesson-voices.fragment.json).
 *
 * A song gets a few (3–5, at most 6) teaching boxes. Each box is one point
 * the other tabs do not give (or give too briefly), a short note, examples,
 * its own teacher recording of 1.5–3 minutes and 1–3 questions that open
 * after the recording ends or after «متوجه شدم».
 *
 * The draft holds only text (`scriptFa` is the teacher's script, draft only).
 * The pack holds one audio file per box (`voice-v-N.<ext>`), whichever way the
 * Studio made it (uploaded per box, or one recording / one Gemini request cut
 * at the box boundaries). No sentence timings ever leave the Studio.
 *
 * Process independent: types, rules V1–V12, warnings and the published shape.
 */

export const VOICE_BOX_IDS = ["v-1", "v-2", "v-3", "v-4", "v-5", "v-6"] as const;
export type VoiceBoxId = (typeof VOICE_BOX_IDS)[number];
export const VOICE_BOX_MAX = VOICE_BOX_IDS.length;

export const VOICE_FOCUS = ["colloquial", "sound", "meaning", "usage", "mistake"] as const;
export type VoiceFocus = (typeof VOICE_FOCUS)[number];

export const VOICE_FOCUS_LABELS: Record<VoiceFocus, { fa: string; en: string; hintFa: string }> = {
  colloquial: { fa: "زبان محاوره", en: "Colloquial", hintFa: "چیزی که ترجمه نمی‌دهد: شکل محاوره‌ای، دستور شکسته، حذف‌ها" },
  sound: { fa: "تلفظ و شنیدن", en: "Sound", hintFa: "تلفظ، وصل شدن کلمه‌ها، چیزی که در آهنگ شنیده نمی‌شود" },
  meaning: { fa: "معنای پشت خط", en: "Meaning", hintFa: "استعاره، کنایه، منظور واقعی خواننده" },
  usage: { fa: "کاربرد در مکالمه", en: "Usage", hintFa: "همین را در گفت‌وگوی واقعی چطور بگوییم" },
  mistake: { fa: "اشتباه رایج", en: "Typical mistake", hintFa: "اشتباهی که فارسی‌زبان‌ها معمولاً می‌کنند" },
};

export type VoiceGender = "woman" | "man";

export interface VoiceTeacher {
  nameFa?: string;
  gender?: VoiceGender;
}

export interface VoiceExample {
  text: string;
  meaningFa: string;
}

export interface VoiceLinks {
  lexemeIds?: string[];
  grammarIds?: string[];
  sentenceIds?: string[];
  noteIds?: string[];
}

export type VoiceAudioExtension = "mp3" | "m4a" | "wav";
export type VoiceAudioMime = "audio/mpeg" | "audio/mp4" | "audio/wav";

export interface VoiceAudio {
  path: string;
  mimeType: VoiceAudioMime;
  durationMs: number;
  sha256: string;
}

export interface VoiceOption {
  id: string;
  text: string;
}

interface VoiceCheckBase {
  questionFa: string;
  explainFa: string;
  /** Reserved: «دوباره گوش بده» starts here instead of the start of the box voice. */
  replayFromMs?: number;
}
export interface VoiceChoiceCheck extends VoiceCheckBase {
  type: "choice";
  options: VoiceOption[];
  correctId: string;
}
export interface VoiceListenCheck extends VoiceCheckBase {
  type: "listen";
  /** The song line the learner listens to (played from the song audio). */
  lineId: string;
  options: VoiceOption[];
  correctId: string;
}
export interface VoiceTrueFalseCheck extends VoiceCheckBase {
  type: "truefalse";
  statement: string;
  answer: boolean;
}
export interface VoiceBlankCheck extends VoiceCheckBase {
  type: "blank";
  text: string;
  answers: string[];
  options?: string[];
}
export interface VoiceMatchPair {
  id: string;
  left: string;
  right: string;
}
export interface VoiceMatchCheck extends VoiceCheckBase {
  type: "match";
  pairs: VoiceMatchPair[];
}
export interface VoiceOrderCheck extends VoiceCheckBase {
  type: "order";
  /** In the correct order; the app shuffles them. */
  chunks: VoiceOption[];
}
export type VoiceCheck = VoiceChoiceCheck | VoiceListenCheck | VoiceTrueFalseCheck | VoiceBlankCheck | VoiceMatchCheck | VoiceOrderCheck;
export type VoiceCheckType = VoiceCheck["type"];
export const VOICE_CHECK_TYPES: readonly VoiceCheckType[] = ["choice", "listen", "truefalse", "blank", "match", "order"];

export const VOICE_CHECK_LABELS: Record<VoiceCheckType, { fa: string; en: string }> = {
  choice: { fa: "چندگزینه‌ای", en: "Choice" },
  listen: { fa: "شنیدنی", en: "Listen" },
  truefalse: { fa: "درست/غلط", en: "True/false" },
  blank: { fa: "جای خالی", en: "Blank" },
  match: { fa: "وصل‌کردنی", en: "Match" },
  order: { fa: "مرتب‌کردنی", en: "Order" },
};

export interface VoiceBox {
  id: string;
  titleFa: string;
  focus: VoiceFocus;
  lineIds?: string[];
  noteFa: string;
  examples?: VoiceExample[];
  links?: VoiceLinks;
  checks: VoiceCheck[];
  /** Draft only: what the teacher says (Gemini text, recording sheet, Whisper reference). */
  scriptFa?: string;
  /** Published only. */
  audio?: VoiceAudio;
}

export interface SongVoices {
  version: 1;
  teacher?: VoiceTeacher;
  boxes: VoiceBox[];
}

/* ------------------------------------------------------------------ */
/* Targets (guide §4)                                                   */
/* ------------------------------------------------------------------ */

export const VOICE_TARGET = {
  boxesMin: 3,
  boxesMax: 5,
  boxMinMs: 90_000,
  boxMaxMs: 180_000,
  /** Outside these a box is reported (warning). */
  boxWarnLowMs: 60_000,
  boxWarnHighMs: 240_000,
  totalMinMs: 8 * 60_000,
  totalMaxMs: 12 * 60_000,
  totalWarnHighMs: 15 * 60_000,
  checksMax: 3,
} as const;

/** Persian speech of a teacher: about 13 characters per second. */
export const VOICE_CHARS_PER_SECOND = 13;

export function estimateBoxMs(box: Pick<VoiceBox, "scriptFa">): number {
  const chars = [...(box.scriptFa ?? "").trim()].length;
  return Math.round((chars / VOICE_CHARS_PER_SECOND) * 1000);
}

/** Script characters for a target length (for the content writer). */
export function scriptCharsFor(ms: number): number {
  return Math.round((ms / 1000) * VOICE_CHARS_PER_SECOND);
}

/* ------------------------------------------------------------------ */
/* Builders for the Studio editor                                       */
/* ------------------------------------------------------------------ */

export function nextVoiceBoxId(voices: SongVoices | undefined): VoiceBoxId | null {
  const used = new Set((voices?.boxes ?? []).map((box) => box.id));
  return VOICE_BOX_IDS.find((id) => !used.has(id)) ?? null;
}

export function newVoiceCheck(type: VoiceCheckType, lineId?: string): VoiceCheck {
  const base = { questionFa: "", explainFa: "" };
  switch (type) {
    case "choice":
      return {
        ...base,
        type,
        options: [
          { id: "o-1", text: "" },
          { id: "o-2", text: "" },
          { id: "o-3", text: "" },
        ],
        correctId: "o-1",
      };
    case "listen":
      return {
        ...base,
        type,
        lineId: lineId ?? "",
        options: [
          { id: "o-1", text: "" },
          { id: "o-2", text: "" },
        ],
        correctId: "o-1",
      };
    case "truefalse":
      return { ...base, type, statement: "", answer: true };
    case "blank":
      return { ...base, type, text: "___", answers: [""] };
    case "match":
      return {
        ...base,
        type,
        pairs: [
          { id: "p-1", left: "", right: "" },
          { id: "p-2", left: "", right: "" },
          { id: "p-3", left: "", right: "" },
        ],
      };
    case "order":
      return {
        ...base,
        type,
        chunks: [
          { id: "c-1", text: "" },
          { id: "c-2", text: "" },
          { id: "c-3", text: "" },
        ],
      };
  }
}

export function newVoiceBox(id: string, lineId?: string): VoiceBox {
  return {
    id,
    titleFa: "",
    focus: "usage",
    ...(lineId ? { lineIds: [lineId] } : {}),
    noteFa: "",
    examples: [{ text: "", meaningFa: "" }],
    checks: [newVoiceCheck("choice")],
    scriptFa: "",
  };
}

export function newVoicesSkeleton(content: Pick<DraftContent, "lyrics">): SongVoices {
  return { version: 1, teacher: { nameFa: "", gender: "woman" }, boxes: [newVoiceBox("v-1", content.lyrics[0]?.id)] };
}

/** Renumber ids that must be sequential (options o-N, pairs p-N, chunks c-N) after an edit removed one. */
export function renumberCheck(check: VoiceCheck): VoiceCheck {
  const copy = structuredClone(check);
  if (copy.type === "choice" || copy.type === "listen") {
    const correctIndex = copy.options.findIndex((option) => option.id === copy.correctId);
    copy.options = copy.options.map((option, index) => ({ ...option, id: `o-${index + 1}` }));
    copy.correctId = `o-${Math.max(0, correctIndex) + 1}`;
  } else if (copy.type === "match") {
    copy.pairs = copy.pairs.map((pair, index) => ({ ...pair, id: `p-${index + 1}` }));
  } else if (copy.type === "order") {
    copy.chunks = copy.chunks.map((chunk, index) => ({ ...chunk, id: `c-${index + 1}` }));
  }
  return copy;
}

/* ------------------------------------------------------------------ */
/* Rules V1–V12 (errors) and W1–W8 (warnings), guide §7                 */
/* ------------------------------------------------------------------ */

const PERSIAN = /[\u0600-\u06FF]/;
const MIME_BY_EXT: Record<VoiceAudioExtension, VoiceAudioMime> = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav" };

export function voiceMimeFor(extension: VoiceAudioExtension): VoiceAudioMime {
  return MIME_BY_EXT[extension];
}

export function voiceAudioPath(boxId: string, extension: VoiceAudioExtension): string {
  return `voice-${boxId}.${extension}`;
}

function issue(path: string, message: string, severity: Issue["severity"] = "error"): Issue {
  return { path, message, severity };
}

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) out.add(value);
    seen.add(value);
  }
  return [...out];
}

function sequential(ids: readonly string[], prefix: string): boolean {
  return ids.every((id, index) => id === `${prefix}-${index + 1}`);
}

export function boxPath(boxId: string): string {
  return `voices.boxes.${boxId}`;
}

/** What the voice rules need from the song. */
export interface VoiceRuleContext {
  lyrics: readonly LyricLine[];
  targetLanguage: string;
  lexemeIds: ReadonlySet<string>;
  grammarIds: ReadonlySet<string>;
  sentenceIds: ReadonlySet<string>;
  noteIds: ReadonlySet<string>;
}

export function ruleContext(content: DraftContent): VoiceRuleContext {
  return {
    lyrics: content.lyrics ?? [],
    targetLanguage: content.targetLanguage,
    lexemeIds: new Set((content.vocabulary ?? []).map((word) => word.lexemeId)),
    grammarIds: new Set((content.grammar ?? []).map((item) => item.id)),
    sentenceIds: new Set((content.sentences ?? []).map((item) => item.id)),
    noteIds: new Set((content.notes ?? []).map((item) => item.id)),
  };
}

export interface VoiceRuleOptions {
  /** Published lesson: audio is required and checked (V10, V11), teacher complete (V12). */
  published?: boolean;
}

/**
 * V1–V12. Never throws on a malformed object (the schema reports the shape).
 *
 *  V1  box ids unique
 *  V2  lineIds and listen.lineId name existing lyric lines with text
 *  V3  links name existing vocabulary / grammar / sentences & expressions / notes
 *  V4  a box is tied to the song: at least one line or one link
 *  V5  choice / listen: options o-1… in order, distinct texts, correctId is an option
 *  V6  blank: exactly one ___, distinct answers, options hold answers[0] and no other accepted answer
 *  V7  match: pairs p-1… in order, distinct left and right sides
 *  V8  order: chunks c-1… in the correct order, distinct texts, at least two words in the result
 *  V9  Persian fields hold a Persian letter; example text is in the song language (no Persian letters)
 *  V10 replayFromMs is inside the box voice (published), or below 15 minutes (draft)
 *  V11 published: every box has audio voice-<id>.<ext> whose mimeType matches the extension
 *  V12 published: teacher name and gender are set
 */
export function validateVoicesSemantics(voices: SongVoices, ctx: VoiceRuleContext, options: VoiceRuleOptions = {}): Issue[] {
  const out: Issue[] = [];
  const boxes = Array.isArray(voices?.boxes) ? voices.boxes : [];
  const lineText = new Map(ctx.lyrics.map((line: LyricLine) => [line.id, line.text ?? ""]));
  const knownLine = (id: string): boolean => lineText.has(id) && !!lineText.get(id)!.trim();

  for (const id of duplicates(boxes.map((box) => box?.id ?? ""))) out.push(issue(boxPath(id), `V1 duplicate box id ${id}`));

  for (const box of boxes) {
    if (!box || typeof box !== "object") continue;
    const path = boxPath(box.id);
    // V2 + V3 + V4
    for (const id of box.lineIds ?? []) if (!knownLine(id)) out.push(issue(path, `V2 lineIds: unknown or empty lyric line ${id}`));
    const links = box.links ?? {};
    for (const id of links.lexemeIds ?? []) if (!ctx.lexemeIds.has(id)) out.push(issue(path, `V3 links.lexemeIds: unknown word ${id}`));
    for (const id of links.grammarIds ?? []) if (!ctx.grammarIds.has(id)) out.push(issue(path, `V3 links.grammarIds: unknown grammar ${id}`));
    for (const id of links.sentenceIds ?? []) if (!ctx.sentenceIds.has(id)) out.push(issue(path, `V3 links.sentenceIds: unknown sentence ${id}`));
    for (const id of links.noteIds ?? []) if (!ctx.noteIds.has(id)) out.push(issue(path, `V3 links.noteIds: unknown note ${id}`));
    const linkCount = (links.lexemeIds?.length ?? 0) + (links.grammarIds?.length ?? 0) + (links.sentenceIds?.length ?? 0) + (links.noteIds?.length ?? 0);
    if (!(box.lineIds ?? []).length && linkCount === 0) out.push(issue(path, "V4 the box is not tied to the song: add a lyric line (lineIds) or a link"));

    // V9 Persian / target-language text
    const persian: [string, string | undefined][] = [
      ["titleFa", box.titleFa],
      ["noteFa", box.noteFa],
      ["scriptFa", box.scriptFa],
    ];
    for (const [field, value] of persian)
      if (value !== undefined && value.trim() && !PERSIAN.test(value)) out.push(issue(path, `V9 ${field} has no Persian letter`));
    (box.examples ?? []).forEach((example, index) => {
      if (PERSIAN.test(example?.text ?? ""))
        out.push(issue(`${path}.examples.${index}`, "V9 example text must be in the song language (it has Persian letters)"));
      if (example?.meaningFa?.trim() && !PERSIAN.test(example.meaningFa)) out.push(issue(`${path}.examples.${index}`, "V9 meaningFa has no Persian letter"));
    });

    // Checks
    (Array.isArray(box.checks) ? box.checks : []).forEach((check, index) => {
      if (!check || typeof check !== "object") return;
      const where = `${path}.checks.${index}`;
      for (const [field, value] of [
        ["questionFa", check.questionFa],
        ["explainFa", check.explainFa],
      ] as const)
        if (value?.trim() && !PERSIAN.test(value)) out.push(issue(where, `V9 ${field} has no Persian letter`));
      if (check.type === "choice" || check.type === "listen") {
        const ids = (check.options ?? []).map((option) => option.id);
        if (!sequential(ids, "o")) out.push(issue(where, "V5 option ids must be o-1, o-2, … in order"));
        if (!ids.includes(check.correctId)) out.push(issue(where, `V5 correctId ${check.correctId} is not an option`));
        if (duplicates((check.options ?? []).map((option) => normalizeVoiceAnswer(option.text ?? ""))).length)
          out.push(issue(where, "V5 option texts must be distinct"));
        if (check.type === "listen" && !knownLine(check.lineId)) out.push(issue(where, `V2 listen.lineId: unknown or empty lyric line ${check.lineId}`));
      }
      if (check.type === "blank") {
        const text = check.text ?? "";
        if (text.split("___").length - 1 !== 1 || /_{4,}/.test(text)) out.push(issue(where, "V6 blank text needs exactly one ___ (three underscores)"));
        const answers = (check.answers ?? []).map((answer) => normalizeVoiceAnswer(answer));
        if (duplicates(answers).length) out.push(issue(where, "V6 blank answers must be distinct"));
        if (check.options) {
          if (duplicates(check.options).length) out.push(issue(where, "V6 blank options must be distinct"));
          if (!check.options.includes(check.answers?.[0])) out.push(issue(where, "V6 blank options must contain answers[0]"));
          if ((check.answers ?? []).slice(1).some((answer) => check.options!.includes(answer)))
            out.push(issue(where, "V6 blank options may contain only one accepted answer"));
        }
      }
      if (check.type === "match") {
        const pairs = check.pairs ?? [];
        if (
          !sequential(
            pairs.map((pair) => pair.id),
            "p",
          )
        )
          out.push(issue(where, "V7 pair ids must be p-1, p-2, … in order"));
        if (duplicates(pairs.map((pair) => normalizeVoiceAnswer(pair.left ?? ""))).length) out.push(issue(where, "V7 left items must be distinct"));
        if (duplicates(pairs.map((pair) => normalizeVoiceAnswer(pair.right ?? ""))).length) out.push(issue(where, "V7 right items must be distinct"));
      }
      if (check.type === "order") {
        const chunks = check.chunks ?? [];
        if (
          !sequential(
            chunks.map((chunk) => chunk.id),
            "c",
          )
        )
          out.push(issue(where, "V8 chunk ids must be c-1, c-2, … in the correct order"));
        if (duplicates(chunks.map((chunk) => normalizeVoiceAnswer(chunk.text ?? ""))).length) out.push(issue(where, "V8 chunk texts must be distinct"));
      }
      // V10
      if (check.replayFromMs !== undefined) {
        const limit = options.published ? box.audio?.durationMs : 900_000;
        if (limit !== undefined && check.replayFromMs >= limit)
          out.push(issue(where, `V10 replayFromMs ${check.replayFromMs} is not inside the box voice (${limit} ms)`));
      }
    });

    // V11
    if (options.published) {
      const audio = box.audio;
      if (!audio) out.push(issue(path, "V11 a published box needs its audio"));
      else {
        const match = /^voice-(v-[1-6])\.(mp3|m4a|wav)$/.exec(audio.path ?? "");
        if (!match || match[1] !== box.id) out.push(issue(path, `V11 audio.path must be voice-${box.id}.mp3|m4a|wav (is ${audio.path})`));
        else if (MIME_BY_EXT[match[2] as VoiceAudioExtension] !== audio.mimeType) out.push(issue(path, `V11 ${audio.path} does not match ${audio.mimeType}`));
      }
    } else if (box.audio !== undefined) out.push(issue(path, "V11 a draft box has no audio (the Studio adds it on export)"));
  }

  // V12
  if (options.published && (!voices.teacher?.nameFa?.trim() || !voices.teacher?.gender))
    out.push(issue("voices.teacher", "V12 the published voices need the teacher name and gender"));
  return out;
}

/**
 * W1–W8: never block. Durations come from the stored audio when known
 * (Studio), from the published audio, or else from the script estimate.
 *
 *  W1  fewer than 3 or more than 5 boxes
 *  W2  a box voice outside 1–4 minutes (target 1.5–3)
 *  W3  all voices together above 15 minutes
 *  W4  a box has no example
 *  W5  a box has no scriptFa (no Gemini voice, no recording sheet, no Whisper)
 *  W6  a question copies the quiz tab (same text or same correct answer)
 *  W7  two boxes about the same lines with the same focus (probably one point twice)
 *  W8  the teacher name or voice gender is not set yet
 */
export function voicesWarnings(content: DraftContent, durations: Readonly<Record<string, number>> = {}): Issue[] {
  const voices = content.voices;
  if (!voices) return [];
  const out: Issue[] = [];
  const boxes = voices.boxes ?? [];
  const warn = (path: string, message: string): void => void out.push(issue(path, message, "warning"));
  if (boxes.length < VOICE_TARGET.boxesMin || boxes.length > VOICE_TARGET.boxesMax)
    warn("voices.boxes", `W1 ${boxes.length} box(es): a song gets ${VOICE_TARGET.boxesMin}–${VOICE_TARGET.boxesMax}`);
  let total = 0;
  const quizTexts = new Set<string>();
  for (const question of content.questions ?? []) {
    quizTexts.add(normalizeVoiceAnswer(question.promptFa ?? ""));
    if (question.type === "order") quizTexts.add(normalizeVoiceAnswer(question.chunks.map((chunk) => chunk.text).join(" ")));
    if (question.type === "typing") quizTexts.add(normalizeVoiceAnswer(question.context ?? ""));
  }
  quizTexts.delete("");
  const seen = new Map<string, string>();
  for (const box of boxes) {
    const path = boxPath(box.id);
    const ms = durations[box.id] ?? box.audio?.durationMs ?? estimateBoxMs(box);
    total += ms;
    if (ms > 0 && (ms < VOICE_TARGET.boxWarnLowMs || ms > VOICE_TARGET.boxWarnHighMs))
      warn(path, `W2 the voice of ${box.id} is ${Math.round(ms / 1000)} s; a box is 90–180 s`);
    if (!(box.examples ?? []).length) warn(path, "W4 the box has no example");
    if (!box.scriptFa?.trim() && !box.audio) warn(path, "W5 no scriptFa: Gemini, the recording sheet and Whisper need the teacher's text");
    for (const [index, check] of (box.checks ?? []).entries()) {
      // A generic instruction («جای خالی را پر کن») is no copy; the question itself is compared from 25 characters on.
      const question = [...(check.questionFa ?? "").trim()].length >= 25 ? check.questionFa : "";
      const texts = [question, check.type === "order" ? check.chunks.map((chunk) => chunk.text).join(" ") : "", check.type === "blank" ? check.text : ""];
      if (texts.some((text) => quizTexts.has(normalizeVoiceAnswer(text ?? ""))))
        warn(`${path}.checks.${index}`, "W6 this question copies the quiz tab; a box question must be its own");
    }
    const key = `${box.focus}|${[...(box.lineIds ?? [])].sort().join(",")}`;
    if ((box.lineIds ?? []).length && seen.has(key)) warn(path, `W7 ${box.id} and ${seen.get(key)} share the same lines and focus`);
    else seen.set(key, box.id);
  }
  if (total > VOICE_TARGET.totalWarnHighMs) warn("voices", `W3 all voices together are ${Math.round(total / 60000)} min; keep them at 8–12`);
  if (!voices.teacher?.nameFa?.trim() || !voices.teacher?.gender) warn("voices.teacher", "W8 set the teacher name and voice gender");
  return out;
}

/** Everything the Voices tab shows: V-errors of the draft, then the warnings. */
export function voicesIssues(content: DraftContent, durations: Readonly<Record<string, number>> = {}): Issue[] {
  if (!content.voices) return [];
  return [...validateVoicesSemantics(content.voices, ruleContext(content)), ...voicesWarnings(content, durations)];
}

/* ------------------------------------------------------------------ */
/* Draft and published shapes                                           */
/* ------------------------------------------------------------------ */

function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (item === undefined || item === null) continue;
      if (typeof item === "string" && item.trim() === "" && key !== "text") continue;
      if (Array.isArray(item) && item.length === 0) continue;
      if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(clean(item) as object).length === 0) continue;
      out[key] = clean(item);
    }
    return out as T;
  }
  return value;
}

/** Draft voices without empty optional fields and without audio. */
export function cleanDraftVoices(voices: SongVoices): SongVoices {
  const copy = clean(structuredClone(voices));
  copy.version = 1;
  copy.boxes = (copy.boxes ?? []).map((box) => {
    const { audio: _audio, ...rest } = box;
    void _audio;
    return rest;
  });
  return copy;
}

/** The voices written into lesson.json: no scripts, one audio entry per box. */
export function publishedVoices(voices: SongVoices, audio: ReadonlyMap<string, VoiceAudio>): SongVoices {
  const copy = cleanDraftVoices(voices);
  return {
    version: 1,
    teacher: { nameFa: copy.teacher?.nameFa?.trim() ?? "", gender: copy.teacher?.gender ?? "woman" },
    boxes: copy.boxes.map((box) => {
      const { scriptFa: _script, ...rest } = box;
      void _script;
      const entry = audio.get(box.id);
      return entry ? { ...rest, audio: entry } : rest;
    }),
  };
}

/* ------------------------------------------------------------------ */
/* Script helpers (TTS, recording sheet)                                */
/* ------------------------------------------------------------------ */

/** Stable fingerprint of a box script: the Studio marks a generated voice stale when it changes. */
export function scriptKey(text: string | undefined): string {
  const normalized = (text ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${normalized.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

/** Boxes that can go to Gemini (all of them need a script, in box order). */
export function voiceScriptBoxes(voices: SongVoices | undefined): { id: string; text: string }[] {
  return (voices?.boxes ?? []).map((box) => ({ id: box.id, text: (box.scriptFa ?? "").trim() }));
}

/** Plain-text recording sheet for a human teacher (pause of two seconds between boxes). */
export function recordingSheet(content: DraftContent): string {
  const voices = content.voices;
  if (!voices) return "";
  const parts = [
    `${content.title} — ${content.artist}`,
    `مدرس: ${voices.teacher?.nameFa ?? "—"}`,
    "",
    "راهنما: هر باکس را جدا بخوانید و بین دو باکس حدود دو ثانیه سکوت بگذارید (یا هر باکس را جدا ضبط کنید). هر باکس ۱٫۵ تا ۳ دقیقه.",
  ];
  for (const box of voices.boxes ?? []) {
    parts.push("", `— ${box.id} · ${box.titleFa} (حدود ${Math.round(estimateBoxMs(box) / 1000)} ثانیه) —`, (box.scriptFa ?? "").trim() || "(متن ندارد)");
  }
  return `${parts.join("\n")}\n`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
