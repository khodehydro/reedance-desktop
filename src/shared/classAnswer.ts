import { normalizeClassAnswer } from "./songClass";

/**
 * One answer to a class check (guide §5.4) or a voice-box check (voices guide
 * §6) and its evaluation. Shared by the Studio simulators and the tests;
 * Android implements the same rules.
 */

interface CheckOption {
  id: string;
  text: string;
}
/** What every class check and voice check has in common (they differ only in their audio references). */
export type AnswerableCheck = { questionFa: string; explainFa: string } & (
  | { type: "choice" | "listen"; options: CheckOption[]; correctId: string }
  | { type: "truefalse"; statement: string; answer: boolean }
  | { type: "blank"; text: string; answers: string[]; options?: string[] }
  | { type: "match"; pairs: { id: string; left: string; right: string }[] }
  | { type: "order"; chunks: CheckOption[] }
);
export type ClassAnswer =
  | { type: "choice" | "listen"; optionId: string }
  | { type: "truefalse"; value: boolean }
  | { type: "blank"; text: string }
  /** left pair id → the pair id whose right side the learner joined to it. */
  | { type: "match"; pairs: Record<string, string> }
  | { type: "order"; order: string[] };

export interface ClassAnswerResult {
  correct: boolean;
  /** match: pairs joined wrongly (their own replays run). */
  wrongPairIds: string[];
  /** What the learner gave, readable. */
  answerText: string;
  /** The right answer, readable. */
  correctText: string;
}

export function correctAnswerText(check: AnswerableCheck): string {
  switch (check.type) {
    case "choice":
    case "listen":
      return check.options.find((option) => option.id === check.correctId)?.text ?? "";
    case "truefalse":
      return check.answer ? "درست" : "غلط";
    case "blank":
      return check.answers[0] ?? "";
    case "match":
      return check.pairs.map((pair) => `${pair.left} ← ${pair.right}`).join("  ·  ");
    case "order":
      return check.chunks.map((chunk) => chunk.text).join(" ");
  }
}

export function evaluateClassAnswer(check: AnswerableCheck, answer: ClassAnswer | null, locale = "en-GB"): ClassAnswerResult {
  const correctText = correctAnswerText(check);
  if (!answer) return { correct: false, wrongPairIds: [], answerText: "نمی‌دونم", correctText };
  switch (check.type) {
    case "choice":
    case "listen": {
      const id = answer.type === "choice" || answer.type === "listen" ? answer.optionId : "";
      return { correct: id === check.correctId, wrongPairIds: [], answerText: check.options.find((option) => option.id === id)?.text ?? "", correctText };
    }
    case "truefalse": {
      const value = answer.type === "truefalse" ? answer.value : null;
      return { correct: value === check.answer, wrongPairIds: [], answerText: value === null ? "" : value ? "درست" : "غلط", correctText };
    }
    case "blank": {
      const text = answer.type === "blank" ? answer.text : "";
      const given = normalizeClassAnswer(text, locale);
      const correct = given.length > 0 && check.answers.some((option) => normalizeClassAnswer(option, locale) === given);
      return { correct, wrongPairIds: [], answerText: text.trim(), correctText };
    }
    case "match": {
      const joined = answer.type === "match" ? answer.pairs : {};
      const wrongPairIds = check.pairs.filter((pair) => joined[pair.id] !== pair.id).map((pair) => pair.id);
      const byId = new Map(check.pairs.map((pair) => [pair.id, pair]));
      const answerText = check.pairs.map((pair) => `${pair.left} ← ${byId.get(joined[pair.id] ?? "")?.right ?? "؟"}`).join("  ·  ");
      return { correct: wrongPairIds.length === 0, wrongPairIds, answerText, correctText };
    }
    case "order": {
      const order = answer.type === "order" ? answer.order : [];
      const correct = order.length === check.chunks.length && order.every((id, index) => id === check.chunks[index].id);
      const byId = new Map(check.chunks.map((chunk) => [chunk.id, chunk.text]));
      return { correct, wrongPairIds: [], answerText: order.map((id) => byId.get(id) ?? "").join(" "), correctText };
    }
  }
}
