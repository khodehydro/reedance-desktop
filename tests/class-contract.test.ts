/**
 * Song class contract (docs/interop/SONG_CLASS_FA.md, contracts/lesson-class.fragment.json).
 *
 * - The fragment only uses keywords the Android evaluator understands.
 * - The draft fixture validates as `classDraft`, the lesson fixture as the
 *   published `class` (with media.classTeacher/classModel), both with Ajv and
 *   with a line-by-line port of Android's LessonValidation.check().
 * - Draft and published shapes do not mix (timings only in lesson.json).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import Ajv2020 from "ajv/dist/2020.js";

const root = path.resolve(__dirname, "..");
const read = (file: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as Record<string, unknown>;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Schema = Record<string, Json>;

const fragment = read("contracts/lesson-class.fragment.json") as {
  properties: Record<string, Json>;
  patchDefs: Record<string, { properties: Record<string, Json> }>;
  $defs: Record<string, Json>;
};

/** lesson.schema.json + the class fragment, merged the way the guide (§10.1) prescribes. */
function mergedLessonSchema(): Schema {
  const lesson = read("contracts/lesson.schema.json") as Schema;
  const properties = lesson.properties as Record<string, Json>;
  Object.assign(properties, fragment.properties);
  const defs = lesson.$defs as Record<string, Json>;
  for (const [key, value] of Object.entries(fragment.$defs)) defs[key] = value;
  for (const [name, patch] of Object.entries(fragment.patchDefs)) {
    const target = defs[name] as { properties: Record<string, Json> };
    Object.assign(target.properties, patch.properties);
  }
  return lesson;
}

const ANDROID_KEYWORDS = new Set([
  "$ref",
  "allOf",
  "oneOf",
  "const",
  "enum",
  "type",
  "required",
  "properties",
  "additionalProperties",
  "unevaluatedProperties",
  "minItems",
  "maxItems",
  "uniqueItems",
  "items",
  "minLength",
  "maxLength",
  "pattern",
  "minimum",
  "maximum",
  "description",
  "$comment",
]);

function schemaKeywordIssues(node: Json, at: string, out: string[]): void {
  if (!node || typeof node !== "object" || Array.isArray(node)) return;
  for (const [key, value] of Object.entries(node)) {
    if (!ANDROID_KEYWORDS.has(key)) out.push(`${at}: unsupported keyword ${key}`);
    if (key === "type" && !(typeof value === "string" && ["object", "array", "string", "boolean", "integer"].includes(value)))
      out.push(`${at}: unsupported type ${JSON.stringify(value)}`);
    if (key === "additionalProperties" && value !== false) out.push(`${at}: additionalProperties must be false`);
    if (key === "$ref" && !(typeof value === "string" && value.startsWith("#/$defs/"))) out.push(`${at}: non-local $ref`);
    if (key === "properties") {
      for (const [name, sub] of Object.entries(value as Record<string, Json>)) schemaKeywordIssues(sub, `${at}.properties.${name}`, out);
    } else if (key === "items") {
      if (!value || typeof value !== "object" || Array.isArray(value)) out.push(`${at}: items must be one schema object`);
      schemaKeywordIssues(value, `${at}.items`, out);
    } else if (key === "oneOf" || key === "allOf") {
      (value as Json[]).forEach((sub, index) => schemaKeywordIssues(sub, `${at}.${key}[${index}]`, out));
    }
  }
}

/** Port of android/.../install/LessonValidation.kt `check()` (same keywords, same semantics). */
class AndroidEvaluator {
  constructor(private readonly root: Schema) {}

  validate(value: Json, schema: Schema = this.root): void {
    this.check(value, schema, 0);
  }

  private check(v: Json, s: Schema, depth: number): Set<string> {
    if (depth >= 80) throw new Error("depth");
    const evaluated = new Set<string>();
    if (typeof s.$ref === "string") {
      const ref = s.$ref;
      if (!ref.startsWith("#/$defs/")) throw new Error("ref");
      const target = (this.root.$defs as Record<string, Schema>)[ref.slice("#/$defs/".length)];
      if (!target) throw new Error(`missing def ${ref}`);
      for (const key of this.check(v, target, depth + 1)) evaluated.add(key);
    }
    for (const sub of (s.allOf as Schema[] | undefined) ?? []) for (const key of this.check(v, sub, depth + 1)) evaluated.add(key);
    if (Array.isArray(s.oneOf)) {
      const matches: Set<string>[] = [];
      for (const candidate of s.oneOf as Schema[]) {
        try {
          matches.push(this.check(v, candidate, depth + 1));
        } catch {
          /* not this branch */
        }
      }
      if (matches.length !== 1) throw new Error(`oneOf matched ${matches.length}`);
      for (const key of matches[0]) evaluated.add(key);
    }
    if ("const" in s && JSON.stringify(v) !== JSON.stringify(s.const)) throw new Error("const");
    if (Array.isArray(s.enum) && !s.enum.some((item) => JSON.stringify(item) === JSON.stringify(v))) throw new Error(`enum ${JSON.stringify(v)}`);
    const isObject = v !== null && typeof v === "object" && !Array.isArray(v);
    switch (s.type ?? "") {
      case "object":
        if (!isObject) throw new Error("type object");
        break;
      case "array":
        if (!Array.isArray(v)) throw new Error("type array");
        break;
      case "string":
        if (typeof v !== "string") throw new Error("type string");
        break;
      case "boolean":
        if (typeof v !== "boolean") throw new Error("type boolean");
        break;
      case "integer":
        if (typeof v !== "number" || !Number.isInteger(v)) throw new Error("type integer");
        break;
      case "":
        break;
      default:
        throw new Error("Unsupported schema type");
    }
    if (isObject) {
      const obj = v as Record<string, Json>;
      for (const key of (s.required as string[] | undefined) ?? []) if (!(key in obj)) throw new Error(`required ${key}`);
      const props = (s.properties as Record<string, Schema> | undefined) ?? {};
      for (const [key, schema] of Object.entries(props)) {
        if (key in obj) {
          this.check(obj[key], schema, depth + 1);
          evaluated.add(key);
        }
      }
      if (s.additionalProperties === false) for (const key of Object.keys(obj)) if (!(key in props)) throw new Error(`unknown key ${key}`);
      if (s.unevaluatedProperties === false) for (const key of Object.keys(obj)) if (!evaluated.has(key)) throw new Error(`unevaluated ${key}`);
    }
    if (Array.isArray(v)) {
      const min = typeof s.minItems === "number" ? s.minItems : 0;
      const max = typeof s.maxItems === "number" ? s.maxItems : Number.MAX_SAFE_INTEGER;
      if (v.length < min || v.length > max) throw new Error(`items count ${v.length}`);
      if (s.uniqueItems === true && new Set(v.map((item) => JSON.stringify(item))).size !== v.length) throw new Error("uniqueItems");
      if (s.items && typeof s.items === "object") for (const item of v) this.check(item, s.items as Schema, depth + 1);
    }
    if (typeof v === "string") {
      const length = [...v].length;
      const min = typeof s.minLength === "number" ? s.minLength : 0;
      const max = typeof s.maxLength === "number" ? s.maxLength : Number.MAX_SAFE_INTEGER;
      if (length < min || length > max) throw new Error(`length ${length}`);
      if (typeof s.pattern === "string" && !new RegExp(s.pattern, "u").test(v)) throw new Error(`pattern ${s.pattern} on ${v}`);
    }
    if (typeof v === "number") {
      if (typeof s.minimum === "number" && v < s.minimum) throw new Error("minimum");
      if (typeof s.maximum === "number" && v > s.maximum) throw new Error("maximum");
    }
    return evaluated;
  }
}

function ajvFor(schema: Schema, def?: string): ReturnType<Ajv2020["compile"]> {
  const ajv = new Ajv2020({ allErrors: true, strict: false, allowUnionTypes: true });
  const target = def ? { $defs: schema.$defs, $ref: `#/$defs/${def}` } : schema;
  return ajv.compile(target as object);
}

test("class contract: the fragment only uses keywords the Android evaluator supports", () => {
  const issues: string[] = [];
  for (const [name, def] of Object.entries(fragment.$defs)) schemaKeywordIssues(def, `$defs.${name}`, issues);
  for (const [name, def] of Object.entries(fragment.properties)) schemaKeywordIssues(def, `properties.${name}`, issues);
  for (const [name, patch] of Object.entries(fragment.patchDefs))
    for (const [key, def] of Object.entries(patch.properties)) schemaKeywordIssues(def, `patchDefs.${name}.${key}`, issues);
  assert.deepEqual(issues, []);
  // Every local $ref resolves inside lesson v1 + fragment.
  const defs = mergedLessonSchema().$defs as Record<string, Json>;
  const refs = JSON.stringify(fragment).match(/"#\/\$defs\/[A-Za-z]+"/g) ?? [];
  for (const ref of new Set(refs)) assert.ok(ref.slice(9, -1) in defs, `unresolved ${ref}`);
});

test("class contract: the published lesson fixture is valid (Ajv and Android evaluator)", () => {
  const schema = mergedLessonSchema();
  const lesson = read("contracts/fixtures/class.lesson.json") as unknown as Json;
  const validate = ajvFor(schema);
  assert.ok(validate(lesson), JSON.stringify(validate.errors?.slice(0, 5), null, 1));
  new AndroidEvaluator(schema).validate(lesson);
  // Without the fragment (an old app) the same lesson is rejected: the class needs the new app first.
  const old = read("contracts/lesson.schema.json") as Schema;
  assert.throws(() => new AndroidEvaluator(old).validate(lesson), Error);
});

test("class contract: the draft fixture is a valid classDraft, and the two shapes never mix", () => {
  const schema = mergedLessonSchema();
  const draft = read("contracts/fixtures/class-quiet-step.rddraft.json") as Record<string, Json>;
  const lesson = read("contracts/fixtures/class.lesson.json") as Record<string, Json>;
  const draftClass = ajvFor(schema, "classDraft");
  const published = ajvFor(schema, "class");
  assert.ok(draftClass(draft.class), JSON.stringify(draftClass.errors?.slice(0, 5), null, 1));
  const evaluator = new AndroidEvaluator(schema);
  evaluator.validate(draft.class, { $ref: "#/$defs/classDraft" });
  assert.equal(published(draft.class), false, "a draft class has no timings, so it is not a published class");
  assert.equal(draftClass(lesson.class), false, "timings never go into a draft");
  // Every check type and every board element type appears in the sample.
  const text = JSON.stringify(draft.class);
  for (const type of ["choice", "listen", "truefalse", "blank", "match", "order"]) assert.ok(text.includes(`"type":"${type}"`), type);
  for (const type of ["lyric", "text", "word", "example", "rewrite", "table", "compare", "dialogue", "sound"])
    assert.ok(text.includes(`"type":"${type}"`), type);
});

test("class contract: oneOf branches stay exclusive (a step is a teaching step or a check, never both)", () => {
  const schema = mergedLessonSchema();
  const evaluator = new AndroidEvaluator(schema);
  const step = { id: "s-001", kind: "line", cues: [{ say: "t-001" }] };
  evaluator.validate(step as unknown as Json, { $ref: "#/$defs/classStep" });
  assert.throws(() => evaluator.validate({ ...step, kind: "check" } as unknown as Json, { $ref: "#/$defs/classStep" }), Error);
  const element = { id: "b-1", type: "text", text: "x", lang: "fa", style: "body" };
  evaluator.validate(element as unknown as Json, { $ref: "#/$defs/classElement" });
  assert.throws(() => evaluator.validate({ ...element, type: "word" } as unknown as Json, { $ref: "#/$defs/classElement" }), Error);
});
