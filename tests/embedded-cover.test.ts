import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { closeDatabase, openDatabase } from "../src/main/db";
import { findEmbeddedCover } from "../src/main/embeddedCover";
import { ffmpegBinary } from "../src/main/ffmpeg";
import { encodePng } from "../src/main/imageCodec";
import { importDraftFile } from "../src/main/import";
import { coverDimensions, hashFile, importAudio, importCover, sniffCover } from "../src/main/media";
import { readMedia, saveMedia } from "../src/main/projects";
import { applyEmbeddedCover, embeddedCoverSha } from "../src/main/songCover";
import { writeWorkCover } from "../src/main/workPack";

/**
 * 1.0.63: the cover inside the song file's metadata (ID3 APIC / PIC, M4A covr, a WAV's ID3 chunk) becomes the
 * project cover byte for byte; a cover chosen by hand is never replaced automatically; a readable copy goes beside
 * the work package.
 */
const repo = path.join(__dirname, "..");
const fixtures = path.join(repo, "contracts", "fixtures");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-embedded-cover-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");
process.env.REEDANCE_CONTRACTS_DIR = path.join(repo, "contracts");
const binary = ffmpegBinary();

function png(seed: number, width = 24, height = 24): Buffer {
  const pixels = new Uint8Array(width * height * 4).map((_, index) => (index % 4 === 3 ? 255 : (index * seed) & 0xff));
  return Buffer.from(encodePng({ width, height, data: pixels }));
}

const syncsafe = (size: number): Buffer => Buffer.from([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);

function id3(major: 2 | 3 | 4, frames: Buffer[], flags = 0): Buffer {
  const body = Buffer.concat([...frames, Buffer.alloc(16)]); // padding after the frames
  return Buffer.concat([Buffer.from("ID3", "latin1"), Buffer.from([major, 0, flags]), syncsafe(body.length), body]);
}

/** APIC body: encoding, mime, 0, type, description (+ terminator), data. */
function apicBody(picture: Buffer, type = 3, encoding = 0, mime = "image/png"): Buffer {
  const description = encoding === 1 ? Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Cover", "utf16le"), Buffer.from([0, 0])]) : Buffer.from("Cover\0", "latin1");
  return Buffer.concat([Buffer.from([encoding]), Buffer.from(`${mime}\0`, "latin1"), Buffer.from([type]), description, picture]);
}

function frame3(id: string, body: Buffer): Buffer {
  const header = Buffer.alloc(10);
  header.write(id, 0, "latin1");
  header.writeUInt32BE(body.length, 4);
  return Buffer.concat([header, body]);
}

function frame4(id: string, body: Buffer, flags = 0): Buffer {
  return Buffer.concat([Buffer.from(id, "latin1"), syncsafe(body.length), Buffer.from([(flags >> 8) & 0xff, flags & 0xff]), body]);
}

/** ID3 unsynchronisation: an `00` after every `FF`. */
function unsync(data: Buffer): Buffer {
  const out: number[] = [];
  for (const byte of data) {
    out.push(byte);
    if (byte === 0xff) out.push(0);
  }
  return Buffer.from(out);
}

const mp3Frames = Buffer.alloc(417 * 3, 0); // stands in for the audio frames after the tag

/** A JPEG-like picture full of `FF` bytes, so unsynchronisation really changes the stored bytes. */
const ffPicture = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0x00, 0xff, 0xff, 0xe1, 0x42, 0xff, 0xd9]);

function box(type: string, ...children: Buffer[]): Buffer {
  const payload = Buffer.concat(children);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  header.write(type, 4, "latin1");
  return Buffer.concat([header, payload]);
}

function m4a(picture: Buffer, kind = 14, fullMeta = true): Buffer {
  const data = box("data", Buffer.from([0, 0, 0, kind, 0, 0, 0, 0]), picture);
  const meta = box("meta", ...(fullMeta ? [Buffer.alloc(4)] : []), box("hdlr", Buffer.alloc(25)), box("ilst", box("covr", data)));
  return Buffer.concat([box("ftyp", Buffer.from("M4A \0\0\0\0M4A isom", "latin1")), box("moov", box("mvhd", Buffer.alloc(100)), box("udta", meta)), box("mdat", Buffer.alloc(64))]);
}

/** The repo's WAV fixture with an `id3 ` chunk appended (and the RIFF size fixed). */
function wavWith(tag: Buffer | null, tweak = 0): Buffer {
  const base = fs.readFileSync(path.join(fixtures, "audio.wav"));
  if (tweak) base[base.length - 2] ^= tweak;
  if (!tag) return base;
  const header = Buffer.alloc(8);
  header.write("id3 ", 0, "latin1");
  header.writeUInt32LE(tag.length, 4);
  const out = Buffer.concat([base, header, tag, Buffer.alloc(tag.length % 2)]);
  out.writeUInt32LE(out.length - 8, 4);
  return out;
}

/* ---------------------------------------------------------------- */
/* The parser                                                        */
/* ---------------------------------------------------------------- */

test("ID3v2.3 APIC: the picture bytes exactly as stored", () => {
  const picture = png(3);
  const found = findEmbeddedCover(Buffer.concat([id3(3, [frame3("TIT2", Buffer.from("\0Song", "latin1")), frame3("APIC", apicBody(picture))]), mp3Frames]), "mp3");
  assert.ok(found);
  assert.ok(found.data.equals(picture));
  assert.equal(found.declaredMime, "image/png");
  assert.equal(found.pictureType, 3);
});

test("ID3v2.4: syncsafe sizes, a UTF-16 description, data length indicator and frame unsynchronisation", () => {
  const picture = ffPicture;
  const body = apicBody(picture, 3, 1);
  assert.notEqual(unsync(body).length, body.length, "the frame really is unsynchronised");
  const stored = Buffer.concat([syncsafe(body.length), unsync(body)]);
  const found = findEmbeddedCover(Buffer.concat([id3(4, [frame4("APIC", stored, 0x0003)]), mp3Frames]), "mp3");
  assert.ok(found);
  assert.ok(found.data.equals(picture));
});

test("ID3v2.3 with tag-wide unsynchronisation", () => {
  const picture = ffPicture;
  const tag = id3(3, [frame3("APIC", apicBody(picture))]);
  const synced = Buffer.concat([tag.subarray(0, 10), unsync(tag.subarray(10))]);
  assert.ok(synced.length > tag.length, "the tag really is unsynchronised");
  synced[5] = 0x80;
  synced.set(syncsafe(synced.length - 10), 6);
  const found = findEmbeddedCover(Buffer.concat([synced, mp3Frames]), "mp3");
  assert.ok(found);
  assert.ok(found.data.equals(picture));
});

test("ID3v2.2 PIC", () => {
  const picture = png(9);
  const body = Buffer.concat([Buffer.from([0]), Buffer.from("PNG", "latin1"), Buffer.from([3]), Buffer.from("\0", "latin1"), picture]);
  const header = Buffer.alloc(6);
  header.write("PIC", 0, "latin1");
  header.writeUIntBE(body.length, 3, 3);
  const found = findEmbeddedCover(Buffer.concat([id3(2, [Buffer.concat([header, body])]), mp3Frames]), "mp3");
  assert.ok(found);
  assert.ok(found.data.equals(picture));
});

test("several pictures: the front cover wins over the first one", () => {
  const back = png(11);
  const front = png(13);
  const found = findEmbeddedCover(Buffer.concat([id3(3, [frame3("APIC", apicBody(back, 4)), frame3("APIC", apicBody(front, 3))]), mp3Frames]), "mp3");
  assert.ok(found?.data.equals(front));
});

test("M4A covr, with an ISO and a QuickTime meta box", () => {
  const picture = png(15);
  assert.ok(findEmbeddedCover(m4a(picture), "m4a")?.data.equals(picture));
  assert.ok(findEmbeddedCover(m4a(picture, 14, false), "m4a")?.data.equals(picture));
  assert.equal(findEmbeddedCover(m4a(picture, 13), "m4a")?.declaredMime, "image/jpeg");
});

test("WAV: an ID3 chunk", () => {
  const picture = png(17);
  assert.ok(findEmbeddedCover(wavWith(id3(3, [frame3("APIC", apicBody(picture))])), "wav")?.data.equals(picture));
  assert.equal(findEmbeddedCover(wavWith(null), "wav"), null);
});

test("no tag, a broken tag or an encrypted frame: no cover, never an exception", () => {
  assert.equal(findEmbeddedCover(mp3Frames, "mp3"), null);
  const tag = id3(3, [frame3("APIC", apicBody(png(19)))]);
  assert.equal(findEmbeddedCover(tag.subarray(0, 30), "mp3"), null, "cut in the middle of the frame");
  const encrypted = Buffer.from(tag);
  encrypted[10 + 9] = 0x40; // v2.3 frame flag: encryption
  assert.equal(findEmbeddedCover(encrypted, "mp3"), null);
  assert.equal(findEmbeddedCover(Buffer.from("ftyp garbage that is not a box tree"), "m4a"), null);
  assert.equal(findEmbeddedCover(Buffer.alloc(3), "wav"), null);
});

test(
  "files written by ffmpeg: MP3 (ID3v2.3 APIC) and M4A (covr, PNG and JPEG)",
  { skip: binary ? false : "no ffmpeg binary (set REEDANCE_FFMPEG)", timeout: 60_000 },
  () => {
    const dir = fs.mkdtempSync(path.join(workspace, "ffmpeg-"));
    const cover = path.join(dir, "cover.png");
    fs.writeFileSync(cover, png(31, 64, 48));
    const run = (...args: string[]): void => void execFileSync(binary!, ["-v", "error", "-y", ...args], { stdio: "pipe" });
    const mp3 = path.join(dir, "song.mp3");
    const m4aPng = path.join(dir, "song.m4a");
    const m4aJpg = path.join(dir, "song-jpg.m4a");
    run("-f", "lavfi", "-i", "sine=d=1", "-i", cover, "-map", "0:a", "-map", "1:v", "-c:a", "libmp3lame", "-c:v", "copy", "-id3v2_version", "3", "-metadata:s:v", "comment=Cover (front)", mp3);
    run("-f", "lavfi", "-i", "sine=d=1", "-i", cover, "-map", "0:a", "-map", "1:v", "-c:a", "aac", "-c:v", "copy", "-disposition:v", "attached_pic", m4aPng);
    run("-f", "lavfi", "-i", "sine=d=1", "-i", cover, "-map", "0:a", "-map", "1:v", "-c:a", "aac", "-c:v", "mjpeg", "-disposition:v", "attached_pic", m4aJpg);
    const original = fs.readFileSync(cover);
    assert.ok(findEmbeddedCover(fs.readFileSync(mp3), "mp3")?.data.equals(original), "MP3: the PNG byte for byte");
    assert.ok(findEmbeddedCover(fs.readFileSync(m4aPng), "m4a")?.data.equals(original), "M4A: the PNG byte for byte");
    const jpeg = findEmbeddedCover(fs.readFileSync(m4aJpg), "m4a");
    assert.equal(jpeg?.declaredMime, "image/jpeg");
    assert.equal(sniffCover(jpeg!.data), "jpg");
    assert.deepEqual(coverDimensions(jpeg!.data), { width: 64, height: 48 });
  },
);

/* ---------------------------------------------------------------- */
/* The project cover                                                 */
/* ---------------------------------------------------------------- */

let projectId = "";
const write = (name: string, bytes: Buffer): string => {
  const file = path.join(workspace, name);
  fs.writeFileSync(file, bytes);
  return file;
};
const artA = png(21, 40, 40);
const artB = png(23, 32, 32);
const audioA = (): string => write("song-a.wav", wavWith(id3(3, [frame3("APIC", apicBody(artA))]), 0x01));
const audioB = (): string => write("song-b.wav", wavWith(id3(3, [frame3("APIC", apicBody(artB))]), 0x02));
const plain = (): string => write("song-plain.wav", wavWith(null, 0x03));

/** What the audio import handler does (src/main/ipc.ts mediaSelectAudio). */
function importSong(file: string): ReturnType<typeof applyEmbeddedCover>["report"] {
  const previous = readMedia(projectId)?.media ?? null;
  const previousSha = embeddedCoverSha(previous);
  const { media } = importAudio(projectId, file, previous);
  const { media: next, report } = applyEmbeddedCover(projectId, media, { previousSha });
  saveMedia(projectId, next.durationMs > 0 ? next : { ...next, durationMs: 4000 }, true);
  return report;
}

before(async () => {
  await openDatabase();
  projectId = importDraftFile(path.join(fixtures, "quiet-step.rddraft.json")).projectId;
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

test("audio import with no cover yet: the file's picture becomes the cover, byte for byte", () => {
  const report = importSong(audioA());
  assert.equal(report.status, "applied");
  assert.equal(report.extension, "png");
  assert.equal(report.width, 40);
  const media = readMedia(projectId)!.media;
  assert.equal(media.coverSha256, hashFile(artA));
  assert.equal(media.coverExtension, "png");
  assert.ok(fs.readFileSync(media.coverPath!).equals(artA));
});

test("another song file: a cover that came from the previous file follows the new file", () => {
  const report = importSong(audioB());
  assert.equal(report.status, "applied");
  assert.equal(readMedia(projectId)!.media.coverSha256, hashFile(artB));
});

test("a file without a picture keeps the cover and says it came from the previous file", () => {
  const report = importSong(plain());
  assert.equal(report.status, "none");
  assert.equal(report.stale, true);
  assert.equal(readMedia(projectId)!.media.coverSha256, hashFile(artB), "nothing is removed");
});

test("a cover chosen by hand is never replaced automatically; «کاور از فایل آهنگ» takes the picture", () => {
  const chosen = png(25);
  const current = readMedia(projectId)!.media;
  saveMedia(projectId, importCover(projectId, write("chosen.png", chosen), current), false);
  const report = importSong(audioA());
  assert.equal(report.status, "kept");
  assert.equal(readMedia(projectId)!.media.coverSha256, hashFile(chosen));

  const forced = applyEmbeddedCover(projectId, readMedia(projectId)!.media, { force: true });
  assert.equal(forced.report.status, "applied");
  saveMedia(projectId, forced.media, false);
  assert.equal(readMedia(projectId)!.media.coverSha256, hashFile(artA));
  assert.equal(applyEmbeddedCover(projectId, readMedia(projectId)!.media, { force: true }).report.status, "same");
});

test("a picture the app cannot ship (BMP) is reported, the audio still imports", () => {
  const bmp = Buffer.concat([Buffer.from("BM", "latin1"), Buffer.alloc(60, 7)]);
  const file = write("song-bmp.wav", wavWith(id3(3, [frame3("APIC", apicBody(bmp, 3, 0, "image/bmp"))]), 0x04));
  const report = importSong(file);
  assert.equal(report.status, "unusable");
  assert.match(report.reason ?? "", /JPG, PNG or WEBP/);
  assert.match(report.reason ?? "", /image\/bmp/);
  assert.equal(readMedia(projectId)!.media.sourceName, "song-bmp.wav", "the audio is imported");
});

test("work package: a readable cover beside the .rdwork; a stale one with another extension goes", () => {
  const target = path.join(workspace, "out", "quiet-step-en-2026-11-25-1200.rdwork");
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const stale = target.replace(/\.rdwork$/, ".cover.jpg");
  fs.writeFileSync(stale, "old");
  const written = writeWorkCover(projectId, target);
  assert.equal(written, target.replace(/\.rdwork$/, ".cover.png"));
  const media = readMedia(projectId)!.media;
  assert.ok(fs.readFileSync(written!).equals(fs.readFileSync(media.coverPath!)));
  assert.equal(fs.existsSync(stale), false);
});
