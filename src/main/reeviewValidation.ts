import type { ErrorObject, ValidateFunction } from "ajv/dist/2020";
import { reeviewRules, type ReeviewDraft, type PublishedReeview } from "../shared/reeview";
import type { Issue } from "../shared/types";
import { extendContractLanguages, loadSchema, newAjv } from "./validation";

/**
 * ReeView schema validation (contracts/reeview.schema.json on top of the song
 * lesson's $defs). Questions are checked one by one against the definition of
 * their own type, so a wrong question gives one readable message instead of
 * the noise of every oneOf branch.
 */

interface Validators {
  draft: ValidateFunction;
  published: ValidateFunction;
  questions: Record<string, ValidateFunction>;
}

let validators: Validators | null = null;

function ensure(): Validators {
  if (validators) return validators;
  const lesson = extendContractLanguages(loadSchema("lesson.schema.json"));
  const reeview = structuredClone(loadSchema("reeview.schema.json")) as { $defs: Record<string, { properties?: Record<string, unknown> }> };
  // Shell for questions: each one is validated on its own below.
  const core = reeview.$defs.cardCore;
  core.properties!.questions = { type: "array", maxItems: 6, items: { type: "object", required: ["type"] } };
  const instance = newAjv();
  instance.addSchema(lesson, "urn:reedance:lesson:v1");
  instance.addSchema(reeview, "urn:reedance:reeview:v1");
  const branches = ((lesson.$defs as Record<string, { oneOf?: Record<string, unknown>[] }>).question.oneOf ?? []) as Record<string, unknown>[];
  const questions: Record<string, ValidateFunction> = {};
  for (const branch of branches) {
    const type = (((branch.allOf as Record<string, unknown>[])?.[1]?.properties as Record<string, { const?: string }>)?.type?.const ?? "") as string;
    if (!type) continue;
    questions[type] = instance.compile({ $id: `urn:reedance:reeview:question:${type}`, ...rebase(branch) });
  }
  validators = {
    draft: instance.compile({ $ref: "urn:reedance:reeview:v1#/$defs/reeviewDraft" }),
    published: instance.compile({ $ref: "urn:reedance:reeview:v1#/$defs/reeview" }),
    questions,
  };
  return validators;
}

/** Local `#/$defs/x` refs of a lesson fragment, pointed at the lesson schema. */
function rebase(node: unknown): Record<string, unknown> {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = key === "$ref" && typeof child === "string" && child.startsWith("#/") ? `urn:reedance:lesson:v1${child}` : visit(child);
    }
    return out;
  };
  return visit(node) as Record<string, unknown>;
}

/** Ajv errors with readable paths: `/cards/0/lines/2/text` → `cards.c-1.lines.c-1-l-3.text`. */
function issuesOf(errors: ErrorObject[] | null | undefined, value: unknown, root = ""): Issue[] {
  if (!errors) return [];
  const seen = new Set<string>();
  const out: Issue[] = [];
  for (const error of errors) {
    // `unevaluatedProperties` repeats each stray key once per allOf level; keep one.
    const extra = error.params && Object.keys(error.params).length ? ` (${JSON.stringify(error.params)})` : "";
    const path = readablePath(error.instancePath, value, root);
    const key = `${path}|${error.message}|${extra}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ path, message: `${error.message ?? "is invalid"}${extra}`, severity: "error" });
  }
  return out;
}

function readablePath(pointer: string, value: unknown, root: string): string {
  const parts = pointer.split("/").filter(Boolean);
  const out: string[] = root ? [root] : [];
  let node: unknown = value;
  for (const part of parts) {
    const next = Array.isArray(node) ? node[Number(part)] : node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined;
    const id = next && typeof next === "object" && typeof (next as { id?: unknown }).id === "string" ? (next as { id: string }).id : null;
    out.push(Array.isArray(node) && id ? id : part);
    node = next;
  }
  return out.join(".") || "$";
}

function questionIssues(value: unknown, published: boolean): Issue[] {
  const { questions } = ensure();
  const out: Issue[] = [];
  const cards = (value as { cards?: unknown })?.cards;
  if (!Array.isArray(cards)) return out;
  for (const card of cards) {
    const list = (card as { questions?: unknown })?.questions;
    if (!Array.isArray(list)) continue;
    for (const question of list) {
      const type = String((question as { type?: unknown })?.type);
      const where = `cards.${String((card as { id?: unknown }).id)}.questions.${String((question as { id?: unknown })?.id ?? "?")}`;
      const validate = questions[type];
      if (!validate) out.push({ path: where, message: `unknown question type "${type}" (choice, match, order or typing)`, severity: "error" });
      else if (!validate(question)) out.push(...issuesOf(validate.errors, question, where));
    }
  }
  void published;
  return out;
}

/** Schema problems of a draft (errors only). */
export function validateReeviewStructure(value: unknown): Issue[] {
  const { draft } = ensure();
  const out = draft(value) ? [] : issuesOf(draft.errors, value);
  return [...out, ...questionIssues(value, false)];
}

export function validatePublishedReeviewStructure(value: unknown): Issue[] {
  const { published } = ensure();
  const out = published(value) ? [] : issuesOf(published.errors, value);
  return [...out, ...questionIssues(value, true)];
}

/** Schema + rules. Rules run only on a structurally sound draft (they assume the shapes). */
export function validateReeviewDraft(value: unknown, videoDurationMs?: number): Issue[] {
  const structure = validateReeviewStructure(value);
  if (structure.length) return structure;
  return reeviewRules(value as ReeviewDraft, videoDurationMs);
}

/** reeview.json before it goes into a pack: schema, then the clip/line consistency. */
export function validatePublishedReeview(value: PublishedReeview): Issue[] {
  const out = validatePublishedReeviewStructure(value);
  if (out.length) return out;
  for (const card of value.cards) {
    if (card.clip.path !== `clip-${card.id}.mp4`) out.push({ path: `cards.${card.id}.clip.path`, message: `must be clip-${card.id}.mp4`, severity: "error" });
    for (const line of card.lines) {
      if (line.endMs > card.clip.durationMs + 50 || line.startMs >= line.endMs)
        out.push({ path: `cards.${card.id}.lines.${line.id}`, message: "line time is outside its clip", severity: "error" });
    }
  }
  return out;
}
