import crypto from "node:crypto";
import { EDITION } from "../shared/edition";
import { WORK_ID_FORMAT, cleanOperatorName, type WorkIdentityCard, type WorkIdentityInfo } from "../shared/work";
import { flushNow, getSetting, setSetting } from "./db";
import { keyPairFromSeeds, signDetached, verifyDetached, workFingerprint, XWING_PUBLIC_BYTES, type WorkKeyPair, type WorkReader } from "./workSeal";
import { studioWorkSeeds } from "./workStudioKey";
import { STUDIO_WORK_BOX_PUBLIC, STUDIO_WORK_KEY_ID, STUDIO_WORK_SIGN_PUBLIC } from "./workStudioPublic";

/**
 * Work-package keys of this app (1.0.57).
 *
 *  - Reedance Studio: the embedded studio key pair (src/main/workStudioKey.ts,
 *    studio build only). Its public halves are in every operator app.
 *  - Reedance Operator: its own key pair, made on the first start. The two
 *    32-byte seeds are encrypted with Electron safeStorage (Windows DPAPI:
 *    only this Windows user on this computer can decrypt them) and kept in
 *    the studio database. They never reach the renderer: it sees only the
 *    fingerprint. Losing them only means the studio sees a new fingerprint.
 */

export { STUDIO_WORK_KEY_ID };

const SETTING = "work.identity";

/** How the operator's seeds are protected at rest (tests inject a plain one). */
export interface IdentityCodec {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(bytes: Buffer): string;
}

interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(bytes: Buffer): string;
}

function electronSafeStorage(): SafeStorageLike | null {
  // Outside Electron (tests, scripts) the `electron` package is only an installer: never touch it.
  if (!process.versions.electron) return null;
  try {
    // Required lazily: tests run this module in plain Node.
    const loaded = require("electron") as { safeStorage?: SafeStorageLike };
    return loaded && typeof loaded === "object" && loaded.safeStorage ? loaded.safeStorage : null;
  } catch {
    return null;
  }
}

let codec: IdentityCodec = {
  available: () => electronSafeStorage()?.isEncryptionAvailable() ?? false,
  encrypt: (plain) => (electronSafeStorage() as SafeStorageLike).encryptString(plain),
  decrypt: (bytes) => (electronSafeStorage() as SafeStorageLike).decryptString(bytes),
};

export function setIdentityCodec(next: IdentityCodec): void {
  codec = next;
  cached = null;
}

interface StoredIdentity {
  v: 1;
  createdAt: string;
  /** base64 of the encrypted (protected) or plain JSON {signSeed, boxSeed}. */
  data: string;
  protected: boolean;
}

let cached: { pair: WorkKeyPair; createdAt: string; protected: boolean } | null = null;

function decodeStored(stored: StoredIdentity): WorkKeyPair {
  const raw = Buffer.from(stored.data, "base64");
  const json = stored.protected ? codec.decrypt(raw) : raw.toString("utf8");
  const seeds = JSON.parse(json) as { signSeed: string; boxSeed: string };
  return keyPairFromSeeds("operator", Buffer.from(seeds.signSeed, "hex"), Buffer.from(seeds.boxSeed, "hex"));
}

function createOperatorIdentity(now = new Date()): { pair: WorkKeyPair; createdAt: string; protected: boolean } {
  const signSeed = crypto.randomBytes(32);
  const boxSeed = crypto.randomBytes(32);
  const json = JSON.stringify({ signSeed: signSeed.toString("hex"), boxSeed: boxSeed.toString("hex") });
  const isProtected = codec.available();
  const stored: StoredIdentity = {
    v: 1,
    createdAt: now.toISOString(),
    data: (isProtected ? codec.encrypt(json) : Buffer.from(json, "utf8")).toString("base64"),
    protected: isProtected,
  };
  setSetting(SETTING, JSON.stringify(stored));
  flushNow();
  return { pair: keyPairFromSeeds("operator", signSeed, boxSeed), createdAt: stored.createdAt, protected: isProtected };
}

/** The operator app's key pair; made (and saved) on first use. */
export function operatorIdentity(): { pair: WorkKeyPair; createdAt: string; protected: boolean } {
  if (cached) return cached;
  const text = getSetting(SETTING);
  if (text) {
    let stored: StoredIdentity;
    try {
      stored = JSON.parse(text) as StoredIdentity;
    } catch {
      throw new Error("the work-package identity in the database is damaged / کلید هویت بستهٔ کار خراب است");
    }
    try {
      cached = { pair: decodeStored(stored), createdAt: stored.createdAt, protected: stored.protected };
    } catch {
      throw new Error(
        "this Windows account cannot unlock the work-package identity (was the database copied from another computer?). Make a new identity in Settings / کلید هویت با این حساب ویندوز باز نمی‌شود؛ در تنظیمات هویت تازه بسازید",
      );
    }
    return cached;
  }
  cached = createOperatorIdentity();
  return cached;
}

/** Operator: replace the key pair (the studio will see a new fingerprint). */
export function resetOperatorIdentity(now = new Date()): WorkIdentityInfo {
  if (EDITION !== "operator") throw new Error("the studio key is fixed; only an operator app makes a new identity");
  cached = createOperatorIdentity(now);
  return identityInfo();
}

function b64(text: string): Buffer {
  return Buffer.from(text, "base64");
}

/** Anyone can address a package to the studio. */
export function studioReader(): WorkReader {
  const boxPub = b64(STUDIO_WORK_BOX_PUBLIC);
  const signPub = b64(STUDIO_WORK_SIGN_PUBLIC);
  if (boxPub.length !== XWING_PUBLIC_BYTES || signPub.length !== 32) throw new Error("the studio work key is corrupt");
  return { boxPub, fingerprint: workFingerprint(signPub, boxPub) };
}

export function studioSignPublic(): Buffer {
  return b64(STUDIO_WORK_SIGN_PUBLIC);
}

export function studioFingerprint(): string {
  return studioReader().fingerprint;
}

/** Studio only: the embedded key pair (checked against the public halves). */
export function studioKeyPair(): WorkKeyPair {
  const { signSeed, boxSeed } = studioWorkSeeds();
  const pair = keyPairFromSeeds("studio", signSeed, boxSeed);
  if (pair.fingerprint !== studioFingerprint()) throw new Error("the studio work key does not match its public half");
  return pair;
}

/** The key this app signs with and opens packages addressed to it. */
export function myKeyPair(): WorkKeyPair {
  return EDITION === "studio" ? studioKeyPair() : operatorIdentity().pair;
}

export function identityInfo(): WorkIdentityInfo {
  if (EDITION === "studio") return { kind: "studio", fingerprint: studioFingerprint(), createdAt: "", protected: true };
  const identity = operatorIdentity();
  return { kind: "operator", fingerprint: identity.pair.fingerprint, createdAt: identity.createdAt, protected: identity.protected };
}

/* ------------------------------------------------------------------ */
/* Identity card (.rdid)                                               */
/* ------------------------------------------------------------------ */

function cardText(card: Omit<WorkIdentityCard, "signature">): Buffer {
  return Buffer.from(["reedance-identity/1", card.kind, card.name, card.createdAt, card.signPub, card.boxPub, card.fingerprint].join("\n"), "utf8");
}

/** Operator: the public card the studio needs to send packages to this app. */
export function buildIdentityCard(name: string, now = new Date(), pair: WorkKeyPair = myKeyPair()): WorkIdentityCard {
  if (pair.kind !== "operator") throw new Error("only an operator app has an identity card");
  const clean = cleanOperatorName(name);
  if (!clean) throw new Error("enter your name in Settings first / اول نام خود را در تنظیمات بنویسید");
  const body = {
    format: WORK_ID_FORMAT,
    version: 1 as const,
    kind: "operator" as const,
    name: clean,
    createdAt: now.toISOString(),
    signPub: pair.signPub.toString("base64"),
    boxPub: pair.boxPub.toString("base64"),
    fingerprint: pair.fingerprint,
  };
  return { ...body, signature: signDetached(pair.signSeed, cardText(body)).toString("base64") };
}

/** Strict check of a `.rdid` card: shape, key sizes, fingerprint and self-signature. */
export function parseIdentityCard(value: unknown): WorkIdentityCard {
  const bad = (why: string): never => {
    throw new Error(`not a valid Reedance identity card: ${why} / کارت هویت معتبر نیست`);
  };
  if (!value || typeof value !== "object" || Array.isArray(value)) bad("not an object");
  const raw = value as Record<string, unknown>;
  if (raw.format !== WORK_ID_FORMAT) bad("format");
  if (raw.version !== 1) bad("version");
  if (raw.kind !== "operator") bad("kind");
  const name = cleanOperatorName(raw.name);
  if (!name || name !== raw.name) bad("name");
  const str = (key: string, max: number): string => (typeof raw[key] === "string" && (raw[key] as string).length <= max ? (raw[key] as string) : bad(key));
  const createdAt = str("createdAt", 40);
  const signPub = str("signPub", 64);
  const boxPub = str("boxPub", 2000);
  const fingerprint = str("fingerprint", 64);
  const signature = str("signature", 100);
  const signRaw = b64(signPub);
  const boxRaw = b64(boxPub);
  if (signRaw.length !== 32 || boxRaw.length !== XWING_PUBLIC_BYTES) bad("key length");
  if (workFingerprint(signRaw, boxRaw) !== fingerprint) bad("fingerprint");
  const card = { format: WORK_ID_FORMAT, version: 1 as const, kind: "operator" as const, name, createdAt, signPub, boxPub, fingerprint };
  if (!verifyDetached(signRaw, cardText(card), b64(signature))) bad("signature");
  return { ...card, signature };
}
