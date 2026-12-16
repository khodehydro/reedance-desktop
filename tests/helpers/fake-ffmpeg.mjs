#!/usr/bin/env node
/**
 * A stand-in for ffmpeg in tests/song-download.test.ts (CI runs the tests before ffmpeg is fetched):
 * copies the first input to the output (the last argument). FAKE_FFMPEG_LOG gets one JSON line per run.
 * FAKE_FFMPEG_FAIL_WITH_COVER makes a run with two inputs fail (the cover cannot be written).
 * The real chain — tags and cover that the song import reads back — runs in the test with a real ffmpeg.
 */
import fs from "node:fs";

const args = process.argv.slice(2);
if (process.env.FAKE_FFMPEG_LOG) fs.appendFileSync(process.env.FAKE_FFMPEG_LOG, `${JSON.stringify(args)}\n`);
const inputs = args.flatMap((arg, index) => (arg === "-i" ? [args[index + 1]] : []));
if (process.env.FAKE_FFMPEG_FAIL_WITH_COVER && inputs.length > 1) {
  console.error("Could not write header for output file #0 (incorrect codec parameters ?)");
  process.exit(1);
}
fs.copyFileSync(inputs[0], args.at(-1));
