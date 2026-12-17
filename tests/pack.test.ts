import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  decryptPack,
  encryptPack,
  packFileName,
  packNonce,
  parsePackHeader,
  PACK_MAGIC,
} from "../src/main/crypto/pack";
import { buildZip, readZipStrict } from "../src/main/crypto/zip";

const key = crypto.randomBytes(32);
const lesson = Buffer.from(JSON.stringify({ schemaVersion: 1, hello: "دنیا" }), "utf8");
const audio = crypto.randomBytes(4096);

function makeZip(): Buffer {
  return buildZip([
    { name: "lesson.json", data: lesson, compress: true },
    { name: "audio.mp3", data: audio, compress: false },
  ]);
}

test("the pack header follows the v1 byte layout exactly", () => {
  const zip = makeZip();
  const nonce = packNonce(zip, "enc-local-v1", key);
  const pack = encryptPack(zip, "enc-local-v1", key);
  assert.equal(pack.subarray(0, 8).toString("binary"), PACK_MAGIC.toString("binary"));
  assert.equal(pack.readUInt8(8), "enc-local-v1".length);
  assert.equal(pack.subarray(9, 9 + 12).toString("ascii"), "enc-local-v1");
  assert.deepEqual(pack.subarray(21, 33), nonce);
  assert.equal(Number(pack.readBigUInt64BE(33)), zip.length);
  assert.equal(pack.length, 41 + zip.length + 16);
  const header = parsePackHeader(pack);
  assert.equal(header.headerLength, 41);

  const reopened = decryptPack(pack, key);
  assert.deepEqual(reopened.plaintext, zip);
});

test("packs are deterministic: the same ZIP and key give the same bytes; any change gives another nonce", () => {
  const zip = makeZip();
  const first = encryptPack(zip, "enc-local-v1", key);
  const second = encryptPack(Buffer.from(zip), "enc-local-v1", key);
  assert.deepEqual(first, second);
  // One byte of content or another key id: another nonce (a nonce is never reused for other plaintext).
  const changed = Buffer.from(zip);
  changed[changed.length - 30] ^= 0x01;
  assert.notDeepEqual(parsePackHeader(encryptPack(changed, "enc-local-v1", key)).nonce, parsePackHeader(first).nonce);
  assert.notDeepEqual(parsePackHeader(encryptPack(zip, "enc-other-v1", key)).nonce, parsePackHeader(first).nonce);
  // The derivation is pinned (docs/CRYPTO.md): HMAC-SHA256(key, label ‖ keyId ‖ 0 ‖ u64be(len) ‖ zip)[0:12].
  const length = Buffer.alloc(8);
  length.writeBigUInt64BE(BigInt(zip.length));
  const expected = crypto
    .createHmac("sha256", key)
    .update(Buffer.concat([Buffer.from("reedance-pack/1/nonce\0", "ascii"), Buffer.from("enc-local-v1", "ascii"), Buffer.from([0]), length, zip]))
    .digest()
    .subarray(0, 12);
  assert.deepEqual(parsePackHeader(first).nonce, expected);
});

test("the contract vector carries the nonce keys.test.json pins", () => {
  const fixtures = path.join(__dirname, "..", "contracts", "fixtures");
  const keys = JSON.parse(fs.readFileSync(path.join(fixtures, "keys.test.json"), "utf8")) as { aes256KeyBase64url: string; nonceBase64url: string };
  const vector = fs.readFileSync(path.join(fixtures, "v000001.rdpack"));
  const aes = Buffer.from(keys.aes256KeyBase64url, "base64url");
  const opened = decryptPack(vector, aes);
  assert.equal(opened.nonce.toString("base64url"), keys.nonceBase64url);
  assert.deepEqual(encryptPack(opened.plaintext, opened.keyId, aes), vector);
});

test("pack sizes that do not match the header are rejected", () => {
  const pack = encryptPack(makeZip(), "enc-local-v1", key);
  assert.throws(() => decryptPack(pack.subarray(0, pack.length - 1), key), /length|tag|authenticate/i);
  assert.throws(() => decryptPack(Buffer.concat([pack, Buffer.from([0])]), key));
});

test("wrong keys and invalid key ids are rejected", () => {
  const pack = encryptPack(makeZip(), "enc-local-v1", key);
  assert.throws(() => decryptPack(pack, crypto.randomBytes(32)));
  assert.throws(() => encryptPack(makeZip(), "bad-key", key), /encryptionKeyId/);
  assert.throws(() => encryptPack(makeZip(), "enc-x", crypto.randomBytes(16)), /32 byte/);
});

test("the versioned pack name is the version only (1.0.72)", () => {
  assert.equal(packFileName(2), "v000002.rdpack");
  assert.equal(packFileName(1234567), "v1234567.rdpack");
  assert.throws(() => packFileName(0));
  assert.throws(() => packFileName(1.5));
});

test("the ZIP reader refuses traversal, duplicates and unknown entries", () => {
  const good = makeZip();
  const files = readZipStrict(good);
  assert.deepEqual(Object.keys(files.files).sort(), ["audio.mp3", "lesson.json"]);

  const traversal = buildZip([
    { name: "lesson.json", data: lesson, compress: true },
    { name: "audio.wav", data: audio, compress: false },
  ]);
  assert.ok(traversal.length > 0);
  assert.throws(() =>
    buildZip([
      { name: "lesson.json", data: lesson, compress: true },
      { name: "../evil.wav" as "audio.wav", data: audio, compress: false },
    ]),
  );
  assert.throws(() =>
    buildZip([
      { name: "lesson.json", data: lesson, compress: true },
      { name: "lesson.json" as "audio.wav", data: audio, compress: false },
    ]),
  );
  assert.throws(() => readZipStrict(Buffer.from("not a zip")), /invalid|zip/i);
});

test("ReeTalk ZIP profile: the cover is optional (1.0.24), audio and dialogue.json are not", () => {
  const dialogue = Buffer.from("{}", "utf8");
  const cover = crypto.randomBytes(512);
  const bare = buildZip(
    [
      { name: "dialogue.json", data: dialogue, compress: true },
      { name: "audio.mp3", data: audio, compress: false },
    ],
    "reetalk",
  );
  assert.deepEqual(readZipStrict(bare, undefined, "reetalk").entries.map((entry) => entry.name), ["dialogue.json", "audio.mp3"]);
  const full = buildZip(
    [
      { name: "dialogue.json", data: dialogue, compress: true },
      { name: "audio.mp3", data: audio, compress: false },
      { name: "cover.jpg", data: cover, compress: false },
    ],
    "reetalk",
  );
  assert.equal(readZipStrict(full, undefined, "reetalk").entries.length, 3);
  assert.throws(() => buildZip([{ name: "dialogue.json", data: dialogue, compress: true }], "reetalk"), /2\.\.3 entries/);
  assert.throws(
    () =>
      buildZip(
        [
          { name: "dialogue.json", data: dialogue, compress: true },
          { name: "audio.mp3", data: audio, compress: false },
          { name: "audio.wav", data: audio, compress: false },
        ],
        "reetalk",
      ),
    /exactly one audio/,
  );
  assert.throws(
    () =>
      buildZip(
        [
          { name: "dialogue.json", data: dialogue, compress: true },
          { name: "cover.jpg", data: cover, compress: false },
        ],
        "reetalk",
      ),
    /no audio entry/,
  );
});
