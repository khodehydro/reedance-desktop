/**
 * ReeView films in any format (1.0.52): the ffmpeg banner parser, the engine
 * choice, the preview / clip command lines, and — when an ffmpeg binary is
 * available (REEDANCE_FFMPEG or vendor/ffmpeg; the Windows CI runs this file
 * again with the shipped build) — real AVI / WMV / TS / MPG / FLV / MKV-AC3 /
 * HEVC films linked, previewed, cut per card and packed. The pack holds
 * reeview.json and the card clips only, never the film.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import {
  chooseEngine,
  clipArgs,
  clipDimensions,
  parseFfmpegInfo,
  parseFfmpegProgress,
  pickFfAudio,
  previewArgs,
  previewCopiesVideo,
  REEVIEW_VIDEO_EXTENSIONS,
} from "../src/shared/reeviewMedia";
import { shiftCard, type ReeviewDraft } from "../src/shared/reeview";
import { ffmpegBinary, inspectMedia } from "../src/main/ffmpeg";
import * as store from "../src/main/reeview";
import { readZipStrict, ZIP_MAX_TOTAL } from "../src/main/crypto/zip";
import { decryptPack } from "../src/main/crypto/pack";
import { ensureStudioKeys, getAesKey } from "../src/main/keys";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-reeview-ffmpeg-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");

after(() => fs.rmSync(workspace, { recursive: true, force: true }));

/* ------------------------------------------------------------------------ */
/* What ffmpeg prints                                                        */
/* ------------------------------------------------------------------------ */

const MKV_AC3 = `Input #0, matroska,webm, from 'C:\\Films\\Film (2019).mkv':
  Metadata:
    ENCODER         : Lavf63.1.102
  Duration: 01:32:07.52, start: 0.000000, bitrate: 1589 kb/s
  Chapters:
    Chapter #0:0: start 0.000000, end 300.000000
  Stream #0:0: Video: h264 (High), yuv420p(tv, progressive), 1920x800 [SAR 1:1 DAR 12:5], 23.98 fps, 23.98 tbr, 1k tbn (default)
    Metadata:
      DURATION        : 01:32:07.520000000
  Stream #0:1(fre): Audio: ac3, 48000 Hz, 5.1(side), fltp, 384 kb/s (default)
    Metadata:
      title           : Français
  Stream #0:2(eng): Audio: dts (DTS-HD MA), 48000 Hz, 5.1(side), s32p (24 bit)
    Metadata:
      title           : English DTS-HD
  Stream #0:3(eng): Audio: aac (LC), 48000 Hz, stereo, fltp
  Stream #0:4(per): Subtitle: subrip
  Stream #0:5: Attachment: ttf
  Stream #0:6: Video: mjpeg (Baseline), yuvj420p(pc, bt470bg/unknown/unknown), 600x882 [SAR 1:1 DAR 100:147], 90k tbr, 90k tbn (attached pic)
At least one output file must be specified
`;

const MPG = `Input #0, mpeg, from 'a.mpg':
  Duration: 00:00:12.02, start: 0.527533, bitrate: 688 kb/s
  Stream #0:0[0x1e0]: Video: mpeg2video (Main), yuv420p(tv, progressive), 720x480 [SAR 32:27 DAR 16:9], 30 fps, 30 tbr, 90k tbn, start 0.533333
    Side data:
      CPB properties: bitrate max/min/avg: 0/0/0 buffer size: 49152 vbv_delay: N/A
  Stream #0:1[0x80]: Audio: ac3, 44100 Hz, mono, fltp, 96 kb/s, start 0.527533
At least one output file must be specified
`;

const WMV = `[aist#0:1/wmav2 @ 0x5646f7c10040] Guessed Channel Layout: mono
Input #0, asf, from 'a.wmv':
  Metadata:
    creation_time   : 1970-01-01T00:00:00.000000Z
  Duration: 00:00:12.09, start: 0.000000, bitrate: 529 kb/s
  Stream #0:0: Video: wmv2 (WMV2 / 0x32564D57), yuv420p, 640x360, SAR 1:1 DAR 16:9, 30 fps, 30 tbr, 1k tbn, start 0.046000
  Stream #0:1: Audio: wmav2 (a[1][0][0] / 0x0161), 44100 Hz, mono, fltp, 128 kb/s
At least one output file must be specified
`;

const FLV = `Input #0, flv, from 'a.flv':
  Duration: 00:00:12.02, start: 0.000000, bitrate: 473 kb/s
  Stream #0:0: Audio: aac (LC), 44100 Hz, mono, fltp, 69 kb/s
  Stream #0:1: Video: flv1 (flv), yuv420p, 640x360, 200 kb/s, 30 fps, 30 tbr, 1k tbn, start 0.023000
At least one output file must be specified
`;

const MP4_H264 = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'film.mp4':
  Duration: 00:01:30.00, start: 0.000000, bitrate: 616 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1280x720 [SAR 1:1 DAR 16:9], 536 kb/s, 25 fps (default)
  Stream #0:1[0x2](eng): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s (default)
At least one output file must be specified
`;

const MP4_10BIT = MP4_H264.replace("yuv420p(tv, bt709, progressive)", "yuv420p10le(tv, bt709, progressive)").replace("h264 (High)", "h264 (High 10)");

test("the ffmpeg banner parser reads streams, languages, titles, sizes and the duration", () => {
  const mkv = parseFfmpegInfo(MKV_AC3);
  assert.equal(mkv.container, "matroska,webm");
  assert.equal(mkv.durationMs, (1 * 3600 + 32 * 60 + 7.52) * 1000);
  assert.deepEqual(mkv.video, { index: 0, codec: "h264", width: 1920, height: 800, displayWidth: 1920, displayHeight: 800, pixelFormat: "yuv420p" });
  assert.deepEqual(
    mkv.audio.map((item) => [item.index, item.codec, item.language, item.title ?? null, item.channels, item.sampleRate]),
    [
      [1, "ac3", "fre", "Français", 6, 48000],
      [2, "dts", "eng", "English DTS-HD", 6, 48000],
      [3, "aac", "eng", null, 2, 48000],
    ],
  );

  // Non-square pixels (DVD): the display width follows the sample aspect.
  const mpg = parseFfmpegInfo(MPG);
  assert.equal(mpg.container, "mpeg");
  assert.equal(mpg.video?.width, 720);
  assert.equal(mpg.video?.displayWidth, 854);
  assert.equal(mpg.audio[0].channels, 1);

  const wmv = parseFfmpegInfo(WMV);
  assert.equal(wmv.container, "asf");
  assert.equal(wmv.video?.codec, "wmv2");
  assert.equal(wmv.audio[0].codec, "wmav2");

  // Audio before video (FLV).
  const flv = parseFfmpegInfo(FLV);
  assert.equal(flv.video?.index, 1);
  assert.equal(flv.audio[0].index, 0);

  assert.throws(() => parseFfmpegInfo("film.avi: Invalid data found when processing input\n"), /could not open the file: film.avi: Invalid data/);
  assert.equal(parseFfmpegProgress("out_time_us=1234567"), 1235);
  assert.equal(parseFfmpegProgress("out_time_ms=2000000"), 2000);
  assert.equal(parseFfmpegProgress("progress=continue"), null);
});

test("engine: Chromium plays MP4/MKV with H.264 + AAC; every other format or codec goes through ffmpeg", () => {
  const en = ["eng", "en"];
  assert.deepEqual(chooseEngine(parseFfmpegInfo(MP4_H264), ".mp4", en), { engine: "browser", reasons: [] });
  assert.deepEqual(chooseEngine(parseFfmpegInfo(MP4_H264), "MOV", en).engine, "browser");
  // The original English track is DTS here (a decodable AAC commentary does not count: it is not first in English).
  const mkv = chooseEngine(parseFfmpegInfo(MKV_AC3), "mkv", en);
  assert.equal(mkv.engine, "ffmpeg");
  assert.deepEqual(mkv.reasons, ["audio dts"]);
  assert.deepEqual(chooseEngine(parseFfmpegInfo(MKV_AC3), "mkv", ["fre", "fra", "fr"]).reasons, ["audio ac3"]);
  assert.deepEqual(chooseEngine(parseFfmpegInfo(MPG), "mpg", en).reasons, ["container mpeg", "video mpeg2video", "audio ac3"]);
  assert.deepEqual(chooseEngine(parseFfmpegInfo(WMV), "wmv", en).reasons, ["container asf", "video wmv2", "audio wmav2"]);
  assert.deepEqual(chooseEngine(parseFfmpegInfo(MP4_10BIT), "mp4", en).reasons, ["pixels yuv420p10le"]);
  // An MP4 renamed to .3gp is still played by ffmpeg's rules (the extension sets the MIME type).
  assert.equal(chooseEngine(parseFfmpegInfo(MP4_H264), "3gp", en).engine, "ffmpeg");

  assert.equal(pickFfAudio(parseFfmpegInfo(MKV_AC3).audio, en)?.index, 2);
  assert.equal(pickFfAudio(parseFfmpegInfo(MKV_AC3).audio, ["deu"])?.index, 1);
  assert.equal(pickFfAudio(parseFfmpegInfo(MKV_AC3).audio, en, 3)?.index, 3);

  for (const extension of ["mp4", "mkv", "avi", "wmv", "mov", "webm", "ts", "m2ts", "mpg", "vob", "flv", "3gp", "ogv", "rmvb", "mxf"])
    assert.ok((REEVIEW_VIDEO_EXTENSIONS as readonly string[]).includes(extension), extension);
});

test("command lines: preview copies H.264 and transcodes the rest; clips match the mediabunny size and codecs", () => {
  const mkv = parseFfmpegInfo(MKV_AC3);
  assert.equal(previewCopiesVideo(mkv.video!), true);
  const preview = previewArgs("in.mkv", mkv, 2, "out.mp4");
  assert.deepEqual(preview.slice(preview.indexOf("-map"), preview.indexOf("-map") + 6), ["-map", "0:0", "-map", "0:2", "-c:v", "copy"]);
  assert.ok(preview.includes("aac") && preview.includes("+faststart") && preview.at(-1) === "out.mp4");

  const mpg = parseFfmpegInfo(MPG);
  assert.equal(previewCopiesVideo(mpg.video!), false);
  const transcoded = previewArgs("in.mpg", mpg, 1, "out.mp4");
  assert.ok(transcoded.includes("libx264"));
  assert.match(transcoded[transcoded.indexOf("-vf") + 1], /scale=854:480/);

  const clip = clipArgs({ input: "in.mpg", media: mpg, audioIndex: 1, startMs: 61_250, endMs: 75_000, size: "720", output: "c.mp4" });
  assert.deepEqual([clip.width, clip.height], [854, 480]);
  assert.deepEqual(clipDimensions(854, 480, "720"), { width: 854, height: 480 });
  const args = clip.args;
  assert.equal(args[args.indexOf("-ss") + 1], "61.250");
  assert.ok(args.indexOf("-ss") < args.indexOf("-i"), "input seek (frame-exact with re-encode)");
  assert.equal(args[args.indexOf("-t") + 1], "13.750");
  assert.equal(args[args.indexOf("-c:v") + 1], "libx264");
  assert.equal(args[args.indexOf("-b:v") + 1], "1500000");
  assert.equal(args[args.indexOf("-c:a") + 1], "aac");
  assert.equal(args[args.indexOf("-ac") + 1], "2");
  assert.deepEqual(
    clipArgs({ input: "x", media: mkv, audioIndex: 2, startMs: 0, endMs: 5000, size: "540", output: "c.mp4" }).width,
    clipDimensions(1920, 800, "540").width,
  );
});

/* ------------------------------------------------------------------------ */
/* Real films (needs an ffmpeg binary)                                       */
/* ------------------------------------------------------------------------ */

const binary = ffmpegBinary();

const fixture = JSON.parse(fs.readFileSync(path.join(repo, "contracts", "fixtures", "reeview-lighthouse.reeview.json"), "utf8")) as ReeviewDraft;

/** The fixture's cards moved one after another from 1 s, so a short test film holds them all. */
function compactDraft(movieId: string): { draft: ReeviewDraft; filmMs: number } {
  const draft = structuredClone(fixture);
  draft.movieId = movieId;
  let at = 1000;
  draft.cards = draft.cards.map((card) => {
    const moved = shiftCard(card, at - card.startMs);
    at = moved.endMs + 1000;
    return moved;
  });
  return { draft, filmMs: at + 1000 };
}

interface Format {
  name: string;
  file: string;
  /** Source streams: video codec/flags then audio tracks. */
  args: string[];
  engine: "browser" | "ffmpeg";
}

function makeFilm(format: Format, filmMs: number): string | null {
  const file = path.join(workspace, format.file);
  const seconds = (filmMs / 1000).toFixed(1);
  const result = spawnSync(
    binary!,
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=320x240:rate=25:duration=${seconds}`,
      "-f",
      "lavfi",
      "-i",
      `sine=f=440:sample_rate=48000:duration=${seconds}`,
      "-f",
      "lavfi",
      "-i",
      `sine=f=1000:sample_rate=48000:duration=${seconds}`,
      ...format.args,
      file,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    console.log(`# ${format.name}: this ffmpeg cannot write the test film (${(result.stderr || "").trim().split("\n").pop()})`);
    return null;
  }
  return file;
}

/** Dominant frequency of a clip's audio, from zero crossings of 8 kHz mono PCM. */
function frequencyOf(file: string): number {
  const result = spawnSync(binary!, ["-hide_banner", "-loglevel", "error", "-i", file, "-f", "s16le", "-ac", "1", "-ar", "8000", "-"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  const pcm = new Int16Array(result.stdout.buffer, result.stdout.byteOffset, Math.floor(result.stdout.byteLength / 2));
  let crossings = 0;
  for (let index = 1; index < pcm.length; index += 1) if (pcm[index - 1] < 0 && pcm[index] >= 0) crossings += 1;
  return crossings / (pcm.length / 8000);
}

const FORMATS: Format[] = [
  {
    name: "AVI (MPEG-4 Part 2 + MP3)",
    file: "film.avi",
    args: ["-map", "0:v", "-map", "1:a", "-c:v", "mpeg4", "-vtag", "xvid", "-q:v", "5", "-c:a", "libmp3lame"],
    engine: "ffmpeg",
  },
  { name: "WMV (WMV2 + WMA)", file: "film.wmv", args: ["-map", "0:v", "-map", "1:a", "-c:v", "wmv2", "-c:a", "wmav2"], engine: "ffmpeg" },
  { name: "TS (MPEG-2 + MP2)", file: "film.ts", args: ["-map", "0:v", "-map", "1:a", "-c:v", "mpeg2video", "-c:a", "mp2"], engine: "ffmpeg" },
  {
    name: "MPG (MPEG-2 16:9 anamorphic + AC3)",
    file: "film.mpg",
    args: ["-map", "0:v", "-map", "1:a", "-c:v", "mpeg2video", "-aspect", "16:9", "-c:a", "ac3"],
    engine: "ffmpeg",
  },
  { name: "FLV (Sorenson + AAC)", file: "film.flv", args: ["-map", "0:v", "-map", "1:a", "-c:v", "flv1", "-c:a", "aac", "-ar", "44100"], engine: "ffmpeg" },
  {
    name: "MKV (H.264 + French AC3 first, English AC3 second)",
    file: "film.mkv",
    args: [
      "-map",
      "0:v",
      "-map",
      "1:a",
      "-map",
      "2:a",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-c:a",
      "ac3",
      "-metadata:s:a:0",
      "language=fre",
      "-metadata:s:a:1",
      "language=eng",
    ],
    engine: "ffmpeg",
  },
  {
    name: "MP4 (HEVC + AAC)",
    file: "film-hevc.mp4",
    args: ["-map", "0:v", "-map", "1:a", "-c:v", "libx265", "-preset", "ultrafast", "-tag:v", "hvc1", "-c:a", "aac"],
    engine: "ffmpeg",
  },
  { name: "OGV (Theora + Vorbis)", file: "film.ogv", args: ["-map", "0:v", "-map", "1:a", "-c:v", "libtheora", "-c:a", "libvorbis"], engine: "ffmpeg" },
  {
    name: "MP4 (H.264 + AAC, read by Chromium)",
    file: "film.mp4",
    args: ["-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac"],
    engine: "browser",
  },
];

test(
  "real films in many formats: link, inspect, preview, cut per card, pack without the film",
  { skip: binary ? false : "no ffmpeg binary (set REEDANCE_FFMPEG)", timeout: 900_000 },
  async () => {
    const made: string[] = [];
    const required = new Set(["film.avi", "film.wmv", "film.ts", "film.mpg", "film.mkv", "film.mp4"]);

    for (const [n, format] of FORMATS.entries()) {
      const movieId = `en-format-test-${n + 1}`;
      const { draft, filmMs } = compactDraft(movieId);
      const film = makeFilm(format, filmMs);
      if (!film) {
        assert.ok(!required.has(format.file), `${format.name} must be testable`);
        continue;
      }
      const imported = store.importReeviewBytes(Buffer.from(JSON.stringify(draft)), `${movieId}.reeview.json`);
      store.linkReeviewVideo(imported.projectId, film);
      let doc = await store.inspectReeviewVideo(imported.projectId);
      assert.equal(doc.video?.engine, format.engine, `${format.name}: ${doc.video?.engineReasons?.join(", ")}`);
      if (format.engine === "browser") {
        // Chromium reads it; the 1.0.50 path (renderer probe + mediabunny) stays in charge.
        assert.equal(doc.video?.audioTracks, undefined);
        assert.equal(store.reeviewState(imported.projectId).urls.video?.startsWith("rdmedia://media/reeview-video/"), true);
        // The operator can still hand it to ffmpeg when the renderer fails to decode it.
        doc = await store.inspectReeviewVideo(imported.projectId, true);
        assert.equal(doc.video?.engine, "ffmpeg");
      }
      assert.ok(Math.abs((doc.video?.durationMs ?? 0) - filmMs) < 600, `${format.name}: duration ${doc.video?.durationMs} vs ${filmMs}`);
      assert.equal(doc.video?.width, format.file === "film.mpg" ? 426 : 320);
      assert.equal(doc.video?.canDecodeAudio, true);

      // No preview yet: the timeline has nothing to play.
      let state = store.reeviewState(imported.projectId);
      assert.deepEqual([state.media.engine, state.media.previewNeeded, state.media.previewReady, state.urls.video], ["ffmpeg", true, false, null]);
      const phases: number[] = [];
      doc = await store.buildReeviewPreview(imported.projectId, (progress) => phases.push(progress.fraction));
      assert.equal(phases.at(-1), 1);
      state = store.reeviewState(imported.projectId);
      assert.equal(state.media.previewReady, true);
      assert.match(state.urls.video ?? "", /^rdmedia:\/\/media\/reeview-video\/en-format-test-\d+\?k=[0-9a-f]{12}-a\d+$/);
      const previewFile = store.reeviewPlayablePath(imported.projectId)!;
      assert.equal(store.reeviewPlayableMime(previewFile), "video/mp4");
      const preview = await inspectMedia(previewFile);
      assert.equal(preview.video?.codec, "h264");
      assert.equal(preview.audio.length, 1);
      assert.equal(preview.audio[0].codec, "aac");
      assert.ok(Math.abs((preview.durationMs ?? 0) - filmMs) < 600, `${format.name}: preview ${preview.durationMs} vs ${filmMs}`);

      if (format.file === "film.avi") {
        // Stop after the first clip: what was made is kept, the rest is not cut, ffmpeg is free again.
        const stopped = await store.cutReeviewClipsWithFfmpeg(
          imported.projectId,
          draft.cards.map((card) => card.id),
          "540",
          (item) => item.stored && store.cancelReeviewFfmpeg(),
        );
        assert.deepEqual([stopped.made, stopped.cancelled, stopped.errors], [1, true, []]);
        assert.deepEqual(Object.keys(stopped.doc.clips), [draft.cards[0].id]);
      }

      // Cut: every card for the MKV (two audio tracks), two cards elsewhere.
      const cards = format.file === "film.mkv" ? draft.cards.map((card) => card.id) : draft.cards.slice(0, 2).map((card) => card.id);
      const progress: string[] = [];
      const outcome = await store.cutReeviewClipsWithFfmpeg(imported.projectId, cards, "720", (item) => item.stored && progress.push(item.stored));
      assert.deepEqual(outcome.errors, [], format.name);
      assert.equal(outcome.made, cards.length);
      assert.deepEqual(progress, cards);
      for (const cardId of cards) {
        const clip = outcome.doc.clips[cardId];
        const card = outcome.doc.draft.cards.find((item) => item.id === cardId)!;
        assert.ok(clip, `${format.name} ${cardId}`);
        assert.ok(
          Math.abs(clip.durationMs - (card.endMs - card.startMs)) < 250,
          `${format.name} ${cardId}: ${clip.durationMs} vs ${card.endMs - card.startMs}`,
        );
        assert.equal(clip.height, 240);
        const info = await inspectMedia(store.reeviewClipPath(clip.assetId)!);
        assert.equal(info.container.startsWith("mov,mp4"), true);
        assert.equal(info.video?.codec, "h264");
        assert.equal(info.video?.pixelFormat, "yuv420p");
        assert.deepEqual(
          info.audio.map((item) => [item.codec, item.channels, item.sampleRate]),
          [["aac", 2, 48000]],
        );
        if (format.file === "film.mkv") {
          // The English track (1 kHz), not the French one listed first (440 Hz).
          const hz = frequencyOf(store.reeviewClipPath(clip.assetId)!);
          assert.ok(Math.abs(hz - 1000) < 30, `${cardId}: ${hz} Hz`);
        }
      }
      made.push(format.name);

      if (format.file === "film.mkv") {
        // Choosing the other track makes the preview out of date (a new one is built for it).
        store.saveReeviewVideoProbe(imported.projectId, { audioTrackId: 1 });
        assert.equal(store.reeviewState(imported.projectId).media.previewReady, false);
        store.saveReeviewVideoProbe(imported.projectId, { audioTrackId: 2 });
        assert.equal(store.reeviewState(imported.projectId).media.previewReady, true);

        // The pack: reeview.json + one clip per card. The film never goes in.
        const archive = path.join(workspace, "archive");
        const exported = store.exportReeviewPack(imported.projectId, archive, { access: "free" });
        assert.equal(exported.clips, draft.cards.length);
        const { encryptionKeyId } = ensureStudioKeys();
        const zip = readZipStrict(decryptPack(fs.readFileSync(exported.packPath), getAesKey(encryptionKeyId)).plaintext, ZIP_MAX_TOTAL, "reeview");
        assert.deepEqual(Object.keys(zip.files).sort(), [...draft.cards.map((card) => `clip-${card.id}.mp4`), "reeview.json"].sort());
        const filmBytes = fs.readFileSync(film);
        for (const bytes of Object.values(zip.files)) assert.ok(!bytes.equals(filmBytes));
        const clipSeconds = draft.cards.reduce((sum, card) => sum + (card.endMs - card.startMs), 0) / 1000;
        assert.ok(clipSeconds < filmMs / 1000);
      }

      store.deleteReeviewProject(imported.projectId);
      assert.equal(fs.readdirSync(path.join(workspace, "reeview", "previews")).filter((name) => name.startsWith(`${movieId}-`)).length, 0);
    }
    console.log(`# cut through ffmpeg: ${made.join("; ")}`);
    for (const file of required)
      assert.ok(
        FORMATS.some((format) => format.file === file && made.includes(format.name)),
        `${file} was not tested`,
      );
  },
);
