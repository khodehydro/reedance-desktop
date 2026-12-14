/**
 * `.rdwork` container format 2 (1.0.57): X-Wing sealed, Ed25519 signed,
 * segmented AES-256-GCM. Plus the operator identity (DPAPI-protected seeds)
 * and the identity card.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after, before } from "node:test";
import { formatFingerprint } from "../src/shared/work";
import { closeDatabase, getSetting, openDatabase } from "../src/main/db";
import { generateKeyPair, inspectWork2, keyPairFromSeeds, openWork2, sealWork2, workFingerprint, NOT_FOR_YOU } from "../src/main/workSeal";
import {
  buildIdentityCard,
  operatorIdentity,
  parseIdentityCard,
  setIdentityCodec,
  studioFingerprint,
  studioKeyPair,
  studioReader,
} from "../src/main/workIdentity";
import { STUDIO_WORK_BOX_SEED_HEX, STUDIO_WORK_SIGN_SEED_HEX } from "../src/main/workStudioKey";
import { STUDIO_WORK_BOX_PUBLIC, STUDIO_WORK_SIGN_PUBLIC } from "../src/main/workStudioPublic";

const repo = path.join(__dirname, "..");
const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "reedance-seal-test-"));
process.env.REEDANCE_STUDIO_ROOT = workspace;
process.env.REEDANCE_SQL_WASM_DIR = path.join(repo, "node_modules", "sql.js", "dist");

before(async () => {
  await openDatabase();
});

after(() => {
  closeDatabase();
  fs.rmSync(workspace, { recursive: true, force: true });
});

const MAX = 1024 * 1024 * 1024;
const operator = generateKeyPair("operator");
const other = generateKeyPair("operator");
const studio = studioKeyPair();
const reader = (pair: typeof operator) => ({ boxPub: pair.boxPub, fingerprint: pair.fingerprint });

function plain(size: number): Buffer {
  return crypto.randomBytes(size);
}

test("the embedded studio key matches its public halves; the secret is not in the public file", () => {
  assert.equal(studio.fingerprint, studioFingerprint());
  assert.equal(studio.signPub.toString("base64"), STUDIO_WORK_SIGN_PUBLIC);
  assert.equal(studio.boxPub.toString("base64"), STUDIO_WORK_BOX_PUBLIC.replace(/\s+/g, ""));
  const publicFile = fs.readFileSync(path.join(repo, "src/main/workStudioPublic.ts"), "utf8");
  assert.ok(!publicFile.includes(STUDIO_WORK_BOX_SEED_HEX) && !publicFile.includes(STUDIO_WORK_SIGN_SEED_HEX));
  assert.match(formatFingerprint(studio.fingerprint), /^([0-9A-F]{4}-){7}[0-9A-F]{4}$/);
});

test("a multi-segment package round-trips for each reader and only for them", () => {
  const data = plain(5000);
  const file = sealWork2({ plain: data, signer: operator, readers: [studioReader(), reader(operator)], segment: 1024 });
  assert.equal(file.subarray(0, 8).toString("latin1"), "RDWORK2\0");
  const envelope = inspectWork2(file, MAX);
  assert.equal(envelope.signer.fingerprint, operator.fingerprint);
  assert.equal(envelope.header.recipients.length, 2);
  assert.ok(openWork2(file, envelope, [studio]).equals(data), "the studio opens it");
  assert.ok(openWork2(file, envelope, [operator]).equals(data), "the maker opens it");
  assert.throws(
    () => openWork2(file, envelope, [other]),
    (error: Error) => error.message === NOT_FOR_YOU,
  );
  assert.ok(!file.includes(data.subarray(0, 64)), "no plaintext in the file");
});

test("empty and exact-multiple payloads work", () => {
  for (const size of [0, 1024, 2048]) {
    const data = plain(size);
    const file = sealWork2({ plain: data, signer: studio, readers: [reader(operator)], segment: 1024 });
    assert.ok(openWork2(file, inspectWork2(file, MAX), [operator]).equals(data), `size ${size}`);
  }
});

test("any changed byte, a cut, a swapped segment or a re-signed header is refused", () => {
  const data = plain(4096);
  const file = sealWork2({ plain: data, signer: operator, readers: [studioReader()], segment: 1024 });
  for (const at of [3, 14, 40, file.length - 2000, file.length - 70, file.length - 1]) {
    const changed = Buffer.from(file);
    changed[at] = (changed[at] as number) ^ 1;
    assert.throws(() => openWork2(changed, inspectWork2(changed, MAX), [studio]), /damaged|truncated|invalid|newer|unknown|not a format-2/, `byte ${at}`);
  }
  assert.throws(() => inspectWork2(file.subarray(0, file.length - 1), MAX), /truncated/);
  assert.throws(() => inspectWork2(Buffer.concat([file, Buffer.from([0])]), MAX), /truncated/);

  // An attacker who re-signs with their own key cannot reuse the studio-sealed payload under a new header.
  const headerLen = file.readUInt32BE(8);
  const header = JSON.parse(file.subarray(12, 12 + headerLen).toString("utf8")) as Record<string, unknown>;
  const forgedHeader = Buffer.from(
    JSON.stringify({ ...header, signer: { kind: "operator", signPub: other.signPub.toString("base64"), boxPub: other.boxPub.toString("base64") } }),
  );
  const lead = Buffer.alloc(12);
  Buffer.from("RDWORK2\0", "latin1").copy(lead);
  lead.writeUInt32BE(forgedHeader.length, 8);
  const body = file.subarray(12 + headerLen, file.length - 64);
  const digest = crypto.createHash("sha256").update(Buffer.from("reedance-work/2/sig\0")).update(lead).update(forgedHeader).update(body).digest();
  const signature = crypto.sign(
    null,
    digest,
    crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), other.signSeed]), format: "der", type: "pkcs8" }),
  );
  const forged = Buffer.concat([lead, forgedHeader, body, signature]);
  const envelope = inspectWork2(forged, MAX);
  assert.equal(envelope.signer.fingerprint, other.fingerprint, "the signature itself is valid");
  assert.throws(() => openWork2(forged, envelope, [studio]), /damaged/, "but the payload is bound to the original header");

  // Even the maker cannot reorder segments: each one is bound to its position.
  const seg = 1024 + 16;
  const swapped = Buffer.concat([body.subarray(seg, 2 * seg), body.subarray(0, seg), body.subarray(2 * seg)]);
  const original = file.subarray(0, 12 + headerLen);
  const swapDigest = crypto.createHash("sha256").update(Buffer.from("reedance-work/2/sig\0")).update(original).update(swapped).digest();
  const swapSig = crypto.sign(
    null,
    swapDigest,
    crypto.createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), operator.signSeed]), format: "der", type: "pkcs8" }),
  );
  const reordered = Buffer.concat([original, swapped, swapSig]);
  assert.throws(() => openWork2(reordered, inspectWork2(reordered, MAX), [studio]), /damaged/);
});

test("the header refuses unknown suites, versions and oversize claims", () => {
  const file = sealWork2({ plain: plain(10), signer: operator, readers: [studioReader()] });
  const headerLen = file.readUInt32BE(8);
  const header = JSON.parse(file.subarray(12, 12 + headerLen).toString("utf8")) as Record<string, unknown>;
  const rebuild = (next: Record<string, unknown>): Buffer => {
    const bytes = Buffer.from(JSON.stringify(next));
    const lead = Buffer.alloc(12);
    Buffer.from("RDWORK2\0", "latin1").copy(lead);
    lead.writeUInt32BE(bytes.length, 8);
    return Buffer.concat([lead, bytes, file.subarray(12 + headerLen)]);
  };
  assert.throws(() => inspectWork2(rebuild({ ...header, v: 3 }), MAX), /newer/);
  assert.throws(() => inspectWork2(rebuild({ ...header, suite: "rot13" }), MAX), /unknown encryption suite/);
  assert.throws(() => inspectWork2(rebuild({ ...header, plainBytes: MAX + 1 }), MAX), /1 GiB/);
  assert.throws(() => inspectWork2(rebuild({ ...header, recipients: [] }), MAX), /recipients/);
});

test("seeds give the same key pair; the fingerprint covers both keys", () => {
  const again = keyPairFromSeeds("operator", operator.signSeed, operator.boxSeed);
  assert.equal(again.fingerprint, operator.fingerprint);
  assert.notEqual(workFingerprint(operator.signPub, other.boxPub), operator.fingerprint);
});

test("the operator identity is stored encrypted and comes back the same", () => {
  const xor = (bytes: Buffer): Buffer => Buffer.from(bytes.map((byte) => byte ^ 0x5a));
  setIdentityCodec({ available: () => true, encrypt: (text) => xor(Buffer.from(text, "utf8")), decrypt: (bytes) => xor(bytes).toString("utf8") });
  const first = operatorIdentity();
  assert.equal(first.protected, true);
  const stored = getSetting("work.identity") ?? "";
  assert.ok(stored && !stored.includes(first.pair.signSeed.toString("hex")), "the seed is not stored in clear");
  setIdentityCodec({ available: () => true, encrypt: (text) => xor(Buffer.from(text, "utf8")), decrypt: (bytes) => xor(bytes).toString("utf8") });
  assert.equal(operatorIdentity().pair.fingerprint, first.pair.fingerprint, "reloaded from the database");
  setIdentityCodec({
    available: () => true,
    encrypt: () => Buffer.alloc(0),
    decrypt: () => {
      throw new Error("DPAPI says no");
    },
  });
  assert.throws(() => operatorIdentity(), /cannot unlock/);
});

test("an identity card verifies and any edit breaks it", () => {
  const card = buildIdentityCard("  Sara   Ahmadi ", new Date("2026-11-25T10:00:00Z"), operator);
  assert.equal(card.name, "Sara Ahmadi");
  assert.equal(card.fingerprint, operator.fingerprint);
  assert.deepEqual(parseIdentityCard(JSON.parse(JSON.stringify(card))), card);
  assert.throws(() => parseIdentityCard({ ...card, name: "Ali" }), /signature/);
  assert.throws(() => parseIdentityCard({ ...card, boxPub: other.boxPub.toString("base64") }), /fingerprint/);
  assert.throws(() => parseIdentityCard({ ...card, format: "x" }), /format/);
  assert.throws(() => buildIdentityCard("Owner", new Date(), studio), /only an operator/);
});
