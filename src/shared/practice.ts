/**
 * Practice v2 (1.0.61, contracts/lesson-practice.fragment.json): every question
 * and every listening exercise of a song is authored in the draft and published
 * in lesson.json; the Android app generates none of them any more
 * (docs/interop/ANDROID_PACKS_HANDOFF_FA.md, part B).
 *
 * - `listen` on a choice / order / typing question: the consecutive lyric lines
 *   whose audio the question plays. The clip times are computed here, at export,
 *   with the same rule the app uses for a line's end (`lineEnd`).
 * - `extraChunks` / `chunksLanguage` on an order question.
 * - `speak` questions, `gapFill` ("listen and fill in") and `echo` ("listen and say").
 *
 * The suggestion helpers port what the app used to do by itself, so the owner
 * gets the same starting point, but now reviews and edits it in the Studio
 * before it is frozen into the pack. Everything here is pure and deterministic.
 */
import type {
  DraftContent,
  EchoLines,
  GapFill,
  GapFillLine,
  GapLevel,
  Issue,
  Lesson,
  LyricLine,
  OrderQuestion,
  Question,
  QuestionListen,
  TypingQuestion,
} from "./types";

export const GAP_LEVELS: readonly GapLevel[] = ["easy", "medium", "hard"];
/** Share of a line's words hidden per level (the app's former automatic ratios). */
export const GAP_RATIO: Record<GapLevel, number> = { easy: 0.15, medium: 0.3, hard: 0.5 };
export const GAP_LEVEL_LABEL: Record<GapLevel, { fa: string; en: string }> = {
  easy: { fa: "آسون", en: "Easy" },
  medium: { fa: "متوسط", en: "Medium" },
  hard: { fa: "سخت", en: "Hard" },
};
/** Every easy / medium line carries at least this many wrong choices (the app adds none). */
export const GAP_MIN_DISTRACTORS = 3;
export const LISTEN_MAX_LINES = 4;
/** A listening clip longer than this is a passage, not a question. */
export const LISTEN_MAX_MS = 30_000;
/** A line is worth repeating with at least this many different real words. */
export const ECHO_MIN_WORDS = 3;
/** The app's former cap on generated listening questions; the suggestion keeps it. */
export const SUGGESTED_LISTENING = 5;

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

/** A token that is a word (not only punctuation): the only kind that can be hidden. */
export function isWordSurface(surface: string): boolean {
  return /[\p{L}\p{N}]/u.test(surface);
}

/** Same comparison as the app's `gapAnswerMatches`: case, quotes and outer punctuation don't count. */
export function practiceKey(text: string, locale = ""): string {
  let lower: string;
  try {
    lower = text.normalize("NFC").toLocaleLowerCase(locale || undefined);
  } catch {
    lower = text.normalize("NFC").toLowerCase();
  }
  return lower
    .replace(/[\u2019\u2018]/g, "'")
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function words(text: string): string[] {
  return text
    .trim()
    .split(/[\s\p{Z}]+/u)
    .filter((word) => word.length > 0);
}

/** Deterministic 32-bit string hash (stable across runs and machines). */
function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/* ------------------------------------------------------------------ */
/* Lines and clips                                                     */
/* ------------------------------------------------------------------ */

export function foreignLineIds(content: Pick<DraftContent, "lyrics" | "targetLanguage">): Set<string> {
  return new Set(content.lyrics.filter((line) => line.language && line.language !== content.targetLanguage).map((line) => line.id));
}

interface TimedLine {
  id: string;
  startMs: number;
  endMs?: number;
}

/**
 * Where a line stops, exactly as the app computes it (LyricGapGame.kt `lyricEnd`):
 * its own end but never past the next line's start; else the next start; else the
 * audio's end; at least 300 ms after the start.
 */
export function lineEnd(lyrics: readonly TimedLine[], index: number, durationMs: number): number {
  const line = lyrics[index];
  const next = lyrics[index + 1]?.startMs;
  const own = line.endMs;
  const fallback = durationMs > line.startMs ? durationMs : line.startMs + 6000;
  const end = own !== undefined ? (next !== undefined ? Math.min(own, next) : own) : (next ?? fallback);
  return Math.max(end, line.startMs + 300);
}

/** Indices of `lineIds` in the lyrics when they are known and consecutive, else null. */
export function consecutiveLines(lyrics: readonly { id: string }[], lineIds: readonly string[]): number[] | null {
  if (lineIds.length === 0) return null;
  const first = lyrics.findIndex((line) => line.id === lineIds[0]);
  if (first < 0) return null;
  const indices = lineIds.map((_, offset) => first + offset);
  return indices.every((index, offset) => lyrics[index]?.id === lineIds[offset]) ? indices : null;
}

/** The clip of a listening question: first line's start → last line's end (`lineEnd`). */
export function listenClip(lyrics: readonly TimedLine[], lineIds: readonly string[], durationMs: number): { startMs: number; endMs: number } | null {
  const indices = consecutiveLines(lyrics, lineIds);
  if (!indices) return null;
  const startMs = lyrics[indices[0]].startMs;
  const endMs = lineEnd(lyrics, indices[indices.length - 1], durationMs);
  return { startMs, endMs };
}

export function isListening(question: Question): question is Question & { listen: QuestionListen } {
  return !!question.listen && Array.isArray(question.listen.lineIds);
}

/* ------------------------------------------------------------------ */
/* Semantic rules                                                      */
/* ------------------------------------------------------------------ */

const LISTEN_TYPES = new Set<Question["type"]>(["choice", "order", "typing"]);

/**
 * Practice rules shared by the draft and the published lesson (no timing). The
 * Android installer applies the same list (guide part B §B6); messages name the
 * path so the Studio's issue list points at the field.
 */
export function practiceIssues(content: DraftContent): Issue[] {
  const issues: Issue[] = [];
  const error = (path: string, message: string): void => void issues.push({ path, message, severity: "error" });
  const warn = (path: string, message: string): void => void issues.push({ path, message, severity: "warning" });
  const lineIndex = new Map(content.lyrics.map((line, index) => [line.id, index]));
  const foreign = foreignLineIds(content);
  const locale = content.locale;

  let listening = 0;
  content.questions.forEach((question, index) => {
    const path = `questions[${index}]`;
    if (question.listen) {
      listening += 1;
      if (!LISTEN_TYPES.has(question.type)) error(`${path}.listen`, `a ${question.type} question cannot be a listening question (choice, order or typing only)`);
      const ids = question.listen.lineIds ?? [];
      if (ids.length < 1 || ids.length > LISTEN_MAX_LINES) error(`${path}.listen.lineIds`, `a listening question plays 1–${LISTEN_MAX_LINES} lines`);
      ids.forEach((id, position) => {
        if (!lineIndex.has(id)) error(`${path}.listen.lineIds[${position}]`, `unknown line "${id}"`);
        else if (foreign.has(id)) error(`${path}.listen.lineIds[${position}]`, `line "${id}" is in another language and must not be taught`);
      });
      if (ids.length > 1 && ids.every((id) => lineIndex.has(id)) && !consecutiveLines(content.lyrics, ids)) {
        error(`${path}.listen.lineIds`, "the lines of a listening question must be consecutive lyric lines, in order");
      }
      if (question.type === "order" && question.context?.trim()) {
        error(`${path}.context`, "a listening order question must not show the sentence (remove context)");
      }
    }
    if (question.type === "order") orderIssues(question, path, locale, error, warn);
    if (question.type === "speak") {
      if (words(question.text ?? "").filter(isWordSurface).length === 0) error(`${path}.text`, "a speaking question needs a sentence to say");
      const targets = [question.text, ...(question.accepted ?? [])].map((text) => practiceKey(text ?? "", locale));
      if (targets.some((key) => key.length === 0)) error(`${path}.accepted`, "accepted answers cannot be empty");
      if (new Set(targets).size !== targets.length) error(`${path}.accepted`, "accepted answers repeat the text or each other");
      if (question.minScore !== undefined && (!Number.isInteger(question.minScore) || question.minScore < 30 || question.minScore > 100)) {
        error(`${path}.minScore`, "minScore is a whole number from 30 to 100");
      }
    }
  });
  if (content.questions.length > 0 && listening === 0) {
    warn("questions", "no listening question: the app makes none of its own any more, so this song's quiz has no listening part");
  }

  if (content.gapFill) issues.push(...gapFillIssues(content, content.gapFill, lineIndex, foreign));
  else warn("gapFill", "no \"listen and fill in\" gaps: the app shows this game only when the pack has them");
  if (content.echo) issues.push(...echoIssues(content, content.echo, lineIndex, foreign));
  else warn("echo", "no \"listen and say\" lines: the app shows this game only when the pack has them");
  return issues;
}

function orderIssues(
  question: OrderQuestion,
  path: string,
  locale: string,
  error: (path: string, message: string) => void,
  warn: (path: string, message: string) => void,
): void {
  const language = question.chunksLanguage ?? "target";
  const chunkIds = new Set(question.chunks.map((chunk) => chunk.id));
  const chunkKeys = new Set(question.chunks.map((chunk) => practiceKey(chunk.text, language === "fa" ? "fa" : locale)));
  const extras = question.extraChunks ?? [];
  const seen = new Set<string>();
  extras.forEach((extra, position) => {
    const at = `${path}.extraChunks[${position}]`;
    if (chunkIds.has(extra.id) || seen.has(extra.id)) error(`${at}.id`, `piece id "${extra.id}" is used twice`);
    seen.add(extra.id);
    const key = practiceKey(extra.text, language === "fa" ? "fa" : locale);
    if (!key) error(`${at}.text`, "a wrong piece needs a text");
    else if (chunkKeys.has(key)) error(`${at}.text`, `wrong piece "${extra.text}" equals a right piece`);
  });
  if (extras.length && question.presentationOrder) {
    error(`${path}.presentationOrder`, "with extraChunks leave presentationOrder out (the app shuffles all pieces with the question id as the seed)");
  }
  if (language === "target" && !question.translationFa?.trim()) {
    warn(`${path}.translationFa`, "no Persian meaning: export copies it from the linked line when the sentence matches exactly, otherwise write it");
  }
}

function gapFillIssues(content: DraftContent, gapFill: GapFill, lineIndex: Map<string, number>, foreign: Set<string>): Issue[] {
  const issues: Issue[] = [];
  const error = (path: string, message: string): void => void issues.push({ path, message, severity: "error" });
  const levels = GAP_LEVELS.filter((level) => (gapFill.levels?.[level] ?? []).length > 0);
  if (levels.length === 0) error("gapFill.levels", "gapFill needs at least one level with lines");
  for (const level of GAP_LEVELS) {
    const rows = gapFill.levels?.[level];
    if (!rows) continue;
    if (rows.length === 0) error(`gapFill.levels.${level}`, "an empty level must be removed");
    const seen = new Set<string>();
    let previous = -1;
    rows.forEach((row, position) => {
      const path = `gapFill.levels.${level}[${position}]`;
      const index = lineIndex.get(row.lineId);
      if (index === undefined) return error(`${path}.lineId`, `unknown line "${row.lineId}"`);
      if (foreign.has(row.lineId)) return error(`${path}.lineId`, `line "${row.lineId}" is in another language`);
      if (seen.has(row.lineId)) error(`${path}.lineId`, `line "${row.lineId}" appears twice in this level`);
      seen.add(row.lineId);
      if (index <= previous) error(`${path}.lineId`, "lines must follow the lyric order");
      previous = Math.max(previous, index);
      const tokens = content.lyrics[index].tokens;
      const hidden: string[] = [];
      if (!row.tokens?.length) error(`${path}.tokens`, "hide at least one word");
      (row.tokens ?? []).forEach((tokenIndex, at) => {
        const token = tokens[tokenIndex];
        if (!Number.isInteger(tokenIndex) || !token) error(`${path}.tokens[${at}]`, `token ${tokenIndex} is not in line "${row.lineId}"`);
        else if (!isWordSurface(token.surface)) error(`${path}.tokens[${at}]`, `token ${tokenIndex} ("${token.surface}") is punctuation, not a word`);
        else hidden.push(practiceKey(token.surface, content.locale));
      });
      if (new Set(row.tokens ?? []).size !== (row.tokens ?? []).length) error(`${path}.tokens`, "a token is hidden twice");
      const distractors = row.distractors ?? [];
      const keys = distractors.map((text) => practiceKey(text, content.locale));
      if (level !== "hard" && distractors.length < GAP_MIN_DISTRACTORS) {
        error(`${path}.distractors`, `easy and medium lines need at least ${GAP_MIN_DISTRACTORS} wrong choices (the app adds none)`);
      }
      if (keys.some((key) => !key)) error(`${path}.distractors`, "a wrong choice cannot be empty or punctuation only");
      if (new Set(keys).size !== keys.length) error(`${path}.distractors`, "wrong choices repeat each other");
      keys.forEach((key, at) => {
        if (key && hidden.includes(key)) error(`${path}.distractors[${at}]`, `wrong choice "${distractors[at]}" is a hidden word of the line`);
      });
    });
  }
  return issues;
}

function echoIssues(content: DraftContent, echo: EchoLines, lineIndex: Map<string, number>, foreign: Set<string>): Issue[] {
  const issues: Issue[] = [];
  if (!echo.lineIds?.length) issues.push({ path: "echo.lineIds", message: "\"listen and say\" needs at least one line (or remove echo)", severity: "error" });
  const seen = new Set<string>();
  let previous = -1;
  (echo.lineIds ?? []).forEach((id, position) => {
    const path = `echo.lineIds[${position}]`;
    const index = lineIndex.get(id);
    if (index === undefined) return void issues.push({ path, message: `unknown line "${id}"`, severity: "error" });
    if (foreign.has(id)) return void issues.push({ path, message: `line "${id}" is in another language`, severity: "error" });
    if (seen.has(id)) issues.push({ path, message: `line "${id}" is listed twice`, severity: "error" });
    seen.add(id);
    if (index <= previous) issues.push({ path, message: "lines must follow the lyric order", severity: "error" });
    previous = Math.max(previous, index);
    const count = echoWords(content.lyrics[index].text, content.targetLanguage).length;
    if (count === 0) issues.push({ path, message: `line "${id}" has no word to say`, severity: "error" });
    else if (new Set(echoWords(content.lyrics[index].text, content.targetLanguage)).size < ECHO_MIN_WORDS) {
      issues.push({ path, message: `line "${id}" has fewer than ${ECHO_MIN_WORDS} different words`, severity: "warning" });
    }
  });
  return issues;
}

/** Rules of the published lesson only: clip times present and equal to the lyrics, Persian meaning of order questions. */
export function publishedPracticeIssues(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];
  const duration = lesson.media.audio.durationMs;
  // A lesson without any practice v2 part (Settings → publishPractice off) keeps the v1 rules.
  const v2 = hasPracticeV2(lesson);
  lesson.questions.forEach((question, index) => {
    const path = `questions[${index}]`;
    if (question.listen) {
      const { startMs, endMs, lineIds } = question.listen;
      const expected = listenClip(lesson.lyrics, lineIds, duration);
      if (startMs === undefined || endMs === undefined) {
        issues.push({ path: `${path}.listen`, message: "startMs and endMs are required in lesson.json", severity: "error" });
      } else if (!expected || expected.startMs !== startMs || expected.endMs !== endMs) {
        issues.push({ path: `${path}.listen`, message: `clip ${startMs}–${endMs} does not match the lyric timing${expected ? ` (${expected.startMs}–${expected.endMs})` : ""}`, severity: "error" });
      } else if (endMs > duration) {
        issues.push({ path: `${path}.listen.endMs`, message: "the clip ends after the audio", severity: "error" });
      } else if (endMs - startMs > LISTEN_MAX_MS) {
        issues.push({ path: `${path}.listen`, message: `the clip is longer than ${LISTEN_MAX_MS / 1000} s; use fewer lines`, severity: "error" });
      }
    }
    if (v2 && question.type === "order" && (question.chunksLanguage ?? "target") === "target" && !question.translationFa?.trim()) {
      issues.push({ path: `${path}.translationFa`, message: "an order question needs its Persian meaning (translationFa)", severity: "error" });
    }
  });
  return issues;
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

/**
 * The published questions: listening clips timed from the published lyrics, and the
 * Persian meaning of an order question copied from its linked line when the sentence
 * matches it exactly (never guessed otherwise).
 */
export function publishQuestions(questions: readonly Question[], lyrics: Lesson["lyrics"], durationMs: number, locale: string): Question[] {
  return questions.map((question) => {
    let next: Question = question;
    if (question.listen) {
      const clip = listenClip(lyrics, question.listen.lineIds, durationMs);
      next = { ...next, listen: { lineIds: [...question.listen.lineIds], ...(clip ?? {}) } };
    }
    if (next.type === "order" && (next.chunksLanguage ?? "target") === "target" && !next.translationFa?.trim()) {
      const sentence = practiceKey(next.chunks.map((chunk) => chunk.text).join(" "), locale);
      const lineIds = next.listen?.lineIds ?? (next.lineId ? [next.lineId] : []);
      const linked = lyrics.filter((line) => lineIds.includes(line.id));
      const text = linked.map((line) => line.text).join(" ");
      const meaning = linked.map((line) => line.translationFa.trim()).join(" ").trim();
      if (linked.length && meaning && practiceKey(words(text).join(" "), locale) === practiceKey(words(sentence).join(" "), locale)) {
        next = { ...next, translationFa: meaning };
      }
    }
    return next;
  });
}

/** `gapFill` without empty levels (undefined when nothing is left). */
export function publishGapFill(gapFill: GapFill | undefined): GapFill | undefined {
  if (!gapFill) return undefined;
  const levels: GapFill["levels"] = {};
  for (const level of GAP_LEVELS) {
    const rows = gapFill.levels?.[level];
    if (rows?.length) levels[level] = rows.map((row) => ({ lineId: row.lineId, tokens: [...row.tokens], ...(row.distractors?.length ? { distractors: [...row.distractors] } : {}) }));
  }
  return Object.keys(levels).length ? { version: 1, levels } : undefined;
}

export function publishEcho(echo: EchoLines | undefined): EchoLines | undefined {
  return echo?.lineIds?.length ? { version: 1, lineIds: [...echo.lineIds] } : undefined;
}

/** True when the lesson carries anything an app before practice v2 would reject or misread. */
export function hasPracticeV2(lesson: Pick<Lesson, "questions" | "gapFill" | "echo">): boolean {
  return (
    !!lesson.gapFill ||
    !!lesson.echo ||
    lesson.questions.some((question) => question.type === "speak" || !!question.listen || (question.type === "order" && (!!question.extraChunks || !!question.chunksLanguage)))
  );
}

/**
 * Settings → publishPractice off: lesson.json as before 1.0.61. Listening, speaking
 * and Persian-piece questions are left out (an older app cannot play or show them),
 * `extraChunks` / `chunksLanguage` / `gapFill` / `echo` are removed. Throws when no
 * question would be left (lesson v1 needs one).
 */
export function withoutPracticeV2(lesson: Lesson): Lesson {
  const questions = lesson.questions
    .filter((question) => question.type !== "speak" && !question.listen && !(question.type === "order" && question.chunksLanguage === "fa"))
    .map((question) => {
      if (question.type !== "order") return question;
      const { extraChunks: _extra, chunksLanguage: _language, ...rest } = question;
      void _extra;
      void _language;
      return rest as OrderQuestion;
    });
  if (questions.length === 0) {
    throw new Error(
      "همهٔ سؤال‌ها شنیداری یا گفتاری‌اند و با خاموش بودن «انتشار تمرین‌های نسخهٔ ۲» سؤالی نمی‌ماند / every question is a listening or speaking one: with Settings → publishPractice off no question is left",
    );
  }
  const { gapFill: _gap, echo: _echo, ...rest } = lesson;
  void _gap;
  void _echo;
  return { ...rest, questions };
}

/* ------------------------------------------------------------------ */
/* Suggestions (reviewed in the Studio, then frozen in the pack)       */
/* ------------------------------------------------------------------ */

function uniqueId(base: string, used: Set<string>): string {
  let id = base.slice(0, 80).replace(/-+$/, "");
  let index = 2;
  while (used.has(id)) id = `${base.slice(0, 76)}-${index++}`;
  used.add(id);
  return id;
}

/** [count] items taken evenly across [items] (beginning, middle and end of the song), in order. */
export function evenlySpread<T>(items: readonly T[], count: number): T[] {
  if (count <= 0) return [];
  if (items.length <= count) return [...items];
  return Array.from({ length: count }, (_, index) => items[Math.floor(((index + 0.5) * items.length) / count)]);
}

function sentenceParts(sentence: string[]): string[] {
  const size = Math.max(1, Math.ceil(sentence.length / 10));
  const parts: string[] = [];
  for (let index = 0; index < sentence.length; index += size) parts.push(sentence.slice(index, index + size).join(" "));
  return parts;
}

function pickWrong(pool: readonly string[], exclude: readonly string[], seed: string, count: number, locale: string, near?: string): string[] {
  const excluded = new Set(exclude.map((text) => practiceKey(text, locale)));
  const seen = new Set<string>();
  const candidates = pool
    .map((text) => text.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""))
    .filter((text) => {
      const key = practiceKey(text, locale);
      if (!key || excluded.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const target = near ? near.length : 0;
  return candidates
    .map((text) => ({ text, near: near ? Math.abs(text.length - target) : 0, order: hash(`${seed}|${text}`) }))
    .sort((a, b) => a.near - b.near || a.order - b.order)
    .slice(0, count)
    .map((item) => item.text);
}

/** Song-language lines with at least two different real words (a line of "oh oh yeah" teaches nothing). */
function teachingLines(content: DraftContent): LyricLine[] {
  const foreign = foreignLineIds(content);
  return content.lyrics.filter((line) => !foreign.has(line.id) && new Set(echoWords(line.text, content.targetLanguage)).size >= 2);
}

/** A token worth hiding or asking: a word that is not a singing sound. */
function teachableToken(surface: string, targetLanguage: string): boolean {
  return isWordSurface(surface) && echoWords(surface, targetLanguage).length > 0;
}

function wordPool(content: DraftContent): string[] {
  const foreign = foreignLineIds(content);
  return [
    ...content.lyrics.filter((line) => !foreign.has(line.id)).flatMap((line) => line.tokens.map((token) => token.surface)),
    ...content.vocabulary.map((word) => word.lemma),
  ].filter((word) => teachableToken(word, content.targetLanguage));
}

function persianPool(content: DraftContent): string[] {
  const foreign = foreignLineIds(content);
  return content.lyrics
    .filter((line) => !foreign.has(line.id))
    .flatMap((line) => words(line.translationFa))
    .filter(isWordSurface);
}

function lineLexemes(content: DraftContent, lines: LyricLine[]): string[] {
  const known = new Set(content.vocabulary.map((word) => word.lexemeId));
  return [...new Set(lines.flatMap((line) => line.tokens.map((token) => token.lexemeId).filter((id): id is string => !!id && known.has(id))))].slice(0, 20);
}

/**
 * Listening questions spread over the song (beginning, middle, end), the way the app
 * used to make them: build the heard sentence, build its Persian meaning, or type the
 * missing word of a short dictation. Lines already used by a listening question are
 * skipped. The owner reviews every field before export.
 */
export function suggestListeningQuestions(content: DraftContent, count = SUGGESTED_LISTENING): Question[] {
  const used = new Set(content.questions.map((question) => question.id));
  const taken = new Set(content.questions.flatMap((question) => question.listen?.lineIds ?? []));
  const lines = teachingLines(content).filter((line) => !taken.has(line.id) && words(line.text).length >= 2 && words(line.text).length <= 12);
  const pool = wordPool(content);
  const faPool = persianPool(content);
  const highlighted = new Set((content.highlights?.vocabulary ?? []).map((entry) => (entry as { lexemeId?: string }).lexemeId).filter(Boolean) as string[]);
  return evenlySpread(lines, count).map((line, ordinal) => {
    const sentence = words(line.text);
    const meaning = words(line.translationFa);
    const base = {
      skillFa: "شنیداری",
      skillEn: "Listening",
      lineId: line.id,
      listen: { lineIds: [line.id] },
      relatedLexemeIds: lineLexemes(content, [line]),
    };
    const kind = ordinal % 3;
    if (kind === 1 && meaning.length >= 2) {
      const chunks = sentenceParts(meaning);
      const question: OrderQuestion = {
        id: uniqueId(`listen-fa-${line.id}`, used),
        type: "order",
        ...base,
        chunksLanguage: "fa",
        promptFa: "به آهنگ گوش کن و معنی فارسی جمله رو با قطعه‌های درست بساز.",
        promptEn: "Listen to the song and build the Persian meaning with the right pieces.",
        explanationFa: `«${line.text.trim()}» یعنی «${line.translationFa.trim()}»`,
        explanationEn: `"${line.text.trim()}" means "${line.translationEn.trim()}"`,
        chunks: chunks.map((text, index) => ({ id: `part-${index + 1}`, text })),
        extraChunks: pickWrong(faPool, meaning, line.id, 2, "fa").map((text, index) => ({ id: `extra-${index + 1}`, text })),
      };
      if (!question.extraChunks?.length) delete question.extraChunks;
      return question;
    }
    if (kind === 2) {
      const candidates = line.tokens
        .map((token, index) => ({ token, index }))
        .filter(({ token }) => teachableToken(token.surface, content.targetLanguage))
        .sort(
          (a, b) =>
            Number(highlighted.has(b.token.lexemeId ?? "")) - Number(highlighted.has(a.token.lexemeId ?? "")) ||
            Number(!!b.token.lexemeId) - Number(!!a.token.lexemeId) ||
            b.token.surface.length - a.token.surface.length ||
            a.index - b.index,
        );
      const pick = candidates[0];
      const answer = pick?.token.surface.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
      if (pick && answer) {
        const context = line.tokens.map((token, index) => (index === pick.index ? token.surface.replace(answer, "____") : token.surface)).join(" ");
        const question: TypingQuestion = {
          id: uniqueId(`dictation-${line.id}`, used),
          type: "typing",
          ...base,
          promptFa: "گوش کن و واژهٔ جاافتاده رو بنویس.",
          promptEn: "Listen and write the missing word.",
          explanationFa: `${line.text.trim()} — ${line.translationFa.trim()}`,
          explanationEn: `${line.text.trim()} — ${line.translationEn.trim()}`,
          context,
          translationFa: line.translationFa.trim(),
          accepted: [answer],
        };
        return question;
      }
    }
    const question: OrderQuestion = {
      id: uniqueId(`listen-${line.id}`, used),
      type: "order",
      ...base,
      promptFa: "به آهنگ گوش کن و جمله رو با قطعه‌های درست بساز.",
      promptEn: "Listen to the song and build the sentence with the right pieces.",
      explanationFa: line.translationFa.trim(),
      explanationEn: line.translationEn.trim(),
      translationFa: line.translationFa.trim(),
      chunks: sentenceParts(sentence).map((text, index) => ({ id: `part-${index + 1}`, text })),
      extraChunks: pickWrong(pool, sentence, line.id, 2, content.locale).map((text, index) => ({ id: `extra-${index + 1}`, text })),
    };
    if (!question.extraChunks?.length) delete question.extraChunks;
    return question;
  });
}

/**
 * The gaps of one level, the way the app used to choose them (`autoGaps`): per line
 * `max(1, round(words × ratio))` words — highlighted words first, then vocabulary
 * words, then the longest — plus wrong choices for easy and medium (words of the
 * song of a similar length, never a word of the line).
 */
export function suggestGapLevel(content: DraftContent, level: GapLevel): GapFillLine[] {
  const highlighted = new Set((content.highlights?.vocabulary ?? []).map((entry) => (entry as { lexemeId?: string }).lexemeId).filter(Boolean) as string[]);
  const pool = wordPool(content);
  return teachingLines(content).flatMap((line) => {
    const wordTokens = line.tokens.map((token, index) => ({ token, index })).filter(({ token }) => teachableToken(token.surface, content.targetLanguage));
    if (wordTokens.length === 0) return [];
    const count = Math.min(wordTokens.length, Math.max(1, Math.round(wordTokens.length * GAP_RATIO[level])));
    const score = (entry: (typeof wordTokens)[number]): number =>
      (highlighted.has(entry.token.lexemeId ?? "") ? 100 : 0) +
      (entry.token.lexemeId ? 50 : 0) +
      Math.min(12, [...entry.token.surface].filter((char) => /[\p{L}\p{N}]/u.test(char)).length);
    const chosen = [...wordTokens]
      .sort((a, b) => score(b) - score(a) || a.index - b.index)
      .slice(0, count)
      .map((entry) => entry.index)
      .sort((a, b) => a - b);
    const row: GapFillLine = { lineId: line.id, tokens: chosen };
    if (level !== "hard") {
      const lineWords = line.tokens.map((token) => token.surface);
      const near = line.tokens[chosen[0]].surface;
      const distractors = pickWrong(pool, lineWords, `${line.id}|${level}`, GAP_MIN_DISTRACTORS, content.locale, near);
      if (distractors.length) row.distractors = distractors;
    }
    return [row];
  });
}

export function suggestGapFill(content: DraftContent): GapFill {
  const levels: GapFill["levels"] = {};
  for (const level of GAP_LEVELS) {
    const rows = suggestGapLevel(content, level);
    if (rows.length) levels[level] = rows;
  }
  return { version: 1, levels };
}

/** Singing sounds that are never words to say (the app's list, LyricEcho.kt). */
const VOCABLES = new Set([
  "oh", "ohh", "ooh", "oooh", "oo", "ooo", "ah", "aah", "ahh", "aw", "aww", "uh", "uhh", "um", "umm", "ehh", "mm", "mmm", "hm", "hmm",
  "mhm", "mmhmm", "uhuh", "huh", "doo", "dum", "bam", "shalala", "yeah", "yeh", "yea", "hey", "heyy", "ayy", "ayo", "whoa", "woah",
  "woo", "whoo", "hah", "hoo", "yay", "oop",
]);
const SOMETIMES_VOCABLES = new Set(["o", "la", "na", "da", "di", "dee", "de", "ba", "ra", "sha", "ha", "ho", "ay", "ey", "eh", "er", "yo", "wo", "ow", "yah", "haha", "lala", "nana", "dada"]);
const REPEATED_SYLLABLE = /^(na|la|da|di|du|do|ba|ha|he|ho|oh|ah|uh|oo|mm|yeah|hey|whoa|woah|sha)\1{2,}$/;

/** The real words of a line to repeat (singing sounds left out), lower case. */
export function echoWords(text: string, targetLanguage: string): string[] {
  const english = targetLanguage === "en";
  const list = words(text).map((word) => practiceKey(word));
  return list.filter((word, index) => {
    if (!word || !isWordSurface(word)) return false;
    const squeezed = word.replace(/(.)\1+/g, "$1");
    if (VOCABLES.has(word) || VOCABLES.has(squeezed) || REPEATED_SYLLABLE.test(word)) return false;
    if (SOMETIMES_VOCABLES.has(word) || SOMETIMES_VOCABLES.has(squeezed)) {
      const repeated = list[index - 1] === word || list[index + 1] === word;
      if (english || repeated) return false;
    }
    return true;
  });
}

/** Lines worth saying (≥ ECHO_MIN_WORDS different real words), a repeated line once. */
export function suggestEcho(content: DraftContent): EchoLines {
  const seen = new Set<string>();
  const lineIds = teachingLines(content)
    .filter((line) => {
      const list = echoWords(line.text, content.targetLanguage);
      if (new Set(list).size < ECHO_MIN_WORDS) return false;
      const key = list.join(" ");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((line) => line.id);
  return { version: 1, lineIds };
}
