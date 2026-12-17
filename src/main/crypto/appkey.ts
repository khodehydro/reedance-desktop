/**
 * Embedded distribution material for the `.rdpack` format.
 *
 * The studio ships with one fixed AES-256 pack key baked into the binary. The
 * operator never sees, imports or changes it: no key file, no environment
 * variable, no keystore, no fingerprint, no test-key checkbox. The same key is
 * embedded in the Reedance Android app; `docs/ANDROID_PACK_SPEC.md` carries the
 * exact bytes. Packs are not signed: the AES-GCM tag authenticates the content
 * and the version lives inside the pack.
 *
 * This constant is distribution material, not an operator secret: its job is
 * to keep random tools out of the format, not to withstand a determined
 * attacker who already owns one of the two apps.
 */

export const PACK_KEY_ID = "enc-main";

/** 32-byte AES-256 pack key, hex. */
export const EMBEDDED_PACK_KEY_HEX =
  "54a096a2fab980c58aae27f6b92e2716ea5c55ad8de1644c37fc4717ed0f2000";

export function embeddedPackKey(): Buffer {
  const key = Buffer.from(EMBEDDED_PACK_KEY_HEX, "hex");
  if (key.length !== 32) throw new Error("embedded pack key is corrupt");
  return key;
}
