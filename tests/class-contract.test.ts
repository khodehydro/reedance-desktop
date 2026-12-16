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
import { AndroidEvaluator, ajvFor, schemaKeywordIssues, type Json, type Schema } from "./helpers/androidSchema";

const root = path.resolve(__dirname, "..");
const read = (file: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as Record<string, unknown>;

const fragment = read("contracts/lesson-class.fragment.json") as {
  properties: Record<string, Json>;
  patchDefs: Record<string, { properties: Record<string, Json> }>;
  $defs: Record<string, Json>;
};

/** lesson.schema.json + the class fragment, merged the way the guide (§10.1) prescribes. */
/** Every published lesson carries `access` (contracts/lesson-access.fragment.json, required since 1.0.62). */
function withAccess(lesson: Schema): Schema {
  const access = read("contracts/lesson-access.fragment.json") as { required: string[]; properties: Record<string, Json>; $defs: Record<string, Json> };
  Object.assign(lesson.properties as Record<string, Json>, access.properties);
  Object.assign(lesson.$defs as Record<string, Json>, access.$defs);
  lesson.required = [...(lesson.required as string[]), ...access.required];
  return lesson;
}

function mergedLessonSchema(): Schema {
  const lesson = withAccess(read("contracts/lesson.schema.json") as Schema);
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
