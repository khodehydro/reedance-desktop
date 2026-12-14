/**
 * Shared test vectors of the offline subscription check (1.0.59):
 * contracts/fixtures/entitlement/vectors.json. Deterministic — Ed25519
 * signatures do not depend on randomness — so the committed file must equal
 * `buildEntitlementVectors()` (tests/entitlement.test.ts). The Android app
 * runs the same file in EntitlementVectorsTest.
 *
 * THE KEY BELOW IS PUBLIC TEST MATERIAL. The real signing key lives only on
 * the server; the app embeds only its public half.
 *
 *   npm run fixture:entitlement
 */
import crypto from "node:crypto";
import {
  acceptEnvelope,
  base64UrlDecode,
  base64UrlEncode,
  ENTITLEMENT_DOMAIN,
  evaluateEntitlement,
  isDerivedItemOpen,
  signedMessage,
  type ClockAnchor,
  type DeviceClock,
  type EntitlementEnvelope,
  type EntitlementPayload,
  type StoredEntitlement,
  type VerifyFn,
} from "../shared/entitlement";
import type { ContentAccessTier } from "../shared/access";

export const TEST_KEY_ID = "ent-test-1";
const SEED = crypto.createHash("sha256").update("reedance entitlement test key v1 (public, never in production)").digest();
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const privateKey = crypto.createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, SEED]), format: "der", type: "pkcs8" });
const publicDer = crypto.createPublicKey(privateKey).export({ format: "der", type: "spki" }) as Buffer;
export const TEST_PUBLIC_KEY_RAW = publicDer.subarray(SPKI_PREFIX.length);

/** Verify with a keyId → raw 32-byte Ed25519 public key table (what the app embeds). */
export function makeVerify(keys: Record<string, Uint8Array>): VerifyFn {
  return (keyId, message, signature) => {
    const raw = keys[keyId];
    if (!raw) return "unknown-key";
    const key = crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(raw)]), format: "der", type: "spki" });
    return crypto.verify(null, Buffer.from(message), key, Buffer.from(signature));
  };
}

export function signEnvelope(payload: EntitlementPayload, keyId = TEST_KEY_ID): EntitlementEnvelope {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const signature = crypto.sign(null, Buffer.from(signedMessage(bytes)), privateKey);
  return { keyId, payload: base64UrlEncode(bytes), signature: base64UrlEncode(signature) };
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** 2026-11-25T10:00:00Z */
export const T0 = Date.UTC(2026, 10, 25, 10, 0, 0);
const DEVICE = "d-7f3a9c2e1b";

function payload(patch: Partial<EntitlementPayload> = {}): EntitlementPayload {
  return {
    v: 1,
    userId: "u-1001",
    deviceId: DEVICE,
    seq: 5,
    status: "active",
    plan: "monthly",
    subscriptionCount: 2,
    totalDays: 60,
    activeFromMs: T0 - 40 * DAY,
    expiresAtMs: T0 + 20 * DAY,
    serverTimeMs: T0,
    maxOfflineMs: null,
    periods: [
      { id: "pay-1", startsAtMs: T0 - 40 * DAY, endsAtMs: T0 - 10 * DAY, days: 30 },
      { id: "pay-2", startsAtMs: T0 - 10 * DAY, endsAtMs: T0 + 20 * DAY, days: 30 },
    ],
    ...patch,
  };
}

const ANCHOR: ClockAnchor = { serverTimeMs: T0, elapsedMs: 1_000_000, bootCount: 12 };

function stored(envelope: EntitlementEnvelope, patch: Partial<StoredEntitlement> = {}): StoredEntitlement {
  return { envelope, anchor: ANCHOR, highWaterMs: T0, highestSeq: 5, ...patch };
}

/** Same boot as the sync, `ms` later on both clocks. */
const sameBoot = (ms: number, wallShift = 0): DeviceClock => ({ wallMs: T0 + ms + wallShift, elapsedMs: ANCHOR.elapsedMs + ms, bootCount: 12 });
/** After a reboot: elapsed restarted, only the wall clock and the high-water mark count. */
const rebooted = (wallMs: number): DeviceClock => ({ wallMs, elapsedMs: 50_000, bootCount: 13 });

interface EvaluateCase {
  name: string;
  note: string;
  deviceId: string;
  stored: StoredEntitlement | null;
  clock: DeviceClock;
  expect: { active: boolean; reason: string; trustedNowMs: number; remainingMs: number; clockMovedBack: boolean; nextHighWaterMs: number };
}

interface AcceptCase {
  name: string;
  note: string;
  deviceId: string;
  previous: StoredEntitlement | null;
  envelope: EntitlementEnvelope;
  clock: DeviceClock;
  expect: { ok: true; stored: StoredEntitlement } | { ok: false; reason: string };
}

interface LockCase {
  name: string;
  sourceTiers: ContentAccessTier[];
  entitlementActive: boolean;
  expectOpen: boolean;
}

export interface EntitlementVectors {
  comment: string;
  domain: string;
  keys: Record<string, string>;
  clockToleranceMs: number;
  evaluate: EvaluateCase[];
  accept: AcceptCase[];
  locks: LockCase[];
}

export function buildEntitlementVectors(): EntitlementVectors {
  const verify = makeVerify({ [TEST_KEY_ID]: TEST_PUBLIC_KEY_RAW });
  const good = signEnvelope(payload());
  const evaluate: Omit<EvaluateCase, "expect">[] = [];
  const add = (name: string, note: string, state: StoredEntitlement | null, clock: DeviceClock, deviceId = DEVICE): void => {
    evaluate.push({ name, note, deviceId, stored: state, clock });
  };

  add("active-same-boot", "an hour after the sync, clocks agree", stored(good), sameBoot(HOUR));
  add("active-offline-after-reboot", "ten days later, offline, rebooted: the wall clock decides", stored(good), rebooted(T0 + 10 * DAY));
  add("expired-offline", "offline past the stored expiry: premium locks without any network", stored(good), rebooted(T0 + 21 * DAY));
  add("expiry-instant-is-expired", "trusted time equal to expiresAtMs is already expired", stored(good), rebooted(T0 + 20 * DAY));
  add("one-ms-before-expiry", "1 ms left", stored(good), rebooted(T0 + 20 * DAY - 1));
  add("clock-back-same-boot", "25 days of real time passed (monotonic) but the clock was set back 24 days", stored(good), sameBoot(25 * DAY, -24 * DAY));
  add(
    "clock-back-after-reboot",
    "the app already saw day 22 (high-water), then reboot with the clock at day 3",
    stored(good, { highWaterMs: T0 + 22 * DAY }),
    rebooted(T0 + 3 * DAY),
  );
  add("clock-back-still-active", "clock set back 2 days on day 5: still active, remaining counts from the trusted time", stored(good, { highWaterMs: T0 + 5 * DAY }), rebooted(T0 + 3 * DAY));
  add("clock-back-within-tolerance", "wall clock 2 minutes behind the high-water mark: not reported", stored(good, { highWaterMs: T0 + DAY }), rebooted(T0 + DAY - 2 * 60_000));
  add("other-device", "an envelope copied from another install", stored(good), sameBoot(HOUR), "d-other-install");
  {
    const forged = { ...good, payload: base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload({ expiresAtMs: T0 + 400 * DAY })))) };
    add("bad-signature", "expiresAtMs edited after signing", stored(forged), sameBoot(HOUR));
  }
  add("unknown-key", "signed with a key id the app does not know", stored({ ...good, keyId: "ent-unknown" }), sameBoot(HOUR));
  add("malformed-base64", "payload is not base64url", stored({ ...good, payload: "**" }), sameBoot(HOUR));
  add("older-seq", "the stored envelope is older than one already accepted here", stored(good, { highestSeq: 9 }), sameBoot(HOUR));
  add("revoked", "refund / chargeback: the server signed status revoked", stored(signEnvelope(payload({ status: "revoked", seq: 6 })), { highestSeq: 6 }), sameBoot(HOUR));
  add(
    "never-subscribed",
    "a logged-in user without any purchase",
    stored(signEnvelope(payload({ status: "none", subscriptionCount: 0, totalDays: 0, activeFromMs: 0, expiresAtMs: 0, periods: [] }))),
    sameBoot(HOUR),
  );
  add("not-started", "a period that starts tomorrow", stored(signEnvelope(payload({ activeFromMs: T0 + DAY })), {}), sameBoot(HOUR));
  add("max-offline", "server asked for a refresh every 7 days; 8 days offline", stored(signEnvelope(payload({ maxOfflineMs: 7 * DAY }))), rebooted(T0 + 8 * DAY));
  add("no-entitlement", "nothing stored on the device", null, rebooted(T0));

  const evaluated: EvaluateCase[] = evaluate.map((item) => {
    const result = evaluateEntitlement(item.stored, item.deviceId, item.clock, verify);
    return {
      ...item,
      expect: {
        active: result.active,
        reason: result.reason,
        trustedNowMs: result.trustedNowMs,
        remainingMs: result.remainingMs,
        clockMovedBack: result.clockMovedBack,
        nextHighWaterMs: result.nextHighWaterMs,
      },
    };
  });

  const renewal = signEnvelope(
    payload({
      seq: 6,
      subscriptionCount: 3,
      totalDays: 150,
      expiresAtMs: T0 + 110 * DAY,
      serverTimeMs: T0 + 2 * DAY,
      periods: [...payload().periods, { id: "pay-3", startsAtMs: T0 + 20 * DAY, endsAtMs: T0 + 110 * DAY, days: 90 }],
    }),
  );
  const acceptInputs: Omit<AcceptCase, "expect">[] = [
    { name: "renewal-online", note: "a 90-day renewal stacks after the current end", deviceId: DEVICE, previous: stored(good), envelope: renewal, clock: sameBoot(2 * DAY) },
    {
      name: "sync-repairs-forward-clock",
      note: "the phone clock ran a year ahead; one sync resets the high-water mark to server time",
      deviceId: DEVICE,
      previous: stored(good, { highWaterMs: T0 + 365 * DAY }),
      envelope: renewal,
      clock: rebooted(T0 + 365 * DAY),
    },
    { name: "first-sync", note: "first login on this install", deviceId: DEVICE, previous: null, envelope: good, clock: sameBoot(0) },
    { name: "reject-older", note: "a delayed response older than the stored envelope", deviceId: DEVICE, previous: stored(renewal, { highestSeq: 6 }), envelope: good, clock: sameBoot(HOUR) },
    { name: "reject-other-device", note: "an envelope for another install", deviceId: "d-other-install", previous: null, envelope: good, clock: sameBoot(0) },
    { name: "reject-bad-signature", note: "a forged envelope", deviceId: DEVICE, previous: null, envelope: { ...good, signature: base64UrlEncode(new Uint8Array(64)) }, clock: sameBoot(0) },
  ];
  const accept: AcceptCase[] = acceptInputs.map((item) => {
    const result = acceptEnvelope(item.envelope, item.previous, item.deviceId, item.clock, verify);
    return { ...item, expect: result.ok ? { ok: true, stored: result.stored } : { ok: false, reason: result.reason } };
  });

  const locks: LockCase[] = [
    { name: "free-pack-no-subscription", sourceTiers: ["free"], entitlementActive: false, expectOpen: true },
    { name: "premium-pack-subscribed", sourceTiers: ["premium"], entitlementActive: true, expectOpen: true },
    { name: "premium-pack-expired", sourceTiers: ["premium"], entitlementActive: false, expectOpen: false },
    { name: "word-in-premium-and-free", sourceTiers: ["premium", "free"], entitlementActive: false, expectOpen: true },
    { name: "word-only-in-premium-packs", sourceTiers: ["premium", "premium"], entitlementActive: false, expectOpen: false },
    { name: "item-without-source", sourceTiers: [], entitlementActive: false, expectOpen: true },
  ].map((item) => ({ ...item, sourceTiers: item.sourceTiers as ContentAccessTier[] }));
  for (const item of locks) {
    if (isDerivedItemOpen(item.sourceTiers, { active: item.entitlementActive }) !== item.expectOpen) throw new Error(`lock case ${item.name} disagrees`);
  }

  if (!base64UrlDecode(good.payload)) throw new Error("vector envelope does not decode");
  return {
    comment:
      "Reedance offline subscription vectors (Studio 1.0.59, src/shared/entitlement.ts, docs/interop/PREMIUM_ACCESS_ANDROID_FA.md). The key is public TEST material: never trust ent-test-1 in a release build. Times are UTC milliseconds.",
    domain: ENTITLEMENT_DOMAIN,
    keys: { [TEST_KEY_ID]: base64UrlEncode(TEST_PUBLIC_KEY_RAW) },
    clockToleranceMs: 5 * 60 * 1000,
    evaluate: evaluated,
    accept,
    locks,
  };
}
