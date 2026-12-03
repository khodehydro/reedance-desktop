/**
 * Storage of the operator's Google AI Studio API key (Studio 1.0.20).
 *
 * The key is encrypted with Electron safeStorage (Windows DPAPI: only this
 * Windows user can decrypt it) and kept in the studio database. It is read
 * only in the main process when a request is made; the renderer only ever
 * learns whether a key exists and its last four characters.
 */
import { safeStorage } from "electron";
import { flushNow, getSetting, setSetting } from "./db";

const KEY_SETTING = "tts.apiKey";

interface StoredKey {
  /** base64 of the encrypted bytes, or of the plain key when the OS offers no encryption. */
  data: string;
  encrypted: boolean;
  last4: string;
}

function read(): StoredKey | null {
  const raw = getSetting(KEY_SETTING);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as StoredKey;
    return typeof value.data === "string" && value.data.length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Plausible Gemini key: printable, no spaces, sensible length. */
export function normalizeApiKey(input: string): string {
  const key = input.trim().replace(/^["']|["']$/g, "");
  if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_\-.]+$/.test(key)) {
    throw new Error("this does not look like a Google AI Studio API key / این شبیه کلید API گوگل نیست");
  }
  return key;
}

export function saveApiKey(input: string): void {
  const key = normalizeApiKey(input);
  const encrypted = safeStorage.isEncryptionAvailable();
  const data = encrypted ? safeStorage.encryptString(key).toString("base64") : Buffer.from(key, "utf8").toString("base64");
  const stored: StoredKey = { data, encrypted, last4: key.slice(-4) };
  setSetting(KEY_SETTING, JSON.stringify(stored));
  flushNow();
}

export function clearApiKey(): void {
  setSetting(KEY_SETTING, "");
  flushNow();
}

export function apiKeyInfo(): { configured: boolean; last4: string | null; encrypted: boolean } {
  const stored = read();
  return stored ? { configured: true, last4: stored.last4, encrypted: stored.encrypted } : { configured: false, last4: null, encrypted: false };
}

/** The plain key, main process only. Throws a clear message when none is stored. */
export function loadApiKey(): string {
  const stored = read();
  if (!stored) throw new Error("add your Google AI Studio API key in Settings first / اول کلید API را در تنظیمات وارد کنید");
  const bytes = Buffer.from(stored.data, "base64");
  if (!stored.encrypted) return bytes.toString("utf8");
  try {
    return safeStorage.decryptString(bytes);
  } catch {
    throw new Error("the saved API key could not be decrypted on this Windows account — enter it again / کلید ذخیره‌شده باز نشد؛ دوباره واردش کنید");
  }
}
