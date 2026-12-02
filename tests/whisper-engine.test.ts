import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AutoSyncModelSpec } from "../src/shared/autoSync";
import * as whisper from "../src/main/whisper";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "rd-whisper-"));
process.env.REEDANCE_WHISPER_HOME = home;
// whisperHome() reads the override on every call, so every path lands in the temp folder.

function fakeSpec(bytes: Buffer): AutoSyncModelSpec {
  return {
    id: "large-v3",
    fileName: "ggml-test.bin",
    url: "https://example.invalid/ggml-test.bin",
    sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    dtw: "large.v3",
    labelFa: "test",
    labelEn: "test",
    recommended: true,
  };
}

/** Fake fetch honouring Range, optionally cutting the stream after `cutAt` bytes. */
function fakeFetch(body: Buffer, options: { cutAt?: number; ignoreRange?: boolean } = {}) {
  const calls: { range?: string }[] = [];
  const impl = async (_url: string, init: { headers: Record<string, string>; signal: AbortSignal }): Promise<Response> => {
    calls.push({ range: init.headers.Range });
    const match = /bytes=(\d+)-/.exec(init.headers.Range ?? "");
    const from = match && !options.ignoreRange ? Number(match[1]) : 0;
    const slice = body.subarray(from, options.cutAt !== undefined ? Math.max(from, options.cutAt) : body.length);
    let offset = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset < slice.length) {
          controller.enqueue(new Uint8Array(slice.subarray(offset, offset + 1000)));
          offset += 1000;
        } else if (options.cutAt !== undefined) controller.error(new Error("connection reset"));
        else controller.close();
      },
    });
    return new Response(stream, { status: match && !options.ignoreRange ? 206 : 200 });
  };
  return { impl, calls };
}

test("model download: interrupted, resumed with Range, verified and stamped", async () => {
  const body = crypto.randomBytes(25_000);
  const spec = fakeSpec(body);
  const first = fakeFetch(body, { cutAt: 12_000 });
  await assert.rejects(whisper.downloadModel("large-v3", () => undefined, new AbortController().signal, first.impl, spec), /connection reset/);
  assert.equal(whisper.modelState(spec).downloaded, false);
  assert.equal(whisper.modelState(spec).partialBytes, 12_000);

  const progress: number[] = [];
  const second = fakeFetch(body);
  await whisper.downloadModel("large-v3", (event) => progress.push(event.receivedBytes), new AbortController().signal, second.impl, spec);
  assert.equal(second.calls[0].range, "bytes=12000-");
  assert.equal(progress[progress.length - 1], 25_000);
  const state = whisper.modelState(spec);
  assert.equal(state.downloaded, true);
  assert.equal(state.partialBytes, 0);
  assert.deepEqual(fs.readFileSync(whisper.modelPath(spec)), body);
});

test("model download: a server that ignores Range restarts cleanly; a corrupt file is discarded", async () => {
  const body = crypto.randomBytes(9_000);
  const spec = { ...fakeSpec(body), fileName: "ggml-test-2.bin" };
  fs.mkdirSync(whisper.modelsDir(), { recursive: true });
  fs.writeFileSync(`${whisper.modelPath(spec)}.part`, body.subarray(0, 4000));
  await whisper.downloadModel("large-v3", () => undefined, new AbortController().signal, fakeFetch(body, { ignoreRange: true }).impl, spec);
  assert.equal(whisper.modelState(spec).downloaded, true);

  const bad = { ...spec, fileName: "ggml-test-3.bin", sha256: "0".repeat(64) };
  await assert.rejects(whisper.downloadModel("large-v3", () => undefined, new AbortController().signal, fakeFetch(body).impl, bad), /checksum/);
  assert.equal(fs.existsSync(`${whisper.modelPath(bad)}.part`), false);
  assert.equal(whisper.modelState(bad).downloaded, false);
});

test("transcribe: runs the engine with relative ASCII paths, reports progress, cleans up", { skip: process.platform === "win32" }, async () => {
  // A stand-in for whisper-cli: checks its arguments and cwd, prints progress, writes -ojf JSON.
  const fake = path.join(home, "fake-whisper-cli");
  fs.writeFileSync(
    fake,
    `#!/usr/bin/env node
const fs = require("fs");
const args = process.argv.slice(2);
const get = (flag) => args[args.indexOf(flag) + 1];
if (!fs.existsSync(get("-f"))) { console.error("missing wav " + get("-f")); process.exit(3); }
if (!fs.existsSync(get("-m"))) { console.error("missing model " + get("-m")); process.exit(4); }
for (const p of [10, 50, 100]) console.error("whisper_print_progress_callback: progress = " + p + "%");
const json = { transcription: [{ offsets: { from: 0, to: 1000 }, text: " Hi there", tokens: [
  { text: " Hi", offsets: { from: 0, to: 400 }, p: 0.9, t_dtw_start: 10, t_dtw: 40 },
  { text: " there", offsets: { from: 400, to: 900 }, p: 0.8, t_dtw_start: 42, t_dtw: 88 } ] }],
  args, cwd: process.cwd() };
fs.writeFileSync(get("-of") + ".json", JSON.stringify(json));
`,
    { mode: 0o755 },
  );
  const body = Buffer.from("model");
  const spec = { ...fakeSpec(body), fileName: "ggml-large-v3.bin" };
  await whisper.downloadModel("large-v3", () => undefined, new AbortController().signal, fakeFetch(body).impl, spec);
  // Point the real catalogue entry at the fake file through its stamp.
  fs.writeFileSync(`${whisper.modelPath(spec)}.verified`, "x");
  const progress: number[] = [];
  const result = await whisper.transcribe({
    pcm: new Int16Array(16000),
    sampleRate: 16000,
    language: "en",
    modelId: "large-v3",
    binary: fake,
    modelFile: whisper.modelPath(spec),
    threads: 2,
    onProgress: (percent) => progress.push(percent),
  });
  assert.deepEqual(progress, [10, 50, 100]);
  const json = result.json as { args: string[]; cwd: string; transcription: unknown[] };
  assert.equal(fs.realpathSync(json.cwd), fs.realpathSync(home));
  assert.match(json.args[json.args.indexOf("-f") + 1], /^work\/job-[\w-]+\.wav$/);
  assert.equal(json.args[json.args.indexOf("-t") + 1], "2");
  assert.equal(fs.readdirSync(path.join(home, "work")).length, 0, "temp wav/json removed");
  assert.equal(whisper.transcriptionRunning(), false);
});

test("transcribe: an engine failure surfaces its last log lines", { skip: process.platform === "win32" }, async () => {
  const failing = path.join(home, "failing-cli");
  fs.writeFileSync(failing, `#!/bin/sh\necho "error: failed to load model" >&2\nexit 2\n`, { mode: 0o755 });
  await assert.rejects(
    whisper.transcribe({ pcm: new Int16Array(16000), sampleRate: 16000, language: "en", modelId: "large-v3", binary: failing, modelFile: failing, threads: 1 }),
    /exited with code 2: error: failed to load model/,
  );
  assert.equal(whisper.transcriptionRunning(), false);
});
