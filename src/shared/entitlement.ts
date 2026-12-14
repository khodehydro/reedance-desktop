/**
 * Offline subscription check — reference implementation (1.0.59).
 *
 * The Android app ports this file line by line (Kotlin names in
 * docs/interop/PREMIUM_ACCESS_ANDROID_FA.md). It is pure: no clock, no
 * storage, no crypto library. The caller passes the device clock and an
 * Ed25519 verify function; contracts/fixtures/entitlement/vectors.json holds
 * the shared test cases (tests/entitlement.test.ts runs them here, the app's
 * EntitlementVectorsTest runs the same file there).
 *
 * Model:
 *  - The server owns the subscription (how many periods were bought and how
 *    long each is). After every purchase / renewal / refund / login it signs
 *    an *entitlement envelope* for one user + device. The app stores the
 *    envelope bytes exactly as received, together with a clock anchor.
 *  - Offline, the app decides from that envelope alone: active while the
 *    trusted time is before `expiresAtMs`. The trusted time never goes back:
 *    it is the maximum of the wall clock, the highest time already seen
 *    (persisted), the server time of the envelope and — in the same boot —
 *    server time + monotonic elapsed time since the sync. Moving the clock
 *    back therefore never extends a subscription.
 *  - Every pack says free / premium inside itself (src/shared/access.ts).
 *    Premium content is open only while the entitlement is active.
 */
import type { ContentAccessTier } from "./access";

export const ENTITLEMENT_DOMAIN = "reedance-entitlement-v1\n";
/** Wall clock may lag the trusted time by this much before it counts as moved back. */
export const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const MAX_TIME_MS = 8_640_000_000_000_000;

export type EntitlementStatus = "active" | "expired" | "none" | "revoked";

export interface EntitlementPeriod {
  /** Server id of the purchase / renewal. */
  id: string;
  startsAtMs: number;
  endsAtMs: number;
  /** Bought length in days (30, 90, 365…), for display. */
  days: number;
}

/** What the server signs. Field order is irrelevant: the app verifies the received bytes. */
export interface EntitlementPayload {
  v: 1;
  userId: string;
  /** Install id the app generated and sent; a token is valid on this install only. */
  deviceId: string;
  /** Per-user counter, +1 for every new envelope; the app never accepts a lower one. */
  seq: number;
  status: EntitlementStatus;
  plan: string;
  /** How many paid periods the user has bought so far. */
  subscriptionCount: number;
  /** Sum of the bought days (all periods). */
  totalDays: number;
  /** Start of the current continuous subscription (0 = none). */
  activeFromMs: number;
  /** End of the current continuous subscription; access stops at this instant (0 = none). */
  expiresAtMs: number;
  /** Server clock when the envelope was signed. */
  serverTimeMs: number;
  /** Optional hard limit without a refresh (null = none: the stored expiry decides). */
  maxOfflineMs: number | null;
  /** Latest periods (at most 50), newest last, for the subscription screen. */
  periods: EntitlementPeriod[];
}

/** Exactly what the endpoint returns and what the app stores. */
export interface EntitlementEnvelope {
  keyId: string;
  /** base64url of the UTF-8 payload JSON. */
  payload: string;
  /** base64url Ed25519 signature of ENTITLEMENT_DOMAIN + payload bytes. */
  signature: string;
}

/** The device clock, read once per evaluation. */
export interface DeviceClock {
  /** System.currentTimeMillis() — the user can change it. */
  wallMs: number;
  /** SystemClock.elapsedRealtime() — monotonic since boot, includes deep sleep. */
  elapsedMs: number;
  /** Settings.Global.BOOT_COUNT (−1 when unknown): tells whether `elapsedMs` is comparable. */
  bootCount: number;
}

/** Saved next to the envelope at every successful sync. */
export interface ClockAnchor {
  serverTimeMs: number;
  elapsedMs: number;
  bootCount: number;
}

/** Everything the app persists (encrypted with a Keystore key, excluded from backup). */
export interface StoredEntitlement {
  envelope: EntitlementEnvelope;
  anchor: ClockAnchor;
  /** Highest trusted time seen so far; only ever grows, reset to server time by a sync. */
  highWaterMs: number;
  /** Highest `seq` accepted on this install. */
  highestSeq: number;
}

export type EntitlementReason =
  | "active"
  | "no-entitlement"
  | "bad-signature"
  | "unknown-key"
  | "malformed"
  | "older"
  | "other-device"
  | "not-active"
  | "not-started"
  | "expired"
  | "offline-too-long";

export interface EntitlementEvaluation {
  active: boolean;
  reason: EntitlementReason;
  /** The time the decision used (never earlier than any time seen before). */
  trustedNowMs: number;
  /** Time left on the subscription (0 when not active). */
  remainingMs: number;
  expiresAtMs: number;
  /** The wall clock is behind the trusted time: show «ساعت گوشی تغییر کرده؛ به اینترنت وصل شوید». */
  clockMovedBack: boolean;
  /** Persist this as the new `highWaterMs` (never lower than before). */
  nextHighWaterMs: number;
  payload: EntitlementPayload | null;
}

export type VerifyFn = (keyId: string, message: Uint8Array, signature: Uint8Array) => boolean | "unknown-key";

const B64URL = /^[A-Za-z0-9_-]*$/;

export function base64UrlDecode(text: string): Uint8Array | null {
  if (typeof text !== "string" || !B64URL.test(text) || text.length % 4 === 1) return null;
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
    return out;
  } catch {
    return null;
  }
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** ENTITLEMENT_DOMAIN bytes followed by the payload bytes: what the signature covers. */
export function signedMessage(payloadBytes: Uint8Array): Uint8Array {
  const domain = new TextEncoder().encode(ENTITLEMENT_DOMAIN);
  const out = new Uint8Array(domain.length + payloadBytes.length);
  out.set(domain, 0);
  out.set(payloadBytes, domain.length);
  return out;
}

const isTime = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_TIME_MS;
const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length >= 1 && value.length <= max;

/** Strict shape check of a decoded payload (unknown keys are ignored for forward compatibility). */
export function parsePayload(value: unknown): EntitlementPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (item.v !== 1) return null;
  if (!isText(item.userId, 128) || !isText(item.deviceId, 128) || !isText(item.plan, 64)) return null;
  if (!Number.isInteger(item.seq) || (item.seq as number) < 1) return null;
  if (item.status !== "active" && item.status !== "expired" && item.status !== "none" && item.status !== "revoked") return null;
  if (!Number.isInteger(item.subscriptionCount) || (item.subscriptionCount as number) < 0) return null;
  if (!Number.isInteger(item.totalDays) || (item.totalDays as number) < 0) return null;
  if (!isTime(item.activeFromMs) || !isTime(item.expiresAtMs) || !isTime(item.serverTimeMs)) return null;
  if (item.maxOfflineMs !== null && !(Number.isInteger(item.maxOfflineMs) && (item.maxOfflineMs as number) > 0)) return null;
  if (!Array.isArray(item.periods) || item.periods.length > 50) return null;
  for (const period of item.periods) {
    if (!period || typeof period !== "object") return null;
    const p = period as Record<string, unknown>;
    if (!isText(p.id, 128) || !isTime(p.startsAtMs) || !isTime(p.endsAtMs) || p.endsAtMs <= p.startsAtMs) return null;
    if (!Number.isInteger(p.days) || (p.days as number) < 1) return null;
  }
  if (item.status === "active" && (item.expiresAtMs as number) <= (item.activeFromMs as number)) return null;
  return item as unknown as EntitlementPayload;
}

export type OpenResult = { ok: true; payload: EntitlementPayload } | { ok: false; reason: "bad-signature" | "unknown-key" | "malformed" };

/** Verify the signature over the exact received bytes, then parse them. */
export function openEnvelope(envelope: EntitlementEnvelope, verify: VerifyFn): OpenResult {
  if (!envelope || typeof envelope !== "object" || !isText(envelope.keyId, 64)) return { ok: false, reason: "malformed" };
  const payloadBytes = base64UrlDecode(envelope.payload);
  const signature = base64UrlDecode(envelope.signature);
  if (!payloadBytes || !signature || signature.length !== 64 || payloadBytes.length === 0 || payloadBytes.length > 16384) return { ok: false, reason: "malformed" };
  const verdict = verify(envelope.keyId, signedMessage(payloadBytes), signature);
  if (verdict === "unknown-key") return { ok: false, reason: "unknown-key" };
  if (verdict !== true) return { ok: false, reason: "bad-signature" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const payload = parsePayload(parsed);
  return payload ? { ok: true, payload } : { ok: false, reason: "malformed" };
}

/** The time the decision may use: never earlier than anything already seen. */
export function trustedNow(stored: Pick<StoredEntitlement, "anchor" | "highWaterMs">, serverTimeMs: number, clock: DeviceClock): { nowMs: number; movedBack: boolean } {
  let floor = Math.max(stored.highWaterMs, serverTimeMs);
  const sameBoot = clock.bootCount >= 0 && clock.bootCount === stored.anchor.bootCount && clock.elapsedMs >= stored.anchor.elapsedMs;
  if (sameBoot) floor = Math.max(floor, stored.anchor.serverTimeMs + (clock.elapsedMs - stored.anchor.elapsedMs));
  return { nowMs: Math.max(clock.wallMs, floor), movedBack: clock.wallMs + CLOCK_TOLERANCE_MS < floor };
}

/**
 * The offline decision. `deviceId` is this install's id. `stored` null = no
 * envelope on the device (never synced, data cleared, restored backup that
 * the Keystore can no longer decrypt): nothing premium is open.
 */
export function evaluateEntitlement(stored: StoredEntitlement | null, deviceId: string, clock: DeviceClock, verify: VerifyFn): EntitlementEvaluation {
  const base = (reason: EntitlementReason, payload: EntitlementPayload | null, nowMs: number, movedBack: boolean, highWater: number): EntitlementEvaluation => ({
    active: false,
    reason,
    trustedNowMs: nowMs,
    remainingMs: 0,
    expiresAtMs: payload?.expiresAtMs ?? 0,
    clockMovedBack: movedBack,
    nextHighWaterMs: highWater,
    payload,
  });
  if (!stored) return base("no-entitlement", null, clock.wallMs, false, clock.wallMs);
  const opened = openEnvelope(stored.envelope, verify);
  if (!opened.ok) {
    const time = trustedNow(stored, 0, clock);
    return base(opened.reason, null, time.nowMs, time.movedBack, Math.max(stored.highWaterMs, time.nowMs));
  }
  const payload = opened.payload;
  const time = trustedNow(stored, payload.serverTimeMs, clock);
  const highWater = Math.max(stored.highWaterMs, time.nowMs);
  if (payload.deviceId !== deviceId) return base("other-device", payload, time.nowMs, time.movedBack, highWater);
  // A stored envelope older than one already accepted here (a copied-back file): never trusted.
  if (payload.seq < stored.highestSeq) return base("older", payload, time.nowMs, time.movedBack, highWater);
  if (payload.status !== "active") return base("not-active", payload, time.nowMs, time.movedBack, highWater);
  if (time.nowMs < payload.activeFromMs) return base("not-started", payload, time.nowMs, time.movedBack, highWater);
  if (time.nowMs >= payload.expiresAtMs) return base("expired", payload, time.nowMs, time.movedBack, highWater);
  if (payload.maxOfflineMs !== null && time.nowMs - stored.anchor.serverTimeMs > payload.maxOfflineMs) {
    return base("offline-too-long", payload, time.nowMs, time.movedBack, highWater);
  }
  return {
    active: true,
    reason: "active",
    trustedNowMs: time.nowMs,
    remainingMs: payload.expiresAtMs - time.nowMs,
    expiresAtMs: payload.expiresAtMs,
    clockMovedBack: time.movedBack,
    nextHighWaterMs: highWater,
    payload,
  };
}

export type AcceptResult = { ok: true; stored: StoredEntitlement } | { ok: false; reason: "bad-signature" | "unknown-key" | "malformed" | "other-device" | "older" };

/**
 * A fresh envelope from the server (purchase, renewal, refresh, login).
 * Saved only when it verifies, belongs to this install and is not older than
 * the stored one. The clock anchor and the high-water mark restart from the
 * server time: a wrongly-forward phone clock is repaired by one sync.
 */
export function acceptEnvelope(envelope: EntitlementEnvelope, previous: StoredEntitlement | null, deviceId: string, clock: DeviceClock, verify: VerifyFn): AcceptResult {
  const opened = openEnvelope(envelope, verify);
  if (!opened.ok) return opened;
  if (opened.payload.deviceId !== deviceId) return { ok: false, reason: "other-device" };
  if (previous && opened.payload.seq < previous.highestSeq) return { ok: false, reason: "older" };
  return {
    ok: true,
    stored: {
      envelope: { keyId: envelope.keyId, payload: envelope.payload, signature: envelope.signature },
      anchor: { serverTimeMs: opened.payload.serverTimeMs, elapsedMs: clock.elapsedMs, bootCount: clock.bootCount },
      highWaterMs: opened.payload.serverTimeMs,
      highestSeq: opened.payload.seq,
    },
  };
}

/** Content gate: free is always open; premium only while the entitlement is active. */
export function isContentOpen(tier: ContentAccessTier, evaluation: Pick<EntitlementEvaluation, "active">): boolean {
  return tier === "free" || evaluation.active;
}

/**
 * A word / review card / bookmark learned from several packs stays open while
 * at least one of its source packs is open (e.g. it is also in a free song).
 */
export function isDerivedItemOpen(sourceTiers: readonly ContentAccessTier[], evaluation: Pick<EntitlementEvaluation, "active">): boolean {
  if (sourceTiers.length === 0) return true;
  return sourceTiers.some((tier) => isContentOpen(tier, evaluation));
}
