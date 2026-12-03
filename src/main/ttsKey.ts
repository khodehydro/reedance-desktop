/**
 * Storage of the operator's Google AI Studio API keys (1.0.20, ten slots since 1.0.21).
 *
 * Each key is encrypted with Electron safeStorage (Windows DPAPI: only this
 * Windows user can decrypt it) and kept in the studio database. Keys are read
 * only in the main process when a request is made; the renderer only ever
 * learns which slots are filled, their last four characters and their state.
 */
import { safeStorage } from "electron";
import { TTS_MAX_KEYS } from "../shared/tts";
import { flushNow, getSetting, setSetting } from "./db";
import { keyFingerprint, type RingKey } from "./tts";

const KEYS_SETTING = "tts.apiKeys";
/** 1.0.20 single-key setting, migrated into slot 0. */
const LEGACY_SETTING = "tts.apiKey";

interface StoredKey {
  slot: number;
  /** base64 of the encrypted bytes, or of the plain key when the OS offers no encryption. */
  data: string;
  encrypted: boolean;
  last4: string;
  fp: string;
}

function readAll(): StoredKey[] {
  const raw = getSetting(KEYS_SETTING);
  let keys: StoredKey[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as StoredKey[];
      if (Array.isArray(parsed)) keys = parsed.filter((key) => typeof key.data === "string" && key.data.length > 0 && Number.isInteger(key.slot));
    } catch {
      keys = [];
    }
  }
  const legacy = getSetting(LEGACY_SETTING);
  if (legacy) {
    try {
      const old = JSON.parse(legacy) as Omit<StoredKey, "slot" | "fp">;
      if (old.data && !keys.some((key) => key.slot === 0)) {
        const plain = decrypt({ ...old, slot: 0, fp: "" });
        keys.push({ ...old, slot: 0, fp: keyFingerprint(plain) });
        writeAll(keys);
      }
    } catch {
      /* unreadable legacy value: ignore */
    }
    setSetting(LEGACY_SETTING, "");
    flushNow();
  }
  return keys.sort((a, b) => a.slot - b.slot);
}

function writeAll(keys: StoredKey[]): void {
  setSetting(KEYS_SETTING, JSON.stringify(keys.sort((a, b) => a.slot - b.slot)));
  flushNow();
}

function decrypt(stored: StoredKey): string {
  const bytes = Buffer.from(stored.data, "base64");
  if (!stored.encrypted) return bytes.toString("utf8");
  try {
    return safeStorage.decryptString(bytes);
  } catch {
    throw new Error(
      `key ${stored.slot + 1} could not be decrypted on this Windows account — enter it again / کلید ${stored.slot + 1} باز نشد؛ دوباره واردش کنید`,
    );
  }
}

function slotOf(slot: number): number {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TTS_MAX_KEYS) throw new Error(`key slot must be 1–${TTS_MAX_KEYS}`);
  return slot;
}

/** Plausible Gemini key: printable, no spaces, sensible length. */
export function normalizeApiKey(input: string): string {
  const key = input.trim().replace(/^["']|["']$/g, "");
  if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_\-.]+$/.test(key)) {
    throw new Error("this does not look like a Google AI Studio API key / این شبیه کلید API گوگل نیست");
  }
  return key;
}

export function saveApiKey(slot: number, input: string): void {
  const index = slotOf(slot);
  const key = normalizeApiKey(input);
  const fp = keyFingerprint(key);
  const keys = readAll();
  const duplicate = keys.find((entry) => entry.fp === fp && entry.slot !== index);
  if (duplicate) throw new Error(`this key is already saved as key ${duplicate.slot + 1} / این کلید قبلاً در خانهٔ ${duplicate.slot + 1} ذخیره شده`);
  const encrypted = safeStorage.isEncryptionAvailable();
  const data = encrypted ? safeStorage.encryptString(key).toString("base64") : Buffer.from(key, "utf8").toString("base64");
  writeAll([...keys.filter((entry) => entry.slot !== index), { slot: index, data, encrypted, last4: key.slice(-4), fp }]);
}

export function clearApiKey(slot: number): void {
  const index = slotOf(slot);
  writeAll(readAll().filter((entry) => entry.slot !== index));
}

/** Slot metadata for the status (no key material). */
export function storedKeyInfo(): { slot: number; last4: string; encrypted: boolean; fp: string }[] {
  return readAll().map((entry) => ({ slot: entry.slot, last4: entry.last4, encrypted: entry.encrypted, fp: entry.fp }));
}

/** Plain keys, main process only. Undecryptable slots are skipped unless none is left. */
export function loadApiKeys(): RingKey[] {
  const stored = readAll();
  if (stored.length === 0) {
    throw new Error("add your Google AI Studio API key in Settings first / اول کلید API را در تنظیمات وارد کنید");
  }
  const keys: RingKey[] = [];
  let lastError: unknown = null;
  for (const entry of stored) {
    try {
      keys.push({ slot: entry.slot, key: decrypt(entry), fp: entry.fp });
    } catch (error) {
      lastError = error;
    }
  }
  if (keys.length === 0) throw lastError instanceof Error ? lastError : new Error("no usable API key");
  return keys;
}

export function loadApiKey(slot: number): RingKey {
  const found = loadApiKeys().find((entry) => entry.slot === slotOf(slot));
  if (!found) throw new Error(`key ${slot + 1} is empty / خانهٔ کلید ${slot + 1} خالی است`);
  return found;
}
