import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  acceptEnvelope,
  base64UrlDecode,
  base64UrlEncode,
  evaluateEntitlement,
  isContentOpen,
  isDerivedItemOpen,
  parsePayload,
  trustedNow,
  type StoredEntitlement,
} from "../src/shared/entitlement";
import { buildEntitlementVectors, makeVerify, signEnvelope, T0, TEST_KEY_ID } from "../src/main/entitlementVectors";

const vectorsFile = path.join(__dirname, "..", "contracts", "fixtures", "entitlement", "vectors.json");
const committed = JSON.parse(fs.readFileSync(vectorsFile, "utf8")) as ReturnType<typeof buildEntitlementVectors>;
const verify = makeVerify(Object.fromEntries(Object.entries(committed.keys).map(([id, key]) => [id, base64UrlDecode(key)!])));

test("the committed vectors equal the generator (run npm run fixture:entitlement after a change)", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(buildEntitlementVectors())), committed);
});

test("every evaluate vector gives its expected decision", () => {
  assert.ok(committed.evaluate.length >= 15);
  for (const item of committed.evaluate) {
    const result = evaluateEntitlement(item.stored, item.deviceId, item.clock, verify);
    const { payload: _payload, expiresAtMs: _expires, ...decision } = result;
    void _payload;
    void _expires;
    assert.deepEqual(decision, item.expect, item.name);
  }
});

test("every accept vector gives its expected result", () => {
  for (const item of committed.accept) {
    const result = acceptEnvelope(item.envelope, item.previous, item.deviceId, item.clock, verify);
    assert.deepEqual(result, item.expect, item.name);
  }
});

test("the key cases the user asked for", () => {
  const byName = new Map(committed.evaluate.map((item) => [item.name, item.expect]));
  assert.equal(byName.get("active-offline-after-reboot")?.active, true, "offline: the stored expiry keeps premium open");
  assert.equal(byName.get("expired-offline")?.active, false, "offline: premium locks after the stored expiry");
  assert.equal(byName.get("clock-back-same-boot")?.active, false, "moving the clock back does not extend");
  assert.equal(byName.get("clock-back-after-reboot")?.active, false, "nor after a reboot");
  assert.equal(byName.get("clock-back-same-boot")?.clockMovedBack, true);
  assert.equal(byName.get("bad-signature")?.active, false, "an edited expiry is refused");
  assert.equal(byName.get("one-ms-before-expiry")?.remainingMs, 1);
});

test("the high-water mark only grows during evaluation, and a sync resets it to server time", () => {
  const envelope = signEnvelope(JSON.parse(new TextDecoder().decode(base64UrlDecode(committed.evaluate[0].stored!.envelope.payload)!)));
  const stored: StoredEntitlement = { envelope, anchor: { serverTimeMs: T0, elapsedMs: 0, bootCount: 1 }, highWaterMs: T0 + 1000, highestSeq: 5 };
  const back = evaluateEntitlement(stored, "d-7f3a9c2e1b", { wallMs: T0, elapsedMs: 0, bootCount: 2 }, verify);
  assert.equal(back.nextHighWaterMs, T0 + 1000);
  assert.equal(trustedNow(stored, T0, { wallMs: T0 - 99, elapsedMs: 500, bootCount: 1 }).nowMs, T0 + 1000);
  const accepted = acceptEnvelope(envelope, { ...stored, highWaterMs: T0 + 999_999_999 }, "d-7f3a9c2e1b", { wallMs: T0, elapsedMs: 7, bootCount: 3 }, verify);
  assert.ok(accepted.ok);
  if (accepted.ok) {
    assert.equal(accepted.stored.highWaterMs, T0);
    assert.deepEqual(accepted.stored.anchor, { serverTimeMs: T0, elapsedMs: 7, bootCount: 3 });
  }
});

test("payload parsing is strict on the fields the decision uses", () => {
  const good = JSON.parse(new TextDecoder().decode(base64UrlDecode(committed.evaluate[0].stored!.envelope.payload)!));
  assert.ok(parsePayload(good));
  assert.equal(parsePayload({ ...good, v: 2 }), null);
  assert.equal(parsePayload({ ...good, expiresAtMs: 1.5 }), null);
  assert.equal(parsePayload({ ...good, status: "gold" }), null);
  assert.equal(parsePayload({ ...good, expiresAtMs: good.activeFromMs }), null, "an active window must not be empty");
  assert.equal(parsePayload({ ...good, maxOfflineMs: 0 }), null);
  assert.ok(parsePayload({ ...good, extra: "ignored" }), "new server fields are ignored");
  assert.equal(base64UrlDecode("a"), null);
  assert.equal(base64UrlEncode(new Uint8Array([251, 255])), "-_8");
  assert.equal(committed.keys[TEST_KEY_ID].length, 43);
});

test("content gates: free always, premium only while active, words open while one source is open", () => {
  assert.equal(isContentOpen("free", { active: false }), true);
  assert.equal(isContentOpen("premium", { active: false }), false);
  assert.equal(isContentOpen("premium", { active: true }), true);
  for (const item of committed.locks) {
    assert.equal(isDerivedItemOpen(item.sourceTiers, { active: item.entitlementActive }), item.expectOpen, item.name);
  }
});
