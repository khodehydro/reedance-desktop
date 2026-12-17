import { PACK_KEY_ID, embeddedPackKey } from "./crypto/appkey";

/**
 * Key access for the studio.
 *
 * The pack key is embedded in the binary (see `crypto/appkey.ts`). The
 * operator has nothing to do and nothing to see: there is no key file, no
 * environment variable, no keystore, no fingerprint and no test-key fallback.
 * The key is fixed distribution material shared with the Reedance Android app;
 * `docs/ANDROID_PACK_SPEC.md` carries the exact bytes for the Android side.
 */

export { PACK_KEY_ID };

/** The AES-256 key used for every pack. Embedded, never operator-visible. */
export function getPackKey(): Buffer {
  return embeddedPackKey();
}

export function getAesKey(keyId: string): Buffer {
  if (keyId !== PACK_KEY_ID) {
    throw new Error(`encryption key "${keyId}" is not the embedded pack key`);
  }
  return getPackKey();
}

/** The studio always exports with the embedded pack key; nothing to provision. */
export function ensureStudioKeys(): { encryptionKeyId: string } {
  // Touch the embedded material once so a corrupt constant fails at startup
  // instead of at the first export.
  getPackKey();
  return { encryptionKeyId: PACK_KEY_ID };
}

/** No operator-managed keys exist; the keystore is gone with them. */
export function listKeys(): never[] {
  return [];
}

