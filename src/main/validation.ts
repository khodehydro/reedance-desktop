import fs from "node:fs";
import path from "node:path";
import Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { SUPPORTED_LANGUAGES, type DraftContent, type Issue, type Lesson, type Question } from "../shared/types";
import { HIGHLIGHT_KINDS, HIGHLIGHT_REF, boldGaps, highlightRef, itemIds, type HighlightEntry } from "../shared/highlights";
import { songLexemes, storyWordGaps, storyWordProblems } from "../shared/storyWords";
import {
  CHECK_TYPES,
  ELEMENT_TYPES,
  isCheckStep,
  ruleContext,
  stepPath,
  validateClassSemantics,
  validateClassTimings,
  type SongClass,
} from "../shared/songClass";
import { VOICE_CHECK_TYPES, validateVoicesSemantics, type SongVoices } from "../shared/songVoices";
import { practiceIssues, publishedPracticeIssues } from "../shared/practice";

/**
 * JSON Schema + semantic validation for the v1 contract.
 *
 * Both local schemas are registered without network access:
 * `urn:reedance:lesson:v1` also supplies `$defs` for the draft schema.
 * JSON Schema only covers structure; the cross-field, timing and reference
 * rules from PACKAGE_V1.md are enforced here as well.
 */
let ajv: Ajv2020 | null = null;
let draftValidator: ValidateFunction | null = null;
let lessonValidator: ValidateFunction | null = null;

export function contractsDir(): string {
  const override = process.env.REEDANCE_CONTRACTS_DIR;
  if (override) return override;
  return path.join(__dirname, "..", "..", "contracts");
}

export function loadSchema(name: string): Record<string, unknown> {
  const file = path.join(contractsDir(), name);
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
}

/** `^(?:en|es|ko)` style prefix used by the locale and lexemeId patterns. */
const LANGUAGE_PREFIX_PATTERN = `(?:${SUPPORTED_LANGUAGES.join("|")})`;
/** Any `^(?:en|es|ko…)` language alternation in a vendored pattern (en/es/ko first). */
const LANGUAGE_ALTERNATION = /\^\(\?:en\|es\|ko(?:\|[a-z]{2,3})*\)/g;

/**
 * Widen the vendored v1 schemas to the languages the studio supports.
 *
 * The `contracts/` copies stay byte-identical to the upstream repository so
 * they can be diffed and audited; any language the studio supports beyond a
 * copy's list is applied in memory instead, next to the validation code that owns it. Without this every
 * field of a `tr` draft fails with "must be equal to one of the allowed values".
 */
export function extendContractLanguages(schema: Record<string, unknown>): Record<string, unknown> {
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (key === "enum" && Array.isArray(value) && ["en", "es", "ko"].every((lang) => value.includes(lang))) {
        // Older upstream copies (en/es/ko, or en/es/ko/tr) gain the studio's full list.
        record[key] = [...new Set([...value, ...SUPPORTED_LANGUAGES])];
        continue;
      }
      if (typeof value === "string") {
        const widened = value.replace(LANGUAGE_ALTERNATION, `^${LANGUAGE_PREFIX_PATTERN}`);
        if (widened !== value) {
          record[key] = widened;
          continue;
        }
      }
      visit(value);
    }
  };
  visit(schema);
  return schema;
}

export function newAjv(): Ajv2020 {
  const instance = new Ajv2020({
    allErrors: true,
    strict: false,
    allowUnionTypes: true,
    validateFormats: true,
  });
  addFormats(instance);
  return instance;
}

/**
 * Draft leniency on top of lesson v1. Since Android 0.1.1 the contract itself
 * defines `grammar[].lineIds` (1–50 distinct lyric ids) and the studio
 * publishes it. While editing, a card may briefly have no line left (for
 * example after its only line was deleted), so the draft also accepts `[]`;
 * the same goes for `vocabulary[].synonyms/antonyms`. `assembleLesson` drops
 * empty lists so lesson.json always satisfies v1.
 */
export function extendDraftOnlyFields(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  const defs = lessonSchema.$defs as Record<string, { properties?: Record<string, unknown> }>;
  const grammar = defs?.grammarItem;
  if (grammar?.properties) {
    const published = (grammar.properties.lineIds ?? {}) as Record<string, unknown>;
    grammar.properties.lineIds = {
      type: "array",
      maxItems: typeof published.maxItems === "number" ? published.maxItems : 50,
      uniqueItems: true,
      items: { $ref: "#/$defs/id" },
    };
  }
  // Same for a word whose last synonym/antonym was just removed in the editor.
  const word = defs?.word;
  for (const kind of ["synonyms", "antonyms"]) {
    const list = word?.properties?.[kind] as Record<string, unknown> | undefined;
    if (list) word!.properties![kind] = { ...list, minItems: 0 };
  }
  return lessonSchema;
}

/**
 * `highlights` (1.0.26) lives in contracts/lesson-highlights.fragment.json
 * until the vendored lesson v1 copy (Android) carries it: the fragment's
 * properties and $defs are merged in memory. A copy that already defines
 * `highlights` wins, so re-vendoring the upstream schema needs no change here.
 * The studio only writes the field into lesson.json when the operator enabled
 * publishing it (Settings), because older Android builds reject unknown keys.
 */
export function extendHighlights(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  return mergeFragment(lessonSchema, "highlights", "lesson-highlights.fragment.json");
}

/**
 * `release` (1.0.28): the pack version inside lesson.json, so a song pack needs
 * no latest.json. Same merge rules as `highlights`.
 */
export function extendRelease(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  return mergeFragment(lessonSchema, "release", "lesson-release.fragment.json");
}

/**
 * `access` (1.0.59): free or premium, chosen at the final export
 * (src/shared/access.ts). Same merge rules as `release`.
 */
export function extendAccess(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  return mergeFragment(lessonSchema, "access", "lesson-access.fragment.json");
}

/**
 * Song words in the story (1.0.30): optional `lexemeId` on a published story
 * word (`$defs/storyGloss`). A vendored copy that already has it wins.
 */
export function extendStoryWords(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  return mergeDefProperties(lessonSchema, "lesson-story-words.fragment.json");
}

/** Add the missing properties of `fragment.defs.<name>` to `$defs.<name>.properties`. */
function mergeDefProperties(lessonSchema: Record<string, unknown>, fileName: string): Record<string, unknown> {
  const file = path.join(contractsDir(), fileName);
  const defs = lessonSchema.$defs as Record<string, { properties?: Record<string, unknown> }> | undefined;
  if (!defs || !fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as { defs: Record<string, { properties: Record<string, unknown> }> };
  for (const [name, patch] of Object.entries(fragment.defs)) {
    const target = defs[name];
    if (!target) continue;
    const properties = (target.properties ??= {});
    for (const [key, value] of Object.entries(patch.properties)) {
      if (!(key in properties)) properties[key] = value;
    }
  }
  return lessonSchema;
}

function mergeFragment(lessonSchema: Record<string, unknown>, key: string, fileName: string): Record<string, unknown> {
  const properties = lessonSchema.properties as Record<string, unknown> | undefined;
  if (!properties || properties[key]) return lessonSchema;
  const file = path.join(contractsDir(), fileName);
  if (!fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as {
    required?: string[];
    properties: Record<string, unknown>;
    $defs: Record<string, unknown>;
  };
  Object.assign(properties, fragment.properties);
  // A fragment may add root keys that every published lesson must carry (access, 1.0.62).
  if (fragment.required?.length) {
    const required = Array.isArray(lessonSchema.required) ? (lessonSchema.required as string[]) : [];
    lessonSchema.required = [...required, ...fragment.required.filter((name) => !required.includes(name))];
  }
  const defs = (lessonSchema.$defs ??= {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(fragment.$defs)) {
    if (!(key in defs)) defs[key] = value;
  }
  return lessonSchema;
}

/**
 * 1.0.41: a song draft line may carry a suggested timing (`lyrics[].sync`,
 * contracts/draft-lyric-sync.fragment.json). Draft validator only: the
 * published line keeps the v1 shape. A vendored copy that already defines
 * `untimedLine.properties.sync` wins.
 */
export function extendDraftLyricSync(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  const defs = lessonSchema.$defs as Record<string, { properties?: Record<string, unknown> }> | undefined;
  const line = defs?.untimedLine;
  if (!line?.properties || line.properties.sync) return lessonSchema;
  const file = path.join(contractsDir(), "draft-lyric-sync.fragment.json");
  if (!fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as { properties: Record<string, unknown>; $defs: Record<string, unknown> };
  Object.assign(line.properties, fragment.properties);
  for (const [key, value] of Object.entries(fragment.$defs)) {
    if (!(key in defs!)) (defs as Record<string, unknown>)[key] = value;
  }
  return lessonSchema;
}

/**
 * Song class (1.0.46, contracts/lesson-class.fragment.json): `class` at the
 * lesson root, `media.classTeacher` / `media.classModel`, and every class
 * `$defs`. A vendored copy that already defines `class` wins.
 */
export function extendClass(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  const properties = lessonSchema.properties as Record<string, unknown> | undefined;
  if (!properties || properties.class) return lessonSchema;
  const file = path.join(contractsDir(), "lesson-class.fragment.json");
  if (!fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as {
    properties: Record<string, unknown>;
    patchDefs: Record<string, { properties: Record<string, unknown> }>;
    $defs: Record<string, unknown>;
  };
  Object.assign(properties, fragment.properties);
  const defs = (lessonSchema.$defs ??= {}) as Record<string, { properties?: Record<string, unknown> }>;
  for (const [key, value] of Object.entries(fragment.$defs)) {
    if (!(key in defs)) defs[key] = value as { properties?: Record<string, unknown> };
  }
  for (const [name, patch] of Object.entries(fragment.patchDefs ?? {})) {
    const target = defs[name];
    if (!target) continue;
    const props = (target.properties ??= {});
    for (const [key, value] of Object.entries(patch.properties)) if (!(key in props)) props[key] = value;
  }
  return lessonSchema;
}

/**
 * Teacher voices (1.0.48, contracts/lesson-voices.fragment.json): `voices` at
 * the lesson root and its `$defs`. A vendored copy that already defines
 * `voices` wins.
 */
export function extendVoices(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  const properties = lessonSchema.properties as Record<string, unknown> | undefined;
  if (!properties || properties.voices) return lessonSchema;
  const file = path.join(contractsDir(), "lesson-voices.fragment.json");
  if (!fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as { properties: Record<string, unknown>; $defs: Record<string, unknown> };
  Object.assign(properties, fragment.properties);
  const defs = (lessonSchema.$defs ??= {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(fragment.$defs)) {
    if (!(key in defs)) defs[key] = value;
  }
  return lessonSchema;
}

/**
 * Practice v2 (1.0.61, contracts/lesson-practice.fragment.json): `gapFill` and
 * `echo` at the root, the `speak` question, `listen` on every question and
 * `extraChunks` / `chunksLanguage` on an order question. Keys a vendored copy
 * already defines win (Android 0.1.11 already has `speak` and `gapFill`).
 */
export function extendPractice(lessonSchema: Record<string, unknown>): Record<string, unknown> {
  const properties = lessonSchema.properties as Record<string, unknown> | undefined;
  const defs = lessonSchema.$defs as Record<string, Record<string, unknown>> | undefined;
  const file = path.join(contractsDir(), "lesson-practice.fragment.json");
  if (!properties || !defs || !fs.existsSync(file)) return lessonSchema;
  const fragment = JSON.parse(fs.readFileSync(file, "utf8")) as {
    properties: Record<string, unknown>;
    $defs: Record<string, Record<string, unknown>>;
    questionTypes: string[];
    questionBranches: { $ref: string }[];
    questionBaseProperties: Record<string, unknown>;
    orderProperties: Record<string, unknown>;
  };
  for (const [key, value] of Object.entries(fragment.properties)) if (!(key in properties)) properties[key] = value;
  for (const [key, value] of Object.entries(fragment.$defs)) if (!(key in defs)) defs[key] = value;
  const base = defs.questionBase as { properties?: Record<string, { enum?: string[] }> } | undefined;
  const typeEnum = base?.properties?.type?.enum;
  if (typeEnum) for (const type of fragment.questionTypes) if (!typeEnum.includes(type)) typeEnum.push(type);
  if (base?.properties) for (const [key, value] of Object.entries(fragment.questionBaseProperties)) if (!(key in base.properties)) base.properties[key] = value as { enum?: string[] };
  const branches = (defs.question as { oneOf?: Record<string, unknown>[] } | undefined)?.oneOf;
  if (branches) {
    for (const branch of fragment.questionBranches) if (!branches.some((item) => item.$ref === branch.$ref)) branches.push(branch);
    for (const branch of branches) {
      const parts = (branch.allOf as { properties?: Record<string, { const?: string }> }[] | undefined) ?? [];
      const own = parts.find((part) => part.properties?.type?.const === "order");
      if (own?.properties) for (const [key, value] of Object.entries(fragment.orderProperties)) if (!(key in own.properties)) own.properties[key] = value as { const?: string };
    }
  }
  return lessonSchema;
}

/** The draft accepts `gapFill` and `echo` as in the lesson (practice v2). */
function extendDraftPractice(draftSchema: Record<string, unknown>, draftLesson: Record<string, unknown>): Record<string, unknown> {
  const properties = draftSchema.properties as Record<string, unknown> | undefined;
  const lessonDefs = draftLesson.$defs as Record<string, unknown> | undefined;
  if (!properties || !lessonDefs) return draftSchema;
  for (const key of ["gapFill", "echo"]) {
    if (!properties[key] && lessonDefs[key]) properties[key] = { $ref: `urn:reedance:lesson:v1#/$defs/${key}` };
  }
  return draftSchema;
}

/** The draft accepts `voices` as `$defs/voicesDraft` (scripts, no audio). */
function extendDraftVoices(draftSchema: Record<string, unknown>, draftLesson: Record<string, unknown>): Record<string, unknown> {
  const properties = draftSchema.properties as Record<string, unknown> | undefined;
  const lessonDefs = draftLesson.$defs as Record<string, unknown> | undefined;
  if (properties && !properties.voices && lessonDefs?.voicesDraft) {
    properties.voices = { $ref: "urn:reedance:lesson:v1#/$defs/voicesDraft" };
  }
  return draftSchema;
}

/** The draft accepts `class` as `$defs/classDraft` (no timings). */
function extendDraftClass(draftSchema: Record<string, unknown>, draftLesson: Record<string, unknown>): Record<string, unknown> {
  const properties = draftSchema.properties as Record<string, unknown> | undefined;
  const lessonDefs = draftLesson.$defs as Record<string, unknown> | undefined;
  if (properties && !properties.class && lessonDefs?.classDraft) {
    properties.class = { $ref: "urn:reedance:lesson:v1#/$defs/classDraft" };
  }
  return draftSchema;
}

/** The draft accepts the same `highlights` object as the lesson. */
function extendDraftHighlights(draftSchema: Record<string, unknown>, draftLesson: Record<string, unknown>): Record<string, unknown> {
  const properties = draftSchema.properties as Record<string, unknown> | undefined;
  const lessonDefs = draftLesson.$defs as Record<string, unknown> | undefined;
  if (properties && !properties.highlights && lessonDefs?.highlights) {
    properties.highlights = { $ref: "urn:reedance:lesson:v1#/$defs/highlights" };
  }
  return draftSchema;
}

function ensureAjv(): void {
  if (ajv) return;
  // Published lesson: the pinned v1 contract plus the optional `highlights`.
  const lessonInstance = newAjv();
  const lessonSchema = extendPractice(extendAccess(extendVoices(extendClass(extendStoryWords(extendRelease(extendHighlights(extendContractLanguages(loadSchema("lesson.schema.json")))))))));
  lessonInstance.addSchema(lessonSchema, "urn:reedance:lesson:v1");
  lessonValidator = lessonInstance.getSchema("urn:reedance:lesson:v1") ?? lessonInstance.compile(lessonSchema);
  // Draft: same definitions, but an emptied grammar link list is tolerated.
  const draftInstance = newAjv();
  const draftLesson = extendPractice(
    extendVoices(extendClass(extendHighlights(extendDraftLyricSync(extendDraftOnlyFields(extendContractLanguages(loadSchema("lesson.schema.json"))))))),
  );
  const draftSchema = extendDraftPractice(
    extendDraftVoices(extendDraftClass(extendDraftHighlights(extendContractLanguages(loadSchema("draft.schema.json")), draftLesson), draftLesson), draftLesson),
    draftLesson,
  );
  draftInstance.addSchema(draftLesson, "urn:reedance:lesson:v1");
  draftInstance.addSchema(draftSchema, "urn:reedance:draft:v1");
  draftValidator = draftInstance.getSchema("urn:reedance:draft:v1") ?? draftInstance.compile(draftSchema);
  ajv = lessonInstance;
}

function ajvIssues(errors: ErrorObject[] | null | undefined, root: string): Issue[] {
  if (!errors) return [];
  return errors.map((error) => {
    const location = error.instancePath ? `${root}${error.instancePath}` : root;
    const extra = error.params && Object.keys(error.params).length ? ` (${JSON.stringify(error.params)})` : "";
    return {
      path: location,
      message: `${error.message ?? "is invalid"}${extra}`,
      severity: "error" as const,
    };
  });
}

/** Structural validation of an imported `.rddraft.json`. */
export function validateDraftStructure(value: unknown): Issue[] {
  ensureAjv();
  const ok = draftValidator!(value);
  if (ok) return [];
  return ajvIssues(draftValidator!.errors, "$");
}

/**
 * The draft without its class and its voices: both may be incomplete for a
 * moment while they are edited, and neither ever blocks the song (an
 * incomplete one is simply not published, see `validateClassStructure` and
 * `validateVoicesStructure`).
 */
export function validateDraftStructureWithoutClass(value: DraftContent): Issue[] {
  const { class: _class, voices: _voices, ...rest } = value;
  void _class;
  void _voices;
  return validateDraftStructure(rest);
}

/* Class structure, dispatched by kind/type so the oneOf branches give readable messages. */
type Validator = ValidateFunction;
let classValidators: {
  draft: Validator;
  published: Validator;
  teach: Validator;
  check: Validator;
  elements: Record<string, Validator>;
  checks: Record<string, Validator>;
} | null = null;

function ensureClassValidators(): NonNullable<typeof classValidators> {
  if (classValidators) return classValidators;
  const lesson = extendClass(extendContractLanguages(loadSchema("lesson.schema.json")));
  const defs = structuredClone(lesson.$defs) as Record<string, Record<string, unknown>>;
  // Shell: steps / elements / checks are checked one by one against their own definition.
  defs.classStep = { type: "object", required: ["id", "kind"] };
  defs.classElement = { type: "object", required: ["id", "type"] };
  defs.classCheck = { type: "object", required: ["type"] };
  const instance = newAjv();
  instance.addSchema({ $id: "urn:reedance:class:v1", $defs: defs });
  const ref = (name: string): Validator => instance.compile({ $ref: `urn:reedance:class:v1#/$defs/${name}` });
  const capital = (text: string): string => text[0].toUpperCase() + text.slice(1);
  classValidators = {
    draft: ref("classDraft"),
    published: ref("class"),
    teach: ref("classTeachStep"),
    check: ref("classCheckStep"),
    elements: Object.fromEntries(ELEMENT_TYPES.map((type) => [type, ref(`class${capital(type)}Element`)])),
    checks: Object.fromEntries(CHECK_TYPES.map((type) => [type, ref(`class${type === "truefalse" ? "TrueFalse" : capital(type)}Check`)])),
  };
  return classValidators;
}

/** Schema of a class (draft shape, or published with timings), with readable paths. */
export function validateClassStructure(value: unknown, published = false): Issue[] {
  const validators = ensureClassValidators();
  const out: Issue[] = [];
  const shell = published ? validators.published : validators.draft;
  if (!shell(value)) out.push(...ajvIssues(shell.errors, "class"));
  const cls = value as SongClass;
  if (!cls || typeof cls !== "object" || !Array.isArray(cls.chapters)) return out;
  for (const chapter of cls.chapters) {
    for (const step of Array.isArray(chapter?.steps) ? chapter.steps : []) {
      if (!step || typeof step !== "object") continue;
      const where = stepPath(String(step.id ?? "?"));
      const validator = isCheckStep(step) ? validators.check : validators.teach;
      if (!validator(step)) out.push(...ajvIssues(validator.errors, where));
      if (isCheckStep(step)) {
        const check = validators.checks[String(step.check?.type)];
        if (!check) out.push({ path: `${where}/check/type`, message: `unknown check type ${String(step.check?.type)}`, severity: "error" });
        else if (!check(step.check)) out.push(...ajvIssues(check.errors, `${where}/check`));
        continue;
      }
      for (const element of Array.isArray(step.board) ? step.board : []) {
        const validate = validators.elements[String(element?.type)];
        if (!validate) out.push({ path: `${where}/board`, message: `unknown board element type ${String(element?.type)}`, severity: "error" });
        else if (!validate(element)) out.push(...ajvIssues(validate.errors, `${where}/board/${String((element as { id?: unknown }).id)}`));
      }
    }
  }
  return out;
}

/* Voices structure, dispatched by check type so the oneOf gives readable messages. */
let voicesValidators: { draft: Validator; published: Validator; draftBox: Validator; box: Validator; checks: Record<string, Validator> } | null = null;

function ensureVoicesValidators(): NonNullable<typeof voicesValidators> {
  if (voicesValidators) return voicesValidators;
  const lesson = extendVoices(extendContractLanguages(loadSchema("lesson.schema.json")));
  const defs = structuredClone(lesson.$defs) as Record<string, Record<string, unknown>>;
  if (!defs.voices) throw new Error("contracts/lesson-voices.fragment.json is missing");
  // Shell: every check is checked on its own against the definition of its type.
  defs.voiceCheck = { type: "object", required: ["type"] };
  const instance = newAjv();
  instance.addSchema({ $id: "urn:reedance:voices:v1", $defs: defs });
  const ref = (name: string): Validator => instance.compile({ $ref: `urn:reedance:voices:v1#/$defs/${name}` });
  const capital = (text: string): string => (text === "truefalse" ? "TrueFalse" : text[0].toUpperCase() + text.slice(1));
  voicesValidators = {
    draft: ref("voicesDraft"),
    published: ref("voices"),
    draftBox: ref("voiceBoxDraft"),
    box: ref("voiceBox"),
    checks: Object.fromEntries(VOICE_CHECK_TYPES.map((type) => [type, ref(`voice${capital(type)}Check`)])),
  };
  return voicesValidators;
}

/** Schema of the voices (draft shape, or published with audio), with readable paths. */
export function validateVoicesStructure(value: unknown, published = false): Issue[] {
  const validators = ensureVoicesValidators();
  const out: Issue[] = [];
  const shell = published ? validators.published : validators.draft;
  if (!shell(value)) out.push(...ajvIssues(shell.errors, "voices"));
  const voices = value as SongVoices;
  if (!voices || typeof voices !== "object" || !Array.isArray(voices.boxes)) return out;
  for (const box of voices.boxes) {
    if (!box || typeof box !== "object") continue;
    const where = `voices.boxes.${String(box.id ?? "?")}`;
    for (const [index, check] of (Array.isArray(box.checks) ? box.checks : []).entries()) {
      const validate = validators.checks[String((check as { type?: unknown })?.type)];
      if (!validate)
        out.push({ path: `${where}/checks/${index}/type`, message: `unknown check type ${String((check as { type?: unknown })?.type)}`, severity: "error" });
      else if (!validate(check)) out.push(...ajvIssues(validate.errors, `${where}/checks/${index}`));
    }
  }
  return out;
}

/** Schema + V1–V12 of a draft's voices (errors only). */
export function validateDraftVoices(content: DraftContent): Issue[] {
  if (!content.voices) return [];
  const structure = validateVoicesStructure(content.voices, false);
  if (structure.length) return structure;
  return validateVoicesSemantics(content.voices, ruleContext(content));
}

/** Published voices: schema + V1–V12 with the audio rules. */
export function validatePublishedVoices(lesson: Lesson): Issue[] {
  if (!lesson.voices) return [];
  const structure = validateVoicesStructure(lesson.voices, true);
  if (structure.length) return structure;
  return validateVoicesSemantics(lesson.voices, ruleContext(lesson as unknown as DraftContent), { published: true });
}

/** Schema + S1–S16 of a draft's class (errors only). */
export function validateDraftClass(content: DraftContent): Issue[] {
  if (!content.class) return [];
  const structure = validateClassStructure(content.class, false);
  if (structure.length) return structure;
  return validateClassSemantics(content.class, ruleContext(content));
}

/** Structural validation of the published `lesson.json`. */
export function validateLessonStructure(value: unknown): Issue[] {
  ensureAjv();
  const ok = lessonValidator!(value);
  if (ok) return [];
  return ajvIssues(lessonValidator!.errors, "$");
}

/** NFC + lowercase lemma key used for unique vocabulary counting. */
export function normalizeKey(value: string): string {
  return value.normalize("NFC").toLowerCase().trim();
}

/** Answer normalization for `typing` questions (accent/Hangul preserved). */
export function normalizeAnswer(value: string): string {
  return value
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[.!?,…]+$/u, "")
    .trim();
}

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LEXEME_RE = new RegExp(`^${LANGUAGE_PREFIX_PATTERN}:[a-z0-9]+(?:-[a-z0-9]+)*$`);

function duplicateIds(prefix: string, items: { id: string }[]): Issue[] {
  const seen = new Set<string>();
  const issues: Issue[] = [];
  items.forEach((item, index) => {
    if (seen.has(item.id)) {
      issues.push({ path: `${prefix}[${index}].id`, message: `duplicate id "${item.id}"`, severity: "error" });
    }
    seen.add(item.id);
  });
  return issues;
}

function isCellObject(value: unknown): value is { fa?: unknown; en?: unknown } {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Cross-field rules shared by draft and published lesson content. */
export function validateContentSemantics(content: DraftContent, options: { published?: boolean } = {}): Issue[] {
  const issues: Issue[] = [];
  const lang = content.targetLanguage;
  const lineIds = new Set(content.lyrics.map((line) => line.id));
  const lexemeIds = new Set<string>();

  issues.push(...duplicateIds("lyrics", content.lyrics));
  issues.push(...duplicateIds("grammar", content.grammar));
  issues.push(...duplicateIds("idioms", content.idioms));
  issues.push(...duplicateIds("sentences", content.sentences));
  issues.push(...duplicateIds("questions", content.questions));

  // Lines sung in another language are shown with a badge and never taught.
  const foreignLines = new Map<string, string>();
  content.lyrics.forEach((line, index) => {
    if (line.language !== undefined) {
      if (typeof line.language !== "string" || !/^[a-z]{2,3}$/.test(line.language)) {
        issues.push({ path: `lyrics[${index}].language`, message: "language must be a 2–3 letter lowercase ISO code", severity: "error" });
      } else if (line.language === lang) {
        issues.push({
          path: `lyrics[${index}].language`,
          message: `language "${line.language}" equals the song language; omit the field`,
          severity: "warning",
        });
      } else {
        foreignLines.set(line.id, line.language);
      }
    }
  });
  const foreignLink = (path: string, lineId: string | undefined, what: string): void => {
    if (!lineId || !foreignLines.has(lineId)) return;
    issues.push({
      path,
      message: `${what} points to line "${lineId}", which is in another language (${foreignLines.get(lineId)}) and must not be taught`,
      severity: "error",
    });
  };

  content.lyrics.forEach((line, index) => {
    if (!ID_RE.test(line.id)) {
      issues.push({ path: `lyrics[${index}].id`, message: `line id "${line.id}" is not a valid slug`, severity: "error" });
    }
    if (line.tokens.length === 0) {
      issues.push({ path: `lyrics[${index}].tokens`, message: "a line needs at least one token", severity: "error" });
    }
    const joined = line.tokens
      .map((token) => token.surface)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const text = line.text.replace(/\s+/g, " ").trim();
    if (joined && text && joined.toLocaleLowerCase() !== text.toLocaleLowerCase()) {
      issues.push({
        path: `lyrics[${index}].tokens`,
        message: "token surfaces do not reconstruct the line text; check for a missing or extra token",
        severity: "warning",
      });
    }
  });

  if (content.story) {
    const draftPages = content.story.pages as {
      id?: string;
      lines: { id?: string; text: string; tokens?: { surface: string }[]; words?: { text: string }[] }[];
    }[];
    // Narration sync (1.0.15) keys story timing by line id: an id reused on
    // another page cannot be timed apart (the story-timed gate then blocks).
    const storySeen = new Map<string, number>();
    draftPages.forEach((page, pageIndex) =>
      (Array.isArray(page.lines) ? page.lines : []).forEach((line) => {
        if (typeof line.id !== "string") return;
        const first = storySeen.get(line.id);
        if (first !== undefined && first !== pageIndex) {
          issues.push({
            path: `story.pages[${pageIndex}]`,
            message: `story line id "${line.id}" is also used on page ${first + 1}; story line ids must be unique across the story for narration sync`,
            severity: "warning",
          });
        } else if (first === undefined) storySeen.set(line.id, pageIndex);
      }),
    );
    draftPages.forEach((page, pageIndex) => {
      if (page.id !== undefined && !ID_RE.test(page.id)) {
        issues.push({ path: `story.pages[${pageIndex}].id`, message: `page id "${page.id}" is not a valid slug`, severity: "error" });
      }
      const namedLines = page.lines.filter((line) => line.id !== undefined) as { id: string }[];
      issues.push(...duplicateIds(`story.pages[${pageIndex}].lines`, namedLines));
      page.lines.forEach((line, lineIndex) => {
        const path = `story.pages[${pageIndex}].lines[${lineIndex}]`;
        if (line.id !== undefined && !ID_RE.test(line.id)) {
          issues.push({ path: `${path}.id`, message: `story line id "${line.id}" is not a valid slug`, severity: "error" });
        }
        const glosses = (line.tokens ?? line.words ?? []) as { surface?: string; text?: string }[];
        const joined = glosses
          .map((gloss) => gloss.surface ?? gloss.text ?? "")
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        const text = line.text.replace(/\s+/g, " ").trim();
        if (joined && text && joined.toLocaleLowerCase() !== text.toLocaleLowerCase()) {
          issues.push({
            path: `${path}.tokens`,
            message: "token surfaces do not reconstruct the story line text; check for a missing or extra token",
            severity: "warning",
          });
        }
      });
    });
    // Song words in the story (1.0.30): links that can be bold, and song words left unlinked.
    for (const problem of storyWordProblems(content)) {
      const at = `story.pages[${problem.pageIndex}].lines[${problem.lineIndex}].tokens[${problem.tokenIndex}].lexemeId`;
      issues.push(
        problem.reason === "unknown"
          ? { path: at, message: `story token links "${problem.lexemeId}", which is not in vocabulary[]; it is dropped from the pack`, severity: "warning" }
          : {
              path: at,
              message: `story token "${problem.surface}" links "${problem.lexemeId}", which no song-language lyric token uses; it is not bold in the story`,
              severity: "warning",
            },
      );
    }
    for (const gap of storyWordGaps(content)) {
      issues.push({
        path: `story.pages[${gap.pageIndex}].lines[${gap.lineIndex}].tokens[${gap.tokenIndex}].lexemeId`,
        message: `story word "${gap.surface}" (${gap.lineId}) is the song word "${gap.lexemeId}" but has no lexemeId, so it is not bold`,
        severity: "warning",
      });
    }
  }

  content.vocabulary.forEach((word, index) => {
    if (!LEXEME_RE.test(word.lexemeId)) {
      issues.push({ path: `vocabulary[${index}].lexemeId`, message: `lexemeId "${word.lexemeId}" must look like "${lang}:slug"`, severity: "error" });
    }
    if (!word.lexemeId.startsWith(`${lang}:`)) {
      issues.push({ path: `vocabulary[${index}].lexemeId`, message: `lexemeId prefix must match targetLanguage "${lang}"`, severity: "error" });
    }
    if (lexemeIds.has(word.lexemeId)) {
      issues.push({ path: `vocabulary[${index}].lexemeId`, message: `duplicate lexemeId "${word.lexemeId}"`, severity: "error" });
    }
    lexemeIds.add(word.lexemeId);
    const expected = normalizeKey(word.lemma);
    if (word.normalizedKey !== expected) {
      issues.push({
        path: `vocabulary[${index}].normalizedKey`,
        message: `normalizedKey should be NFC/lowercase of the lemma ("${expected}")`,
        severity: "warning",
      });
    }
    if (word.tables) {
      word.tables.forEach((table, tableIndex) => validateTable(table, `vocabulary[${index}].tables[${tableIndex}]`, issues));
    }
  });

  content.lyrics.forEach((line, lineIndex) => {
    line.tokens.forEach((token, tokenIndex) => {
      if (!token.lexemeId) return;
      if (foreignLines.has(line.id)) {
        issues.push({
          path: `lyrics[${lineIndex}].tokens[${tokenIndex}].lexemeId`,
          message: `line is in another language (${foreignLines.get(line.id)}): its words are not taught, remove the lexemeId`,
          severity: "error",
        });
      }
      if (!lexemeIds.has(token.lexemeId)) {
        issues.push({
          path: `lyrics[${lineIndex}].tokens[${tokenIndex}].lexemeId`,
          message: `token references "${token.lexemeId}" which is not in vocabulary[]`,
          severity: "error",
        });
      }
    });
  });

  // Synonyms / antonyms (lesson v1 since Studio 1.0.13 / Android 0.1.2):
  // docs/interop/SYNONYMS_ANTONYMS_FA.md.
  content.vocabulary.forEach((word, index) => {
    const self = normalizeKey(word.lemma);
    const seen = new Map<string, "synonyms" | "antonyms">();
    for (const kind of ["synonyms", "antonyms"] as const) {
      (word[kind] ?? []).forEach((related, relatedIndex) => {
        const path = `vocabulary[${index}].${kind}[${relatedIndex}]`;
        const key = normalizeKey(related.text ?? "");
        if (!key) return;
        if (key === self) {
          issues.push({
            path: `${path}.text`,
            message: `"${related.text}" is the word itself; a word is not its own ${kind === "synonyms" ? "synonym" : "antonym"}`,
            severity: "error",
          });
        }
        const previous = seen.get(key);
        if (previous === kind) {
          issues.push({ path: `${path}.text`, message: `"${related.text}" is listed twice in ${kind}`, severity: "error" });
        } else if (previous) {
          issues.push({ path: `${path}.text`, message: `"${related.text}" cannot be both a synonym and an antonym of "${word.lemma}"`, severity: "error" });
        }
        seen.set(key, kind);
        if (related.lexemeId !== undefined) {
          if (!related.lexemeId.startsWith(`${lang}:`)) {
            issues.push({ path: `${path}.lexemeId`, message: `lexemeId prefix must match targetLanguage "${lang}"`, severity: "error" });
          } else if (related.lexemeId === word.lexemeId) {
            issues.push({ path: `${path}.lexemeId`, message: "a related word cannot link to the card itself", severity: "error" });
          } else if (!lexemeIds.has(related.lexemeId)) {
            issues.push({
              path: `${path}.lexemeId`,
              message: `"${related.lexemeId}" is not in vocabulary[]; link only words that have their own card, otherwise omit lexemeId`,
              severity: "error",
            });
          }
        }
      });
    }
  });

  content.grammar.forEach((item, index) => {
    if (item.conceptId && !LEXEME_RE.test(item.conceptId)) {
      issues.push({ path: `grammar[${index}].conceptId`, message: "conceptId must use the language-prefixed slug form", severity: "error" });
    }
    if (item.conceptId && !item.conceptId.startsWith(`${lang}:`)) {
      issues.push({ path: `grammar[${index}].conceptId`, message: `conceptId prefix must be "${lang}:"`, severity: "error" });
    }
    (item.tables ?? []).forEach((table, tableIndex) => validateTable(table, `grammar[${index}].tables[${tableIndex}]`, issues));
    (item.lineIds ?? []).forEach((lineId, linkIndex) => {
      if (!lineIds.has(lineId)) {
        issues.push({ path: `grammar[${index}].lineIds[${linkIndex}]`, message: `unknown line "${lineId}"`, severity: "error" });
      }
      foreignLink(`grammar[${index}].lineIds[${linkIndex}]`, lineId, "grammar card");
    });
  });

  content.vocabularyTables.forEach((table, index) => validateTable(table, `vocabularyTables[${index}]`, issues));

  const phrases: { prefix: string; list: typeof content.idioms }[] = [
    { prefix: "idioms", list: content.idioms },
    { prefix: "sentences", list: content.sentences },
  ];
  for (const { prefix, list } of phrases) {
    list.forEach((phrase, index) => {
      if (phrase.lineId && !lineIds.has(phrase.lineId)) {
        issues.push({ path: `${prefix}[${index}].lineId`, message: `unknown line "${phrase.lineId}"`, severity: "error" });
      }
      foreignLink(`${prefix}[${index}].lineId`, phrase.lineId, prefix === "idioms" ? "idiom" : "sentence");
    });
  }

  content.questions.forEach((question, index) => {
    issues.push(...validateQuestion(question, `questions[${index}]`, lineIds, lexemeIds));
    foreignLink(`questions[${index}].lineId`, question.lineId, "question");
  });
  // Practice v2 (1.0.61): listening / speaking questions, gapFill, echo. The
  // "nothing authored" notices belong to the draft, not to a published lesson.
  issues.push(...practiceIssues(content).filter((issue) => !options.published || !["questions", "gapFill", "echo"].includes(issue.path)));

  if (content.idAliases) {
    const seen = new Set<string>();
    content.idAliases.forEach((alias, index) => {
      if (alias.from === alias.to) {
        issues.push({ path: `idAliases[${index}]`, message: "alias source and target must differ", severity: "error" });
      }
      const key = `${alias.kind}:${alias.from}`;
      if (seen.has(key)) {
        issues.push({ path: `idAliases[${index}]`, message: `duplicate alias source "${alias.from}"`, severity: "error" });
      }
      seen.add(key);
      const targetExists =
        alias.kind === "lexeme"
          ? lexemeIds.has(alias.to)
          : alias.kind === "line"
            ? lineIds.has(alias.to)
            : alias.kind === "grammar"
              ? content.grammar.some((item) => item.id === alias.to)
              : alias.kind === "idiom"
                ? content.idioms.some((item) => item.id === alias.to)
                : content.sentences.some((item) => item.id === alias.to);
      if (!targetExists) {
        issues.push({ path: `idAliases[${index}].to`, message: `alias target "${alias.to}" does not exist in this version`, severity: "warning" });
      }
    });
  }

  issues.push(...validateHighlights(content, foreignLines));

  return issues;
}

/**
 * Cross references of `highlights` (the schema cannot express them): every
 * entry points at an existing item, no item twice, at least one list. Editorial
 * hints (too many, missing reason translation, a word never heard) are warnings.
 */
function validateHighlights(content: DraftContent, foreignLines: Map<string, string>): Issue[] {
  const issues: Issue[] = [];
  const highlights = content.highlights;
  if (highlights === undefined) return issues;
  if (!highlights || typeof highlights !== "object" || Array.isArray(highlights)) return issues; // schema reports the shape
  if (!HIGHLIGHT_KINDS.some((kind) => Array.isArray(highlights[kind]) && highlights[kind]!.length > 0)) {
    issues.push({ path: "highlights", message: "highlights needs at least one non-empty list (or omit the field)", severity: "error" });
    return issues;
  }
  const heard = new Set(
    content.lyrics
      .filter((line) => !foreignLines.has(line.id))
      .flatMap((line) => line.tokens.map((token) => token.lexemeId).filter((id): id is string => !!id)),
  );
  for (const kind of HIGHLIGHT_KINDS) {
    const list = highlights[kind] as HighlightEntry[] | undefined;
    if (!Array.isArray(list)) continue;
    const known = new Set(itemIds(content, kind));
    const seen = new Set<string>();
    const field = HIGHLIGHT_REF[kind];
    list.forEach((entry, index) => {
      const at = `highlights.${kind}[${index}]`;
      const ref = entry && typeof entry === "object" ? highlightRef(kind, entry) : "";
      if (!ref) return; // schema: required
      if (!known.has(ref)) {
        const where = kind === "vocabulary" ? "vocabulary card" : kind === "grammar" ? "grammar card" : kind === "idioms" ? "idiom" : "sentence";
        issues.push({ path: `${at}.${field}`, message: `no ${where} "${ref}" in this song`, severity: "error" });
      }
      if (seen.has(ref)) issues.push({ path: `${at}.${field}`, message: `"${ref}" is highlighted twice`, severity: "error" });
      seen.add(ref);
      if (!!entry.reasonFa?.trim() !== !!entry.reasonEn?.trim()) {
        issues.push({ path: at, message: "write the reason in both Persian and English (reasonFa + reasonEn)", severity: "warning" });
      }
      if (kind === "vocabulary" && known.has(ref) && !heard.has(ref)) {
        issues.push({
          path: `${at}.${field}`,
          message: `"${ref}" is not linked from any lyric token, so it is never bold in the lyrics (set lexemeId on its tokens)`,
          severity: "warning",
        });
      }
    });
    const total = known.size;
    const share = kind === "vocabulary" ? 0.4 : 0.5;
    const roomy = Math.max(kind === "vocabulary" ? 3 : 1, Math.ceil(total * share));
    if ((kind === "vocabulary" || kind === "grammar") && list.length > roomy) {
      issues.push({
        path: `highlights.${kind}`,
        message: `${list.length} of ${total} ${kind === "vocabulary" ? "words" : "grammar cards"} are highlighted; keep only the most useful (at most ${roomy})`,
        severity: "warning",
      });
    }
  }
  // Bold key words (1.0.29): every occurrence of a key word should carry its lexemeId.
  for (const gap of boldGaps(content)) {
    issues.push({
      path: `lyrics[${gap.lineIndex}].tokens[${gap.tokenIndex}].lexemeId`,
      message: `"${gap.surface}" (line ${gap.lineId}) looks like the key word "${gap.lexemeId}" but has no lexemeId, so this occurrence is not bold`,
      severity: "warning",
    });
  }
  return issues;
}

function validateTable(
  table: { columns?: unknown[]; rows?: unknown[][]; titleFa?: string; titleEn?: string } | undefined,
  prefix: string,
  issues: Issue[],
): void {
  if (!table) {
    issues.push({ path: prefix, message: "table is missing", severity: "error" });
    return;
  }
  const columns = Array.isArray(table.columns) ? table.columns : [];
  const rows = Array.isArray(table.rows) ? table.rows : [];
  if (columns.length < 1) issues.push({ path: `${prefix}.columns`, message: "a table needs at least one header cell", severity: "error" });
  if (rows.length < 1) issues.push({ path: `${prefix}.rows`, message: "a table needs at least one data row", severity: "error" });
  if (columns.length > 8) issues.push({ path: `${prefix}.columns`, message: "at most 8 columns are allowed", severity: "error" });
  rows.forEach((row, rowIndex) => {
    if (!Array.isArray(row) || row.length !== columns.length) {
      issues.push({
        path: `${prefix}.rows[${rowIndex}]`,
        message: `row has ${Array.isArray(row) ? row.length : 0} cells but the header has ${columns.length}`,
        severity: "error",
      });
      return;
    }
    row.forEach((cell, cellIndex) => {
      if (isCellObject(cell)) {
        if (typeof cell.fa !== "string" || typeof cell.en !== "string") {
          issues.push({ path: `${prefix}.rows[${rowIndex}][${cellIndex}]`, message: "bilingual cells need both fa and en", severity: "error" });
        }
      } else if (typeof cell !== "string") {
        issues.push({ path: `${prefix}.rows[${rowIndex}][${cellIndex}]`, message: "cell must be text or {fa,en}", severity: "error" });
      }
    });
  });
  if (!table.titleFa || !table.titleEn) {
    issues.push({ path: `${prefix}`, message: "table titleFa/titleEn are required", severity: "error" });
  }
}

function uniqueIds(items: { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length;
}

function isPermutation(order: string[] | undefined, ids: string[]): boolean {
  if (!order) return true;
  if (order.length !== ids.length || new Set(order).size !== order.length) return false;
  const set = new Set(ids);
  return order.every((id) => set.has(id));
}

function validateQuestion(question: Question, prefix: string, lineIds: Set<string>, lexemeIds: Set<string>): Issue[] {
  const issues: Issue[] = [];
  if (!ID_RE.test(question.id)) {
    issues.push({ path: `${prefix}.id`, message: "question id is not a valid slug", severity: "error" });
  }
  if (question.lineId && !lineIds.has(question.lineId)) {
    issues.push({ path: `${prefix}.lineId`, message: `unknown line "${question.lineId}"`, severity: "error" });
  }
  (question.relatedLexemeIds ?? []).forEach((lexemeId, index) => {
    if (!lexemeIds.has(lexemeId)) {
      issues.push({ path: `${prefix}.relatedLexemeIds[${index}]`, message: `unknown lexeme "${lexemeId}"`, severity: "error" });
    }
  });
  if (!question.explanationFa?.trim() || !question.explanationEn?.trim()) {
    issues.push({ path: prefix, message: "each question needs fa and en explanations", severity: "error" });
  }

  if (question.type === "choice") {
    if (question.options.length < 2) {
      issues.push({ path: `${prefix}.options`, message: "choice questions need at least two options", severity: "error" });
    }
    if (!uniqueIds(question.options)) {
      issues.push({ path: `${prefix}.options`, message: "option ids must be unique", severity: "error" });
    }
    if (!question.options.some((option) => option.id === question.correctId)) {
      issues.push({ path: `${prefix}.correctId`, message: `correctId "${question.correctId}" is not one of the options`, severity: "error" });
    }
  } else if (question.type === "match") {
    if (question.pairs.length < 2) {
      issues.push({ path: `${prefix}.pairs`, message: "match questions need at least two pairs", severity: "error" });
    }
    if (!uniqueIds(question.pairs)) {
      issues.push({ path: `${prefix}.pairs`, message: "pair ids must be unique", severity: "error" });
    }
    question.pairs.forEach((pair, index) => {
      if (!lexemeIds.has(pair.lexemeId)) {
        issues.push({ path: `${prefix}.pairs[${index}].lexemeId`, message: `unknown lexeme "${pair.lexemeId}"`, severity: "error" });
      }
    });
    if (
      question.meaningOrder &&
      !isPermutation(
        question.meaningOrder,
        question.pairs.map((pair) => pair.id),
      )
    ) {
      issues.push({ path: `${prefix}.meaningOrder`, message: "meaningOrder must be a permutation of the pair ids", severity: "error" });
    }
  } else if (question.type === "order") {
    if (question.chunks.length < 2) {
      issues.push({ path: `${prefix}.chunks`, message: "order questions need at least two chunks", severity: "error" });
    }
    if (!uniqueIds(question.chunks)) {
      issues.push({ path: `${prefix}.chunks`, message: "chunk ids must be unique", severity: "error" });
    }
    if (
      question.presentationOrder &&
      !isPermutation(
        question.presentationOrder,
        question.chunks.map((chunk) => chunk.id),
      )
    ) {
      issues.push({ path: `${prefix}.presentationOrder`, message: "presentationOrder must be a permutation of the chunk ids", severity: "error" });
    }
  } else if (question.type === "typing") {
    if (!question.context?.trim()) {
      issues.push({ path: `${prefix}.context`, message: "typing questions need a sentence with a gap", severity: "error" });
    }
    const normalized = question.accepted.map(normalizeAnswer);
    if (new Set(normalized).size !== normalized.length) {
      issues.push({ path: `${prefix}.accepted`, message: "accepted answers duplicate each other after normalization", severity: "error" });
    }
    if (normalized.some((answer) => answer.length === 0)) {
      issues.push({ path: `${prefix}.accepted`, message: "accepted answers cannot be empty", severity: "error" });
    }
  }
  return issues;
}

function contentErrorMessage(issue: Issue): string {
  return `${issue.path}: ${issue.message}`;
}

export function formatIssues(issues: Issue[]): string {
  return issues.map(contentErrorMessage).join("; ");
}

const FORBIDDEN_KEYS = new Set([
  "media",
  "startMs",
  "endMs",
  "audio",
  "audioPath",
  "audioBase64",
  "coverPath",
  "base64",
  "dataUrl",
  "encryptionKey",
  "signature",
]);

/** Reject media/timings/keys smuggled through the content-only draft. */
const LYRIC_LINE = /^\$\.lyrics\[\d+\]$/;

export function findForbiddenKeys(value: unknown, prefix = "$"): Issue[] {
  const issues: Issue[] = [];
  const walk = (node: unknown, location: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, index) => walk(child, `${location}[${index}]`));
      return;
    }
    if (!node || typeof node !== "object") {
      if (typeof node === "string" && /^data:(?:audio|image)\//i.test(node.trim())) {
        issues.push({ path: location, message: "embedded media data URLs are not allowed in a raw draft", severity: "error" });
      }
      return;
    }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      // 1.0.41: the one place a song draft may suggest a timing (checked by the draft schema).
      if (key === "sync" && LYRIC_LINE.test(location)) continue;
      if (FORBIDDEN_KEYS.has(key)) {
        issues.push({
          path: `${location}.${key}`,
          message: `"${key}" is not allowed in a content-only draft (Windows selects media and owns timing)`,
          severity: "error",
        });
      }
      walk(child, `${location}.${key}`);
    }
  };
  walk(value, prefix);
  return issues;
}

/** Timing + reference checks that only apply to the published lesson. */
/**
 * Published story words (1.0.30): a `lexemeId` is only allowed on a word
 * borrowed from the song, i.e. a vocabulary card heard on a song-language lyric line.
 */
function validatePublishedStoryWords(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];
  const known = new Set(lesson.vocabulary.map((word) => word.lexemeId));
  const heard = songLexemes(lesson as unknown as DraftContent);
  (lesson.story?.pages ?? []).forEach((page, pageIndex) => {
    if (typeof page === "string" || !Array.isArray(page?.lines)) return;
    page.lines.forEach((line, lineIndex) => {
      (line.words ?? []).forEach((word, wordIndex) => {
        if (word.lexemeId === undefined) return;
        const at = `story.pages[${pageIndex}].lines[${lineIndex}].words[${wordIndex}].lexemeId`;
        if (!known.has(word.lexemeId))
          issues.push({ path: at, message: `story word links "${word.lexemeId}", which is not in vocabulary[]`, severity: "error" });
        else if (!heard.has(word.lexemeId))
          issues.push({ path: at, message: `story word links "${word.lexemeId}", which is not heard in the song lyrics`, severity: "error" });
      });
    });
  });
  return issues;
}

export function validateLessonSemantics(lesson: Lesson, mediaDurationMs: number, audioSha256: string): Issue[] {
  const issues = validateContentSemantics(lesson as unknown as DraftContent, { published: true });
  issues.push(...validatePublishedStoryWords(lesson));
  issues.push(...publishedPracticeIssues(lesson));
  const seen = new Set<number>();
  lesson.lyrics.forEach((line, index) => {
    if (!Number.isInteger(line.startMs) || line.startMs < 0) {
      issues.push({ path: `lyrics[${index}].startMs`, message: "startMs must be a non-negative integer", severity: "error" });
      return;
    }
    if (line.startMs >= mediaDurationMs) {
      issues.push({
        path: `lyrics[${index}].startMs`,
        message: `startMs ${line.startMs} is outside the ${mediaDurationMs} ms audio`,
        severity: "error",
      });
    }
    if (seen.has(line.startMs)) {
      issues.push({ path: `lyrics[${index}].startMs`, message: `startMs ${line.startMs} is used by another line`, severity: "error" });
    }
    seen.add(line.startMs);
    if (index > 0 && line.startMs <= lesson.lyrics[index - 1].startMs) {
      issues.push({ path: `lyrics[${index}].startMs`, message: "lyric starts must increase strictly", severity: "error" });
    }
    if (line.endMs !== undefined) {
      if (line.endMs <= line.startMs) {
        issues.push({ path: `lyrics[${index}].endMs`, message: "endMs must be after startMs", severity: "error" });
      } else if (line.endMs > mediaDurationMs) {
        issues.push({ path: `lyrics[${index}].endMs`, message: "endMs is after the end of the audio", severity: "error" });
      } else {
        const next = lesson.lyrics[index + 1];
        if (next && line.endMs > next.startMs) {
          issues.push({ path: `lyrics[${index}].endMs`, message: "endMs overlaps the next line", severity: "warning" });
        }
      }
    }
  });
  if (lesson.media.audio.sha256 !== audioSha256) {
    issues.push({ path: "media.audio.sha256", message: "media hash does not match the local audio copy", severity: "error" });
  }
  if (Math.abs(lesson.media.audio.durationMs - mediaDurationMs) > 1000) {
    issues.push({ path: "media.audio.durationMs", message: "declared duration differs from the audio by more than 1 s", severity: "error" });
  }
  if (!lesson.artist?.trim()) issues.push({ path: "artist", message: "artist is required for export", severity: "error" });
  if (!lesson.credits?.audio?.trim()) issues.push({ path: "credits.audio", message: "audio credit is required", severity: "error" });
  if (!lesson.credits?.lyrics?.trim()) issues.push({ path: "credits.lyrics", message: "lyrics credit is required", severity: "error" });
  if (lesson.media.cover && !lesson.credits?.cover?.trim()) {
    issues.push({ path: "credits.cover", message: "a cover is included but credits.cover is empty", severity: "error" });
  }
  if (lesson.media.storyAudio) {
    const story = lesson.media.storyAudio;
    if (!Number.isInteger(story.durationMs) || story.durationMs < 1 || story.durationMs > 86400000) {
      issues.push({ path: "media.storyAudio.durationMs", message: "story audio duration must be between 1 ms and 24 h", severity: "error" });
    }
    if (!/^story\.(mp3|m4a|wav)$/.test(story.path)) {
      issues.push({ path: "media.storyAudio.path", message: "story audio path must be story.mp3, story.m4a or story.wav", severity: "error" });
    }
  }
  issues.push(...validateStoryTiming(lesson));
  issues.push(...validatePublishedClass(lesson));
  issues.push(...validatePublishedVoices(lesson));
  return issues;
}

/** L1 + L2 + S1–S16 of a published class (guide §10). */
export function validatePublishedClass(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];
  const teacher = lesson.media.classTeacher;
  const model = lesson.media.classModel;
  if (!lesson.class) {
    if (teacher || model) issues.push({ path: "media.classTeacher", message: "L1 class audio without a class", severity: "error" });
    return issues;
  }
  if (!teacher || !model) {
    issues.push({ path: "class", message: "L1 a class needs both media.classTeacher and media.classModel", severity: "error" });
    return issues;
  }
  const pairs: [typeof teacher, string][] = [
    [teacher, "class-teacher"],
    [model, "class-model"],
  ];
  for (const [audio, name] of pairs) {
    const match = new RegExp(`^${name}\\.(mp3|m4a|wav)$`).exec(audio.path);
    const mime = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav" } as const;
    if (!match) issues.push({ path: `media.${name}`, message: `L3 ${name} path must be ${name}.mp3|m4a|wav`, severity: "error" });
    else if (mime[match[1] as keyof typeof mime] !== audio.mimeType)
      issues.push({ path: `media.${name}`, message: `L3 ${audio.path} does not match ${audio.mimeType}`, severity: "error" });
  }
  issues.push(...validateClassSemantics(lesson.class, ruleContext(lesson as unknown as DraftContent)));
  issues.push(...validateClassTimings(lesson.class, { teacher: teacher.durationMs, model: model.durationMs }));
  return issues;
}

/**
 * Story narration timing (1.0.15): all-or-nothing. With `media.storyAudio`
 * every story line carries `startMs`/`endMs`; without it no line does. Starts
 * strictly increase in reading order, ends follow their start, never pass the
 * next line's start and stay inside the narration.
 */
export function validateStoryTiming(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];
  const pages = lesson.story?.pages ?? [];
  const lines: { path: string; startMs?: number; endMs?: number }[] = [];
  pages.forEach((page, pageIndex) => {
    if (typeof page === "string") {
      if (lesson.media.storyAudio) {
        issues.push({
          path: `story.pages[${pageIndex}]`,
          message: "a story with story audio must use line pages so every line can be timed",
          severity: "error",
        });
      }
      return;
    }
    (page.lines ?? []).forEach((line, lineIndex) => {
      lines.push({ path: `story.pages[${pageIndex}].lines[${lineIndex}]`, startMs: line.startMs, endMs: line.endMs });
    });
  });
  const audio = lesson.media.storyAudio;
  if (!audio) {
    const timed = lines.find((line) => line.startMs !== undefined || line.endMs !== undefined);
    if (timed) issues.push({ path: `${timed.path}.startMs`, message: "story line timing needs media.storyAudio", severity: "error" });
    return issues;
  }
  let previousStart = -1;
  lines.forEach((line, index) => {
    if (line.startMs === undefined || line.endMs === undefined) {
      issues.push({ path: line.path, message: "with media.storyAudio every story line needs startMs and endMs", severity: "error" });
      return;
    }
    if (!Number.isInteger(line.startMs) || !Number.isInteger(line.endMs)) {
      issues.push({ path: line.path, message: "story timing must be integer milliseconds", severity: "error" });
      return;
    }
    if (line.startMs <= previousStart) {
      issues.push({ path: `${line.path}.startMs`, message: "story line starts must strictly increase in reading order", severity: "error" });
    }
    previousStart = line.startMs;
    if (line.startMs >= audio.durationMs) {
      issues.push({ path: `${line.path}.startMs`, message: `startMs ${line.startMs} is outside the ${audio.durationMs} ms story audio`, severity: "error" });
    }
    if (line.endMs <= line.startMs) {
      issues.push({ path: `${line.path}.endMs`, message: "endMs must be after startMs", severity: "error" });
    }
    if (line.endMs > audio.durationMs) {
      issues.push({ path: `${line.path}.endMs`, message: `endMs ${line.endMs} is past the ${audio.durationMs} ms story audio`, severity: "error" });
    }
    const next = lines[index + 1];
    if (next?.startMs !== undefined && line.endMs > next.startMs) {
      issues.push({ path: `${line.path}.endMs`, message: "endMs overlaps the next story line", severity: "error" });
    }
  });
  return issues;
}

/** Strict JSON parser: rejects duplicate keys, NaN/Infinity and trailing data. */
export function parseStrictJson(text: string): unknown {
  let index = 0;
  const length = text.length;
  const pathStack: string[] = [];

  const fail = (message: string): never => {
    throw new Error(`${message} at offset ${index}${pathStack.length ? ` (${pathStack.join("")})` : ""}`);
  };
  const skipWhitespace = (): void => {
    while (index < length) {
      const char = text[index];
      if (char === " " || char === "\t" || char === "\n" || char === "\r") index += 1;
      else break;
    }
  };
  const parseString = (): string => {
    const start = index;
    index += 1; // opening quote
    while (index < length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === '"') {
        index += 1;
        try {
          return JSON.parse(text.slice(start, index)) as string;
        } catch {
          return fail("invalid string escape");
        }
      }
      if (char === "\n" || char === "\r") return fail("newline inside string");
      index += 1;
    }
    return fail("unterminated string");
  };
  const parseNumber = (): number => {
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index));
    if (!match) return fail("invalid number");
    index += match[0].length;
    const value = Number(match[0]);
    if (!Number.isFinite(value)) return fail("number is not finite");
    return value;
  };
  const parseValue = (): unknown => {
    skipWhitespace();
    const char = text[index];
    if (char === "{") {
      index += 1;
      const object: Record<string, unknown> = {};
      const keys = new Set<string>();
      skipWhitespace();
      if (text[index] === "}") {
        index += 1;
        return object;
      }
      for (;;) {
        skipWhitespace();
        if (text[index] !== '"') return fail("object key must be a string");
        const key = parseString();
        if (keys.has(key)) return fail(`duplicate object key "${key}"`);
        keys.add(key);
        skipWhitespace();
        if (text[index] !== ":") return fail("expected ':' after object key");
        index += 1;
        pathStack.push(`.${key}`);
        object[key] = parseValue();
        pathStack.pop();
        skipWhitespace();
        if (text[index] === ",") {
          index += 1;
          continue;
        }
        if (text[index] === "}") {
          index += 1;
          return object;
        }
        return fail("expected ',' or '}'");
      }
    }
    if (char === "[") {
      index += 1;
      const array: unknown[] = [];
      skipWhitespace();
      if (text[index] === "]") {
        index += 1;
        return array;
      }
      for (;;) {
        pathStack.push(`[${array.length}]`);
        array.push(parseValue());
        pathStack.pop();
        skipWhitespace();
        if (text[index] === ",") {
          index += 1;
          continue;
        }
        if (text[index] === "]") {
          index += 1;
          return array;
        }
        return fail("expected ',' or ']'");
      }
    }
    if (char === '"') return parseString();
    if (char === "-" || (char >= "0" && char <= "9")) return parseNumber();
    if (text.startsWith("true", index)) {
      index += 4;
      return true;
    }
    if (text.startsWith("false", index)) {
      index += 5;
      return false;
    }
    if (text.startsWith("null", index)) {
      index += 4;
      return null;
    }
    return fail("unexpected token");
  };

  if (text.charCodeAt(0) === 0xfeff) fail("UTF-8 BOM is not allowed");
  const value = parseValue();
  skipWhitespace();
  if (index !== length) fail("trailing data after JSON value");
  return value;
}
