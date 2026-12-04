import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import type { ReetalkDraft } from "../src/shared/types";
import {
  GENERATED_COVERS,
  COVER_CLOSING,
  COVER_STYLE,
  IMAGE_MODELS,
  NEUTRAL_VENUE,
  buildCoverPrompt,
  castLine,
  cleanScene,
  fallbackScene,
  imagePrice,
  sizeFor,
} from "../src/shared/image";
import { KEY_SETTINGS, KeyList, LEGACY_TTS_SETTING, keyFingerprint, memoryKeySettings, splitKeys, type KeyCodec } from "../src/main/keyList";
import { cropBox, cropToRatio, decodeJpeg, decodePng, encodeJpeg, encodePng, type RgbaImage } from "../src/main/imageCodec";
import { KeyRing, TtsError, errorFromResponse, keyListStatus, memoryKeyStateStore, type FetchLike, type TtsTransport } from "../src/main/tts";
import {
  applyCover,
  candidateFileName,
  dialogueBrief,
  findCandidate,
  legacyCandidateDir,
  packageDir,
  generateCover,
  imageFromResponse,
  imageRequest,
  planCover,
  requestImage,
  savedScene,
  writeScene,
} from "../src/main/image";
import { importAudio, withMeasuredDuration, writePackageCover } from "../src/main/media";
import { importDraftFile } from "../src/main/import";
import { readMedia, saveMedia } from "../src/main/projects";
import { closeDatabase, openDatabase } from "../src/main/db";

const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "tests", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-image-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

/* ---------------- helpers ---------------- */

/** A test image with a distinct colour per column band, so crops are checkable. */
function bands(width: number, height: number, alpha = false): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      data[at] = (x * 7) & 0xff;
      data[at + 1] = (y * 5) & 0xff;
      data[at + 2] = x < width / 2 ? 30 : 220;
      data[at + 3] = alpha ? (x + y) & 0xff : 255;
    }
  }
  return { width, height, data };
}

/** Reversible stand-in for Windows DPAPI: the stored bytes must not be the plain key. */
const fakeCodec: KeyCodec = {
  available: () => true,
  encrypt: (plain) => Buffer.from(plain.split("").reverse().join(""), "utf8"),
  decrypt: (bytes) => bytes.toString("utf8").split("").reverse().join(""),
};

const key = (label: string): string => `AIzaSy${label.padEnd(30, "x")}`;

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> | null };

function fakeTransport(respond: (call: Call, index: number) => { status: number; body: string }): { transport: TtsTransport; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, headers: init.headers, body: init.body ? (JSON.parse(init.body) as Record<string, unknown>) : null };
    calls.push(call);
    const answer = respond(call, calls.length - 1);
    return { status: answer.status, ok: answer.status >= 200 && answer.status < 300, text: async () => answer.body };
  };
  return { transport: { fetch, sleep: async () => undefined }, calls };
}

const imageAnswer = (png: Buffer, thought?: Buffer): string =>
  JSON.stringify({
    candidates: [
      {
        content: {
          parts: [
            ...(thought ? [{ thought: true, inlineData: { mimeType: "image/png", data: thought.toString("base64") } }] : []),
            { text: "Here is the illustration." },
            { inlineData: { mimeType: "image/png", data: png.toString("base64") } },
          ],
        },
        finishReason: "STOP",
      },
    ],
  });

const textAnswer = (text: string): string => JSON.stringify({ candidates: [{ content: { parts: [{ thought: true, text: "thinking…" }, { text }] }, finishReason: "STOP" }] });

const noFreeTier = JSON.stringify({
  error: {
    code: 429,
    status: "RESOURCE_EXHAUSTED",
    message: "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-nano-banana-2.1",
  },
});

const ring = (...labels: string[]): KeyRing => new KeyRing(labels.map((label, slot) => ({ slot, key: key(label), fp: keyFingerprint(key(label)) })), memoryKeyStateStore());

/* ---------------- image codec ---------------- */

test("PNG round trip: RGB and RGBA survive encode → decode byte for byte", () => {
  for (const alpha of [false, true]) {
    const image = bands(37, 23, alpha);
    const decoded = decodePng(encodePng(image));
    assert.equal(decoded.width, 37);
    assert.equal(decoded.height, 23);
    assert.deepEqual(Buffer.from(decoded.data), Buffer.from(image.data), alpha ? "RGBA" : "RGB");
  }
});

test("16:9 output is cut to exactly 5:3 around the centre", () => {
  assert.deepEqual(cropBox(1376, 768, 5, 3), { x: 48, y: 0, width: 1280, height: 768 });
  assert.deepEqual(cropBox(2752, 1536, 5, 3), { x: 96, y: 0, width: 2560, height: 1536 });
  assert.deepEqual(cropBox(1200, 800, 5, 3), { x: 0, y: 40, width: 1200, height: 720 }, "3:2 loses top and bottom instead");
  assert.deepEqual(cropBox(500, 300, 5, 3), { x: 0, y: 0, width: 500, height: 300 }, "already 5:3");

  const png = encodePng(bands(320, 180));
  const cut = cropToRatio(png, 5, 3, 8 * 1024 * 1024);
  assert.equal(cut.width, 300);
  assert.equal(cut.height, 180);
  assert.equal(cut.sourceWidth, 320);
  assert.equal(cut.cropped, true);
  assert.deepEqual([...cut.buffer.subarray(0, 3)], [0xff, 0xd8, 0xff], "covers are stored as JPEG (small packs)");
  const back = decodeJpeg(cut.buffer);
  assert.equal(back.width, 300);
  assert.equal(back.height, 180);
  // The left edge of the crop is source column 10 (red = 70), not column 0.
  assert.ok(Math.abs(back.data[(90 * 300 + 0) * 4] - 70) < 16, "the crop starts 10 px in from the left");

  const fromJpeg = cropToRatio(encodeJpeg(bands(320, 180)), 5, 3, 8 * 1024 * 1024);
  assert.equal(fromJpeg.width, 300, "JPEG output from Gemini is cut the same way");
});

/* ---------------- prompt ---------------- */

test("the prompt follows the operator's reference: style, scene, cast continuity, constraints", () => {
  const cast = [
    { name: "Nima", gender: "man" as const },
    { name: "Parisa", gender: "woman" as const },
  ];
  assert.equal(castLine(cast), "Cast continuity: Nima (adult man); Parisa (adult woman). Exactly two focal speaking characters (with clear, expressive interactions).");
  const prompt = buildCoverPrompt("Scene: Nima and Parisa sit at a restaurant table. ", cast);
  const parts = prompt.split("\n\n");
  assert.equal(parts.length, 4);
  assert.equal(parts[0], COVER_STYLE);
  assert.ok(COVER_STYLE.startsWith("Stylized 2D character illustration with angular, geometric shapes, sharp-edged gouache and cel-shading"));
  assert.ok(COVER_STYLE.endsWith("no 3D render, no soft airbrushing, no text."));
  assert.equal(parts[1], "Scene: Nima and Parisa sit at a restaurant table.", "a pasted 'Scene:' is not doubled");
  assert.equal(parts[3], COVER_CLOSING);
  assert.match(COVER_CLOSING, /^One cohesive landscape 5:3 cover illustration/);
  assert.match(COVER_CLOSING, /No collage, speech bubbles, lettering, numerals, logos, watermarks, readable signs, or readable screens\./);
  assert.match(COVER_CLOSING, /a person merely discussed/);

  const fallback = fallbackScene(cast, "Ordering dinner.");
  assert.match(fallback, /^Nima and Parisa are in a lively, friendly conversation, facing each other/);
  assert.ok(!fallback.includes("Ordering dinner"), "the title is not glued into the sentence");
  assert.ok(fallback.endsWith(NEUTRAL_VENUE), "without a written scene no venue is asserted");
  assert.equal(cleanScene('  "Scene:  two   people talk" '), "two people talk");
});

test("models, sizes and prices", () => {
  assert.equal(IMAGE_MODELS[0].id, "gemini-nano-banana-2.1");
  assert.equal(sizeFor("gemini-3.1-flash-lite-image", "2K"), "1K", "Flash-Lite has only 1K");
  assert.equal(imagePrice("gemini-nano-banana-2.1", "2K"), 0.0504);
  assert.equal(imagePrice("gemini-nano-banana-2.1", "1K"), 0.0336);
  assert.equal(imagePrice("gemini-3.1-flash-lite-image", "2K"), 0.0336);
  const body = imageRequest("p", "2K") as { generationConfig: { responseModalities: string[]; imageConfig: Record<string, string> } };
  assert.deepEqual(body.generationConfig.responseModalities, ["IMAGE"]);
  assert.deepEqual(body.generationConfig.imageConfig, { aspectRatio: "16:9", imageSize: "2K" });
});

/* ---------------- key lists ---------------- */

test("any number of keys: paste many at once, duplicates and junk are skipped", () => {
  const settings = memoryKeySettings();
  const list = new KeyList("tts", settings, fakeCodec);
  assert.deepEqual(splitKeys(` a , b;c\n\n d\t`), ["a", "b", "c", "d"]);

  const many = Array.from({ length: 25 }, (_, index) => key(`k${index}`));
  const first = list.add(many.join("\n"));
  assert.equal(first.added, 25, "25 keys: far past the old limit of ten");
  assert.deepEqual(first.slots, Array.from({ length: 25 }, (_, index) => index));
  assert.equal(list.count(), 25);
  assert.ok(!settings.values[KEY_SETTINGS.tts].includes(many[0]), "keys are stored encrypted, never in plain text");

  const second = list.add(`${many[3]}, not-a-key, ${key("new")}`);
  assert.deepEqual([second.added, second.duplicates, second.invalid], [1, 1, 1]);
  assert.throws(() => list.add(many[0]), /already in the list/);
  assert.throws(() => list.add("nope"), /does not look like/);

  list.remove(4);
  assert.equal(list.count(), 25);
  assert.ok(!list.info().some((entry) => entry.slot === 4));
  const third = list.add(key("after-remove"));
  assert.deepEqual(third.slots, [26], "ids are never reused while later keys exist");
  assert.equal(list.loadOne(26).key, key("after-remove"));
  assert.equal(list.load().length, 26);
  assert.throws(() => list.remove(4), /not stored/);
});

test("speech and image keys are separate lists; the same key may be in both", () => {
  const settings = memoryKeySettings();
  const tts = new KeyList("tts", settings, fakeCodec);
  const image = new KeyList("image", settings, fakeCodec);
  tts.add(`${key("shared")}\n${key("speech-only")}`);
  image.add(key("shared"));
  assert.equal(tts.count(), 2);
  assert.equal(image.count(), 1);
  assert.ok(settings.values[KEY_SETTINGS.image] && settings.values[KEY_SETTINGS.tts]);
  assert.throws(() => new KeyList("image", memoryKeySettings(), fakeCodec).load(), /image models need billing/);

  const status = keyListStatus("image", image.info(), memoryKeyStateStore());
  assert.equal(status.kind, "image");
  assert.equal(status.keys.length, 1);
  assert.equal(status.activeSlot, 0);
});

test("1.0.20 single key and 1.0.21 slot keys carry over", () => {
  const settings = memoryKeySettings({
    [LEGACY_TTS_SETTING]: JSON.stringify({ data: Buffer.from(key("legacy")).toString("base64"), encrypted: false, last4: "xxxx" }),
    [KEY_SETTINGS.tts]: JSON.stringify([
      { slot: 0, data: fakeCodec.encrypt(key("slot0")).toString("base64"), encrypted: true, last4: "xxxx", fp: keyFingerprint(key("slot0")) },
      { slot: 9, data: fakeCodec.encrypt(key("slot9")).toString("base64"), encrypted: true, last4: "xxxx", fp: keyFingerprint(key("slot9")) },
    ]),
  });
  const list = new KeyList("tts", settings, fakeCodec);
  assert.deepEqual(
    list.load().map((entry) => [entry.slot, entry.key]),
    [
      [0, key("slot0")],
      [9, key("slot9")],
      [10, key("legacy")],
    ],
    "slot 0 was taken, so the legacy key goes after the others",
  );
  assert.equal(settings.values[LEGACY_TTS_SETTING], "");
  assert.equal(new KeyList("image", settings, fakeCodec).count(), 0, "the legacy key is a speech key");
});

/* ---------------- image requests ---------------- */

test("free-tier 'limit: 0' means billing is off: the key is skipped with a clear message", () => {
  const error = errorFromResponse(429, JSON.parse(noFreeTier));
  assert.equal(error.status, 403);
  assert.match(error.message, /billing/);
  const keys = ring("a", "b");
  const pick = keys.pick();
  assert.ok("key" in pick);
  assert.equal(keys.failed(pick.key, error), "denied");
});

test("the final image is taken, interim thought images are skipped; blocks are explained", () => {
  const final = encodePng(bands(16, 9));
  const thought = encodePng(bands(8, 8));
  const got = imageFromResponse(JSON.parse(imageAnswer(final, thought)));
  assert.deepEqual(got.data, final);
  assert.equal(got.mimeType, "image/png");
  assert.throws(() => imageFromResponse({ promptFeedback: { blockReason: "SAFETY" } }), (error: unknown) => error instanceof TtsError && error.status === 422);
  assert.throws(
    () => imageFromResponse({ candidates: [{ content: { parts: [{ text: "I can't draw that." }] }, finishReason: "IMAGE_SAFETY" }] }),
    /safety filter.*I can't draw that/s,
  );
  assert.throws(() => imageFromResponse({ candidates: [{ content: { parts: [] }, finishReason: "STOP" }] }), (error: unknown) => error instanceof TtsError && error.retryable);
});

test("image keys rotate: a key without billing hands over to the next", async () => {
  const png = encodePng(bands(64, 36));
  const { transport, calls } = fakeTransport((call) =>
    call.headers["x-goog-api-key"] === key("no-billing") ? { status: 429, body: noFreeTier } : { status: 200, body: imageAnswer(png) },
  );
  const keys = ring("no-billing", "paid");
  const switches: unknown[] = [];
  const result = await requestImage(transport, keys, "gemini-nano-banana-2.1", "prompt text", "2K", { onSwitch: (...args) => switches.push(args) });
  assert.equal(result.keySlot, 1);
  assert.deepEqual(result.data, png);
  assert.deepEqual(switches, [[0, 1, "denied"]]);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /models\/gemini-nano-banana-2\.1:generateContent$/);
  assert.deepEqual((calls[1].body?.generationConfig as Record<string, unknown>).imageConfig, { aspectRatio: "16:9", imageSize: "2K" });
});

test("a model that rejects imageSize is asked again without it", async () => {
  const png = encodePng(bands(32, 18));
  const { transport, calls } = fakeTransport((call) => {
    const config = (call.body?.generationConfig as { imageConfig: Record<string, unknown> }).imageConfig;
    return "imageSize" in config
      ? { status: 400, body: JSON.stringify({ error: { message: 'Invalid JSON payload received. Unknown name "imageSize" at generation_config.image_config' } }) }
      : { status: 200, body: imageAnswer(png) };
  });
  const result = await requestImage(transport, ring("only"), "gemini-3.1-flash-lite-image", "p", "1K");
  assert.deepEqual(result.data, png);
  assert.equal(calls.length, 2);
});

/* ---------------- scene + end to end ---------------- */

let projectId = "";

test("the scene is written from the dialogue by the text model; speech keys are the fallback", async () => {
  const source = path.join(fixtures, "reetalk-en-t01-s01.json");
  const target = path.join(workspace, "dialogue.json");
  fs.copyFileSync(source, target);
  projectId = importDraftFile(target).projectId;
  const draft = JSON.parse(fs.readFileSync(source, "utf8")) as ReetalkDraft;

  const brief = dialogueBrief(draft);
  assert.ok(brief.includes(`Title: ${draft.title.en}`));
  for (const speaker of draft.speakers) assert.ok(brief.includes(`${speaker.name} (${speaker.gender})`));
  assert.ok(brief.includes(draft.turns[0].text.replace(/\s+/g, " ").trim()));
  assert.ok(dialogueBrief(draft, 200).endsWith("…"), "long transcripts are trimmed");

  const [a, b] = draft.speakers;
  const { transport, calls } = fakeTransport((call) =>
    call.headers["x-goog-api-key"] === key("image-no-billing")
      ? { status: 403, body: JSON.stringify({ error: { message: "permission denied" } }) }
      : { status: 200, body: textAnswer(`Scene: ${a.name} waves at ${b.name}, who smiles back.`) },
  );
  const result = await writeScene(draft, [ring("image-no-billing"), ring("speech")], transport);
  assert.equal(result.scene, `${a.name} waves at ${b.name}, who smiles back.`, "the thought part and the 'Scene:' label are dropped");
  assert.equal(result.model, "gemini-3.8-flash");
  assert.equal(calls.length, 2);
  const body = calls[1].body as { systemInstruction: { parts: { text: string }[] }; generationConfig: { thinkingConfig: unknown } };
  assert.match(body.systemInstruction.parts[0].text, /Never show people who are only talked about/);
  assert.match(body.systemInstruction.parts[0].text, /The current venue and contact channel are not established/);
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "low" });
});

test("end to end: generate → candidate (5:3 JPEG) → attach as the ReeTalk cover", async () => {
  const plan = planCover(projectId);
  assert.equal(plan.cast.length, 2);
  assert.equal(plan.sceneSaved, false);
  assert.equal(plan.hasAudio, false);
  assert.ok(plan.scene.endsWith(NEUTRAL_VENUE));

  const png = encodePng(bands(688, 384)); // a small 16:9 "Gemini" image
  const other = bands(688, 384);
  for (let at = 0; at < other.data.length; at += 4) other.data[at] = 255 - other.data[at];
  const second = encodePng(other);
  let served = 0;
  const { transport, calls } = fakeTransport(() => ({ status: 200, body: imageAnswer(served++ === 0 ? png : second) }));
  const phases: string[] = [];
  const candidate = await generateCover(
    projectId,
    { scene: "Scene: The two speakers laugh together." },
    ring("paid"),
    transport,
    { model: "gemini-nano-banana-2.1", size: "2K" },
    (event) => phases.push(event.phase),
  );
  assert.equal(candidate.width, 640);
  assert.equal(candidate.height, 384);
  assert.equal(candidate.sourceWidth, 688);
  assert.equal(candidate.priceUsd, 0.0504);
  assert.ok(phases.includes("request") && phases.includes("crop"));
  // The image is saved in the dialogue's package folder, next to the packs (1.0.23).
  const draft = JSON.parse(fs.readFileSync(path.join(fixtures, "reetalk-en-t01-s01.json"), "utf8")) as ReetalkDraft;
  const pkg = path.join(workspace, "archive", draft.targetLanguage, draft.dialogueId);
  assert.equal(plan.packageDir, pkg);
  assert.equal(packageDir(projectId), pkg);
  assert.equal(path.dirname(candidate.filePath), path.join(pkg, GENERATED_COVERS));
  assert.match(candidate.fileName, new RegExp(`^cover-\\d{8}-\\d{6}-${candidate.token.slice(0, 8)}\\.jpg$`));
  assert.deepEqual(fs.readFileSync(candidate.filePath), Buffer.from(candidate.data));
  assert.equal(fs.existsSync(path.join(workspace, "cover-candidates")), false, "nothing is hidden in the studio folder any more");
  assert.equal(fs.existsSync(path.join(pkg, "cover.jpg")), false, "cover.jpg appears only once the image is applied");
  const sent = (calls[0].body?.contents as { parts: { text: string }[] }[])[0].parts[0].text;
  assert.ok(sent.startsWith(COVER_STYLE));
  assert.ok(sent.includes("Scene: The two speakers laugh together."));
  assert.ok(sent.includes(`Cast continuity: ${plan.cast[0].name} (adult ${plan.cast[0].gender})`));
  assert.equal(savedScene(projectId), "The two speakers laugh together.", "the scene is remembered for the next time");
  assert.equal(planCover(projectId).sceneSaved, true);

  assert.throws(() => applyCover(projectId, candidate.token), /audio before the cover/, "a cover needs the dialogue audio first");
  const audio = importAudio(projectId, path.join(repo, "contracts", "fixtures", "audio.wav"), null);
  saveMedia(projectId, audio.media.durationMs > 0 ? audio.media : withMeasuredDuration(audio.media, 4000), true);
  const media = applyCover(projectId, candidate.token);
  assert.equal(media.coverExtension, "jpg");
  assert.equal(media.coverMimeType, "image/jpeg");
  assert.equal(media.coverBytes, candidate.bytes);
  assert.equal(readMedia(projectId)?.media.coverSha256, media.coverSha256);
  assert.ok(fs.existsSync(media.coverPath!));
  assert.equal(planCover(projectId).hasCover, true);
  assert.deepEqual(fs.readFileSync(path.join(pkg, "cover.jpg")), Buffer.from(candidate.data), "readable cover.jpg in the package folder");
  assert.throws(() => applyCover(projectId, "../../etc/passwd"), /bad image id/);
  // An edited/renamed file is never attached under the old id.
  const renamed = path.join(pkg, GENERATED_COVERS, `cover-20000101-000000-${candidate.token.slice(0, 8)}.jpg`);
  fs.writeFileSync(renamed, Buffer.from("not the same image"));
  assert.equal(findCandidate(projectId, candidate.token), candidate.filePath);
  fs.rmSync(renamed);

  // A user-edited full prompt is sent as is.
  const custom = await generateCover(projectId, { scene: "x", prompt: "My own prompt." }, ring("paid"), transport, { model: "gemini-3.1-flash-lite-image", size: "2K" });
  assert.equal((calls[1].body?.contents as { parts: { text: string }[] }[])[0].parts[0].text, "My own prompt.");
  assert.equal(custom.size, "1K");
  assert.equal(fs.readdirSync(path.join(pkg, GENERATED_COVERS)).length, 2, "every generated image is kept");
  applyCover(projectId, custom.token);
  assert.deepEqual(fs.readFileSync(path.join(pkg, "cover.jpg")), Buffer.from(custom.data), "cover.jpg follows the applied image");

  // A 1.0.22 candidate from the studio folder can still be applied.
  const legacyBytes = Buffer.from(candidate.data);
  fs.mkdirSync(legacyCandidateDir(), { recursive: true });
  fs.writeFileSync(path.join(legacyCandidateDir(), `${candidate.token}.jpg`), legacyBytes);
  fs.rmSync(candidate.filePath);
  assert.equal(findCandidate(projectId, candidate.token), path.join(legacyCandidateDir(), `${candidate.token}.jpg`));
  applyCover(projectId, candidate.token);
  assert.deepEqual(fs.readFileSync(path.join(pkg, "cover.jpg")), legacyBytes);
  fs.rmSync(legacyCandidateDir(), { recursive: true, force: true });
});

test("generated images get a sortable, readable file name", () => {
  assert.equal(candidateFileName("ab12cd34ef56ab12cd34ef56", new Date(2026, 10, 25, 9, 5, 7)), "cover-20261125-090507-ab12cd34.jpg");
  assert.throws(() => candidateFileName("../x"), /bad image id/);
});

test("writePackageCover keeps exactly one readable cover in the package folder", () => {
  const dir = fs.mkdtempSync(path.join(workspace, "pkg-"));
  writePackageCover(dir, Buffer.from("png-bytes"), "png");
  assert.ok(fs.existsSync(path.join(dir, "cover.png")));
  const jpg = writePackageCover(dir, Buffer.from("jpg-bytes"), "jpg");
  assert.equal(jpg, path.join(dir, "cover.jpg"));
  assert.equal(fs.existsSync(path.join(dir, "cover.png")), false, "the old extension is removed");
  writePackageCover(dir, Buffer.from("jpg-bytes-2"), "jpg");
  assert.equal(fs.readFileSync(jpg, "utf8"), "jpg-bytes-2", "overwritten when the cover changes");
});
