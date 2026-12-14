import crypto from "node:crypto";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";

/**
 * `.rdwork` container, format 2 (1.0.57): sealed to its readers, signed by its maker.
 *
 *   magic      "RDWORK2\0"                                         8 bytes
 *   headerLen  uint32 big-endian (≤ 64 KiB)                        4 bytes
 *   header     UTF-8 JSON (WorkEnvelopeHeader)                     headerLen bytes
 *   payload    the ZIP in segments of `segment` bytes, each         plain + 16 per segment
 *              AES-256-GCM sealed on its own (STREAM construction)
 *   signature  Ed25519 by `header.signer.signPub` over             64 bytes
 *              SHA-256("reedance-work/2/sig\0" ‖ every byte before it)
 *
 * Key handling:
 *  - a fresh random 32-byte content key K per package;
 *  - per reader: X-Wing (ML-KEM-768 + X25519 hybrid KEM, post-quantum) gives a
 *    shared secret ss and its ciphertext `enc`; KEK = HKDF-SHA256(ss, salt =
 *    packageId, info = "reedance-work/2/wrap" ‖ reader fingerprint); K is
 *    sealed with AES-256-GCM under KEK (nonce 0, aad = packageId ‖ kid);
 *  - payload key = HKDF-SHA256(K, salt = packageId, info = "reedance-work/2/payload");
 *  - segment i: nonce = noncePrefix(7) ‖ uint32 BE i ‖ last?1:0, aad =
 *    SHA-256(magic ‖ headerLen ‖ header). A reordered, dropped, repeated or
 *    cut-off segment fails, and so does any change to the header.
 *
 * The signature is checked BEFORE any decryption; a reader opens only the
 * stanza addressed to one of its own keys. Nothing here knows about songs.
 */

export const WORK2_MAGIC = Buffer.from("RDWORK2\0", "ascii");
export const WORK2_SUITE = "xwing-mlkem768-x25519+hkdf-sha256+aes-256-gcm-stream+ed25519";
const HEADER_MAX = 64 * 1024;
const SIG_BYTES = 64;
const TAG_BYTES = 16;
const DEFAULT_SEGMENT = 1024 * 1024;
const MAX_RECIPIENTS = 8;
const ID_DOMAIN = Buffer.from("reedance-id/1\0", "ascii");
const SIG_DOMAIN = Buffer.from("reedance-work/2/sig\0", "ascii");
const WRAP_INFO = Buffer.from("reedance-work/2/wrap", "ascii");
const PAYLOAD_INFO = Buffer.from("reedance-work/2/payload", "ascii");
const ED25519_PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");
export const XWING_PUBLIC_BYTES = 1216;
const XWING_ENC_BYTES = 1120;

export type WorkSignerKind = "studio" | "operator";

/** A key pair that can sign packages and open packages addressed to it. */
export interface WorkKeyPair {
  kind: WorkSignerKind;
  signSeed: Buffer;
  boxSeed: Buffer;
  signPub: Buffer;
  boxPub: Buffer;
  fingerprint: string;
}

/** Someone a package can be addressed to. */
export interface WorkReader {
  boxPub: Buffer;
  fingerprint: string;
}

export interface WorkEnvelopeHeader {
  v: 2;
  suite: typeof WORK2_SUITE;
  packageId: string;
  createdAt: string;
  segment: number;
  plainBytes: number;
  noncePrefix: string;
  signer: { kind: WorkSignerKind; signPub: string; boxPub: string };
  recipients: { kid: string; enc: string; wrap: string }[];
  /**
   * 1.0.58: which part of Reedance the package is for (`section` song /
   * reeview / reetalk, `type` of payload), signed with the rest of the header
   * and readable before decryption. Absent in older packages (songs).
   */
  content?: { section: string; type: string };
}

/** What a verified (not yet decrypted) package says about itself. */
export interface WorkEnvelope {
  header: WorkEnvelopeHeader;
  signer: { kind: WorkSignerKind; signPub: Buffer; boxPub: Buffer; fingerprint: string };
  /** Start / end of the payload inside the file. */
  payload: [number, number];
  headerHash: Buffer;
}

function fail(message: string): never {
  throw new Error(message);
}

const DAMAGED = "work package was changed or damaged after it was made / بستهٔ کار بعد از ساخته شدن تغییر کرده یا خراب شده است";
const TRUNCATED = "work package is truncated or damaged / بستهٔ کار ناقص یا خراب است";

/** SHA-256 over both public keys: the identity everyone compares. */
export function workFingerprint(signPub: Buffer, boxPub: Buffer): string {
  return crypto.createHash("sha256").update(ID_DOMAIN).update(signPub).update(boxPub).digest("hex");
}

export function ed25519Public(seed: Buffer): Buffer {
  const der = crypto.createPublicKey(ed25519Private(seed)).export({ format: "der", type: "spki" });
  return Buffer.from(der.subarray(der.length - 32));
}

function ed25519Private(seed: Buffer): crypto.KeyObject {
  if (seed.length !== 32) fail("signing seed must be 32 bytes");
  return crypto.createPrivateKey({ key: Buffer.concat([ED25519_PKCS8, seed]), format: "der", type: "pkcs8" });
}

function ed25519PublicKey(raw: Buffer): crypto.KeyObject {
  return crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI, raw]), format: "der", type: "spki" });
}

export function signDetached(seed: Buffer, message: Buffer): Buffer {
  return crypto.sign(null, message, ed25519Private(seed));
}

export function verifyDetached(signPub: Buffer, message: Buffer, signature: Buffer): boolean {
  if (signPub.length !== 32 || signature.length !== SIG_BYTES) return false;
  try {
    return crypto.verify(null, message, ed25519PublicKey(signPub), signature);
  } catch {
    return false;
  }
}

export function keyPairFromSeeds(kind: WorkSignerKind, signSeed: Buffer, boxSeed: Buffer): WorkKeyPair {
  if (boxSeed.length !== 32) fail("box seed must be 32 bytes");
  const signPub = ed25519Public(signSeed);
  const boxPub = Buffer.from(ml_kem768_x25519.getPublicKey(new Uint8Array(boxSeed)));
  return { kind, signSeed, boxSeed, signPub, boxPub, fingerprint: workFingerprint(signPub, boxPub) };
}

export function generateKeyPair(kind: WorkSignerKind): WorkKeyPair {
  return keyPairFromSeeds(kind, crypto.randomBytes(32), crypto.randomBytes(32));
}

function hkdf(ikm: Buffer | Uint8Array, salt: Buffer, info: Buffer): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, 32));
}

function kidOf(fingerprint: string): string {
  return fingerprint.slice(0, 16);
}

function segmentNonce(prefix: Buffer, index: number, last: boolean): Buffer {
  const nonce = Buffer.alloc(12);
  prefix.copy(nonce, 0);
  nonce.writeUInt32BE(index, 7);
  nonce[11] = last ? 1 : 0;
  return nonce;
}

function segmentCount(plainBytes: number, segment: number): number {
  return Math.max(1, Math.ceil(plainBytes / segment));
}

export interface SealInput {
  plain: Buffer;
  signer: WorkKeyPair;
  readers: WorkReader[];
  /** 32 hex characters; random when omitted. */
  packageId?: string;
  createdAt?: string;
  /** Test hook: smaller segments. */
  segment?: number;
  /** Section and payload type for the header (1.0.58). */
  content?: { section: string; type: string };
}

/** Encrypt `plain` to every reader and sign the result. */
export function sealWork2(input: SealInput): Buffer {
  const readers = new Map<string, WorkReader>();
  for (const reader of input.readers) readers.set(reader.fingerprint, reader);
  if (readers.size === 0) fail("a work package needs at least one reader");
  if (readers.size > MAX_RECIPIENTS) fail(`a work package has at most ${MAX_RECIPIENTS} readers`);
  const segment = input.segment ?? DEFAULT_SEGMENT;
  if (!Number.isInteger(segment) || segment < 1024 || segment > 16 * 1024 * 1024) fail("segment size is invalid");
  const packageId = input.packageId ?? crypto.randomBytes(16).toString("hex");
  if (!/^[a-f0-9]{32}$/.test(packageId)) fail("packageId must be 32 hex characters");
  const salt = Buffer.from(packageId, "hex");
  const contentKey = crypto.randomBytes(32);
  const noncePrefix = crypto.randomBytes(7);

  const recipients = [...readers.values()].map((reader) => {
    if (reader.boxPub.length !== XWING_PUBLIC_BYTES) fail("a reader's public key is not an X-Wing key");
    const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(new Uint8Array(reader.boxPub));
    const kid = kidOf(reader.fingerprint);
    const kek = hkdf(sharedSecret, salt, Buffer.concat([WRAP_INFO, Buffer.from(reader.fingerprint, "hex")]));
    const cipher = crypto.createCipheriv("aes-256-gcm", kek, Buffer.alloc(12));
    cipher.setAAD(Buffer.concat([salt, Buffer.from(kid, "ascii")]));
    const wrap = Buffer.concat([cipher.update(contentKey), cipher.final(), cipher.getAuthTag()]);
    return { kid, enc: Buffer.from(cipherText).toString("base64"), wrap: wrap.toString("base64") };
  });

  const header: WorkEnvelopeHeader = {
    v: 2,
    suite: WORK2_SUITE,
    packageId,
    createdAt: input.createdAt ?? new Date().toISOString(),
    segment,
    plainBytes: input.plain.length,
    noncePrefix: noncePrefix.toString("hex"),
    signer: { kind: input.signer.kind, signPub: input.signer.signPub.toString("base64"), boxPub: input.signer.boxPub.toString("base64") },
    recipients,
    ...(input.content ? { content: { section: input.content.section, type: input.content.type } } : {}),
  };
  const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
  if (headerBytes.length > HEADER_MAX) fail("work package header is too large");
  const lead = Buffer.alloc(WORK2_MAGIC.length + 4);
  WORK2_MAGIC.copy(lead, 0);
  lead.writeUInt32BE(headerBytes.length, WORK2_MAGIC.length);
  const headerHash = crypto.createHash("sha256").update(lead).update(headerBytes).digest();

  const payloadKey = hkdf(contentKey, salt, PAYLOAD_INFO);
  const count = segmentCount(input.plain.length, segment);
  const parts: Buffer[] = [lead, headerBytes];
  const digest = crypto.createHash("sha256").update(SIG_DOMAIN).update(lead).update(headerBytes);
  for (let index = 0; index < count; index += 1) {
    const chunk = input.plain.subarray(index * segment, Math.min(input.plain.length, (index + 1) * segment));
    const cipher = crypto.createCipheriv("aes-256-gcm", payloadKey, segmentNonce(noncePrefix, index, index === count - 1));
    cipher.setAAD(headerHash);
    const sealed = Buffer.concat([cipher.update(chunk), cipher.final(), cipher.getAuthTag()]);
    digest.update(sealed);
    parts.push(sealed);
  }
  parts.push(signDetached(input.signer.signSeed, digest.digest()));
  contentKey.fill(0);
  payloadKey.fill(0);
  return Buffer.concat(parts);
}

export function isWork2(file: Buffer): boolean {
  return file.length >= WORK2_MAGIC.length && file.subarray(0, WORK2_MAGIC.length).equals(WORK2_MAGIC);
}

function b64(value: unknown, name: string, bytes?: number): Buffer {
  if (typeof value !== "string" || value.length > 4096 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) fail(`work package header: ${name} is invalid`);
  const out = Buffer.from(value, "base64");
  if (bytes !== undefined && out.length !== bytes) fail(`work package header: ${name} has the wrong length`);
  return out;
}

function parseHeader(bytes: Buffer): WorkEnvelopeHeader {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
  } catch {
    fail(TRUNCATED);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(TRUNCATED);
  if (raw.v !== 2) fail(`work package container version ${String(raw.v)} is newer than this app; update the app / نسخهٔ برنامه را به‌روز کنید`);
  if (raw.suite !== WORK2_SUITE) fail("work package uses an unknown encryption suite; update the app / نسخهٔ برنامه را به‌روز کنید");
  const packageId =
    typeof raw.packageId === "string" && /^[a-f0-9]{32}$/.test(raw.packageId) ? raw.packageId : fail("work package header: packageId is invalid");
  const createdAt =
    typeof raw.createdAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(raw.createdAt)
      ? raw.createdAt
      : fail("work package header: createdAt is invalid");
  const segment = raw.segment;
  if (typeof segment !== "number" || !Number.isInteger(segment) || segment < 1024 || segment > 16 * 1024 * 1024)
    fail("work package header: segment is invalid");
  const plainBytes = raw.plainBytes;
  if (typeof plainBytes !== "number" || !Number.isSafeInteger(plainBytes) || plainBytes < 0) fail("work package header: plainBytes is invalid");
  const noncePrefix =
    typeof raw.noncePrefix === "string" && /^[a-f0-9]{14}$/.test(raw.noncePrefix) ? raw.noncePrefix : fail("work package header: noncePrefix is invalid");
  const signer = raw.signer as Record<string, unknown> | undefined;
  if (!signer || typeof signer !== "object") fail("work package header: signer is missing");
  if (signer.kind !== "studio" && signer.kind !== "operator") fail("work package header: signer.kind is invalid");
  b64(signer.signPub, "signer.signPub", 32);
  b64(signer.boxPub, "signer.boxPub", XWING_PUBLIC_BYTES);
  if (!Array.isArray(raw.recipients) || raw.recipients.length === 0 || raw.recipients.length > MAX_RECIPIENTS)
    fail("work package header: recipients are invalid");
  const recipients = raw.recipients.map((item: unknown, index: number) => {
    const entry = item as Record<string, unknown>;
    if (!entry || typeof entry !== "object") fail(`work package header: recipients[${index}] is invalid`);
    const kid =
      typeof entry.kid === "string" && /^[a-f0-9]{16}$/.test(entry.kid) ? entry.kid : fail(`work package header: recipients[${index}].kid is invalid`);
    b64(entry.enc, `recipients[${index}].enc`, XWING_ENC_BYTES);
    b64(entry.wrap, `recipients[${index}].wrap`, 48);
    return { kid, enc: entry.enc as string, wrap: entry.wrap as string };
  });
  // 1.0.58: section / type; only the shape is checked here (the app decides what it opens).
  let content: { section: string; type: string } | undefined;
  if (raw.content !== undefined) {
    const value = raw.content as Record<string, unknown>;
    if (!value || typeof value !== "object" || Array.isArray(value)) fail("work package header: content is invalid");
    if (typeof value.section !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(value.section)) fail("work package header: content.section is invalid");
    if (typeof value.type !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(value.type)) fail("work package header: content.type is invalid");
    content = { section: value.section, type: value.type };
  }
  return {
    v: 2,
    suite: WORK2_SUITE,
    packageId,
    createdAt,
    segment,
    plainBytes,
    noncePrefix,
    signer: { kind: signer.kind, signPub: signer.signPub as string, boxPub: signer.boxPub as string },
    recipients,
    ...(content ? { content } : {}),
  };
}

/**
 * Read the header, check every length and the maker's signature. Nothing is
 * decrypted yet: a forged or changed file stops here.
 */
export function inspectWork2(file: Buffer, maxPlain: number): WorkEnvelope {
  if (!isWork2(file)) fail("not a format-2 work package");
  const leadBytes = WORK2_MAGIC.length + 4;
  if (file.length < leadBytes + SIG_BYTES) fail(TRUNCATED);
  const headerLen = file.readUInt32BE(WORK2_MAGIC.length);
  if (headerLen === 0 || headerLen > HEADER_MAX || file.length < leadBytes + headerLen + SIG_BYTES) fail(TRUNCATED);
  const headerBytes = file.subarray(leadBytes, leadBytes + headerLen);
  const header = parseHeader(headerBytes);
  if (header.plainBytes > maxPlain) fail("work package is larger than 1 GiB / بستهٔ کار از ۱ گیگابایت بزرگ‌تر است");
  const start = leadBytes + headerLen;
  const expected = header.plainBytes + segmentCount(header.plainBytes, header.segment) * TAG_BYTES;
  if (file.length !== start + expected + SIG_BYTES) fail(TRUNCATED);
  const end = start + expected;
  const signPub = Buffer.from(header.signer.signPub, "base64");
  const boxPub = Buffer.from(header.signer.boxPub, "base64");
  const digest = crypto.createHash("sha256").update(SIG_DOMAIN).update(file.subarray(0, end)).digest();
  if (!verifyDetached(signPub, digest, file.subarray(end))) fail(`${DAMAGED} (signature)`);
  const headerHash = crypto.createHash("sha256").update(file.subarray(0, start)).digest();
  return { header, signer: { kind: header.signer.kind, signPub, boxPub, fingerprint: workFingerprint(signPub, boxPub) }, payload: [start, end], headerHash };
}

export const NOT_FOR_YOU = "this work package is not addressed to this app / این بستهٔ کار برای این برنامه رمزگذاری نشده است";

/** Open a verified package with whichever of `keys` it is addressed to. */
export function openWork2(file: Buffer, envelope: WorkEnvelope, keys: WorkKeyPair[]): Buffer {
  const { header } = envelope;
  const salt = Buffer.from(header.packageId, "hex");
  let contentKey: Buffer | null = null;
  for (const key of keys) {
    const kid = kidOf(key.fingerprint);
    const stanza = header.recipients.find((entry) => entry.kid === kid);
    if (!stanza) continue;
    const sharedSecret = ml_kem768_x25519.decapsulate(new Uint8Array(Buffer.from(stanza.enc, "base64")), new Uint8Array(key.boxSeed));
    const kek = hkdf(sharedSecret, salt, Buffer.concat([WRAP_INFO, Buffer.from(key.fingerprint, "hex")]));
    const wrap = Buffer.from(stanza.wrap, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", kek, Buffer.alloc(12));
    decipher.setAAD(Buffer.concat([salt, Buffer.from(kid, "ascii")]));
    decipher.setAuthTag(wrap.subarray(32));
    try {
      contentKey = Buffer.concat([decipher.update(wrap.subarray(0, 32)), decipher.final()]);
      break;
    } catch {
      fail(DAMAGED);
    }
  }
  if (!contentKey) fail(NOT_FOR_YOU);
  const payloadKey = hkdf(contentKey, salt, PAYLOAD_INFO);
  contentKey.fill(0);
  const prefix = Buffer.from(header.noncePrefix, "hex");
  const count = segmentCount(header.plainBytes, header.segment);
  const plain = Buffer.allocUnsafe(header.plainBytes);
  let read = envelope.payload[0];
  let written = 0;
  try {
    for (let index = 0; index < count; index += 1) {
      const size = Math.min(header.segment, header.plainBytes - written);
      const body = file.subarray(read, read + size);
      const tag = file.subarray(read + size, read + size + TAG_BYTES);
      const decipher = crypto.createDecipheriv("aes-256-gcm", payloadKey, segmentNonce(prefix, index, index === count - 1));
      decipher.setAAD(envelope.headerHash);
      decipher.setAuthTag(tag);
      const out = decipher.update(body);
      decipher.final();
      out.copy(plain, written);
      written += size;
      read += size + TAG_BYTES;
    }
  } catch {
    fail(DAMAGED);
  } finally {
    payloadKey.fill(0);
  }
  if (read !== envelope.payload[1] || written !== header.plainBytes) fail(TRUNCATED);
  return plain;
}
