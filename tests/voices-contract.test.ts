/**
 * Teacher voices contract (docs/interop/SONG_VOICES_FA.md, contracts/lesson-voices.fragment.json).
 *
 * - The fragment only uses keywords the Android evaluator understands.
 * - The draft fixture validates as `voicesDraft`, the lesson fixture as the
 *   published `voices` (one audio file per box), with Ajv and with the port of
 *   Android's LessonValidation.check().
 * - Draft and published shapes do not mix (audio only in lesson.json, scriptFa only in the draft).
 * - The voices fragment and the class fragment can be merged together.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { AndroidEvaluator, ajvFor, schemaKeywordIssues, type Json, type Schema } from "./helpers/androidSchema";

const root = path.resolve(__dirname, "..");
const read = (file: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as Record<string, unknown>;

const fragment = read("contracts/lesson-voices.fragment.json") as { properties: Record<string, Json>; $defs: Record<string, Json> };

/** Every published lesson carries `access` (contracts/lesson-access.fragment.json, required since 1.0.62). */
function withAccess(lesson: Schema): Schema {
  const access = read("contracts/lesson-access.fragment.json") as { required: string[]; properties: Record<string, Json>; $defs: Record<string, Json> };
  Object.assign(lesson.properties as Record<string, Json>, access.properties);
  Object.assign(lesson.$defs as Record<string, Json>, access.$defs);
  lesson.required = [...(lesson.required as string[]), ...access.required];
  return lesson;
}

/** lesson.schema.json + the voices fragment (guide §7.1): properties into the root, $defs into $defs. */
function mergedLessonSchema(withClass = false): Schema {
  const lesson = withAccess(read("contracts/lesson.schema.json") as Schema);
  const properties = lesson.properties as Record<string, Json>;
  const defs = lesson.$defs as Record<string, Json>;
  Object.assign(properties, fragment.properties);
  for (const [key, value] of Object.entries(fragment.$defs)) defs[key] = value;
  if (withClass) {
    const cls = read("contracts/lesson-class.fragment.json") as {
      properties: Record<string, Json>;
      patchDefs: Record<string, { properties: Record<string, Json> }>;
      $defs: Record<string, Json>;
    };
    Object.assign(properties, cls.properties);
    for (const [key, value] of Object.entries(cls.$defs)) {
      assert.ok(!(key in fragment.$defs), `class and voices define ${key} twice`);
      defs[key] = value;
    }
    for (const [name, patch] of Object.entries(cls.patchDefs)) Object.assign((defs[name] as { properties: Record<string, Json> }).properties, patch.properties);
  }
  return lesson;
}

test("voices contract: the fragment only uses keywords the Android evaluator supports", () => {
  const issues: string[] = [];
  for (const [name, def] of Object.entries(fragment.$defs)) schemaKeywordIssues(def, `$defs.${name}`, issues);
  for (const [name, def] of Object.entries(fragment.properties)) schemaKeywordIssues(def, `properties.${name}`, issues);
  assert.deepEqual(issues, []);
  const defs = mergedLessonSchema().$defs as Record<string, Json>;
  const refs = JSON.stringify(fragment).match(/"#\/\$defs\/[A-Za-z0-9]+"/g) ?? [];
  for (const ref of new Set(refs)) assert.ok(ref.slice(9, -1) in defs, `unresolved ${ref}`);
});

test("voices contract: the published lesson fixture is valid (Ajv and Android evaluator); an old app rejects it", () => {
  const schema = mergedLessonSchema();
  const lesson = read("contracts/fixtures/voices.lesson.json") as unknown as Json;
  const validate = ajvFor(schema);
  assert.ok(validate(lesson), JSON.stringify(validate.errors?.slice(0, 5), null, 1));
  new AndroidEvaluator(schema).validate(lesson);
  new AndroidEvaluator(mergedLessonSchema(true)).validate(lesson);
  const old = read("contracts/lesson.schema.json") as Schema;
  assert.throws(() => new AndroidEvaluator(old).validate(lesson), Error);
});

test("voices contract: the draft fixture is a valid voicesDraft, and the two shapes never mix", () => {
  const schema = mergedLessonSchema();
  const draft = read("contracts/fixtures/voices-quiet-step.rddraft.json") as Record<string, Json>;
  const lesson = read("contracts/fixtures/voices.lesson.json") as Record<string, Json>;
  const draftVoices = ajvFor(schema, "voicesDraft");
  const published = ajvFor(schema, "voices");
  assert.ok(draftVoices(draft.voices), JSON.stringify(draftVoices.errors?.slice(0, 5), null, 1));
  new AndroidEvaluator(schema).validate(draft.voices, { $ref: "#/$defs/voicesDraft" });
  assert.equal(published(draft.voices), false, "a draft box has no audio (and may carry scriptFa)");
  assert.equal(draftVoices(lesson.voices), false, "audio never goes into a draft");
  const text = JSON.stringify(draft.voices);
  for (const type of ["choice", "listen", "truefalse", "blank", "match", "order"]) assert.ok(text.includes(`"type":"${type}"`), type);
});

test("voices contract: a check is exactly one type, and an audio path names its own box", () => {
  const schema = mergedLessonSchema();
  const evaluator = new AndroidEvaluator(schema);
  const truefalse = { type: "truefalse", questionFa: "؟", explainFa: "x", statement: "s", answer: true };
  evaluator.validate(truefalse as unknown as Json, { $ref: "#/$defs/voiceCheck" });
  assert.throws(() => evaluator.validate({ ...truefalse, type: "choice" } as unknown as Json, { $ref: "#/$defs/voiceCheck" }), Error);
  const audio = { path: "voice-v-1.mp3", mimeType: "audio/mpeg", durationMs: 1000, sha256: "a".repeat(64) };
  evaluator.validate(audio as unknown as Json, { $ref: "#/$defs/voiceAudio" });
  for (const bad of ["voice-v-7.mp3", "voice-1.mp3", "../voice-v-1.mp3", "voice-v-1.ogg"])
    assert.throws(() => evaluator.validate({ ...audio, path: bad } as unknown as Json, { $ref: "#/$defs/voiceAudio" }), Error, bad);
});
