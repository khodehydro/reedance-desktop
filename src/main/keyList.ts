/**
 * Stored API key lists (1.0.22): any number of keys per kind, kept as one
 * JSON setting per kind. Pure logic; the OS encryption and the database are
 * passed in, so the tests run without Electron (`apiKeys.ts` wires them up).
 */
import { KEY_SLOT_MAX, type ApiKeyKind } from "../shared/tts";
import { sha256Hex } from "./util";

export interface StoredKey {
  /** Stable id, never reused while the key exists. */
  slot: number;
  /** base64 of the encrypted bytes, or of the plain key when the OS offers no encryption. */
  data: string;
  encrypted: boolean;
  last4: string;
  fp: string;
}

export interface KeyCodec {
  available(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(bytes: Buffer): string;
}

export interface KeySettings {
  get(name: string): string | null | undefined;
  set(name: string, value: string): void;
  flush(): void;
}

export interface RingKeyLike {
  slot: number;
  key: string;
  fp: string;
}

export const KEY_SETTINGS: Record<ApiKeyKind, string> = { tts: "tts.apiKeys", image: "image.apiKeys" };
/** 1.0.20 single-key setting, migrated into the speech list. */
export const LEGACY_TTS_SETTING = "tts.apiKey";

export function keyFingerprint(key: string): string {
  return sha256Hex(`reedance-tts:${key}`).slice(0, 16);
}

/** Plausible Gemini key: printable, no spaces, sensible length. */
export function normalizeApiKey(input: string): string {
  const key = input.trim().replace(/^["']|["']$/g, "");
  if (key.length < 20 || key.length > 200 || !/^[A-Za-z0-9_\-.]+$/.test(key)) {
    throw new Error("this does not look like a Google AI Studio API key / این شبیه کلید API گوگل نیست");
  }
  return key;
}

/** Several keys pasted at once: one per line, or separated by spaces, commas or semicolons. */
export function splitKeys(input: string): string[] {
  return input
    .split(/[\s,;]+/)
    .map((part) => part.trim().replace(/^["']|["']$/g, ""))
    .filter((part) => part.length > 0);
}

const label = (kind: ApiKeyKind): string => (kind === "image" ? "image" : "speech");

export class KeyList {
  constructor(
    readonly kind: ApiKeyKind,
    private readonly settings: KeySettings,
    private readonly codec: KeyCodec,
  ) {}

  private read(): StoredKey[] {
    const raw = this.settings.get(KEY_SETTINGS[this.kind]);
    let keys: StoredKey[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as StoredKey[];
        if (Array.isArray(parsed)) {
          keys = parsed.filter(
            (key) => key && typeof key.data === "string" && key.data.length > 0 && Number.isInteger(key.slot) && key.slot >= 0 && key.slot <= KEY_SLOT_MAX,
          );
        }
      } catch {
        keys = [];
      }
    }
    if (this.kind === "tts") {
      const legacy = this.settings.get(LEGACY_TTS_SETTING);
      if (legacy) {
        try {
          const old = JSON.parse(legacy) as Omit<StoredKey, "slot" | "fp">;
          if (old.data) {
            const plain = this.decrypt({ ...old, slot: 0, fp: "" }, 0);
            const fp = keyFingerprint(plain);
            if (!keys.some((key) => key.fp === fp)) {
              keys.push({ ...old, slot: keys.some((key) => key.slot === 0) ? this.nextSlot(keys) : 0, fp });
              this.write(keys);
            }
          }
        } catch {
          /* unreadable legacy value: ignore */
        }
        this.settings.set(LEGACY_TTS_SETTING, "");
        this.settings.flush();
      }
    }
    return keys.sort((a, b) => a.slot - b.slot);
  }

  private write(keys: StoredKey[]): void {
    this.settings.set(KEY_SETTINGS[this.kind], JSON.stringify([...keys].sort((a, b) => a.slot - b.slot)));
    this.settings.flush();
  }

  private nextSlot(keys: StoredKey[]): number {
    const next = keys.reduce((max, key) => Math.max(max, key.slot), -1) + 1;
    if (next > KEY_SLOT_MAX) throw new Error("too many keys");
    return next;
  }

  private decrypt(stored: StoredKey, position: number): string {
    const bytes = Buffer.from(stored.data, "base64");
    if (!stored.encrypted) return bytes.toString("utf8");
    try {
      return this.codec.decrypt(bytes);
    } catch {
      throw new Error(
        `${label(this.kind)} key ${position} could not be decrypted on this Windows account — enter it again / کلید ${position} باز نشد؛ دوباره واردش کنید`,
      );
    }
  }

  private encode(key: string): Pick<StoredKey, "data" | "encrypted"> {
    const encrypted = this.codec.available();
    return { data: encrypted ? this.codec.encrypt(key).toString("base64") : Buffer.from(key, "utf8").toString("base64"), encrypted };
  }

  /** Add one or more keys (pasted together). Keys already in this list are skipped. */
  add(input: string): { added: number; duplicates: number; invalid: number; slots: number[] } {
    const parts = splitKeys(input);
    if (parts.length === 0) throw new Error("no key entered / کلیدی وارد نشده");
    const keys = this.read();
    let duplicates = 0;
    let invalid = 0;
    const slots: number[] = [];
    let lastError: Error | null = null;
    for (const part of parts) {
      let key: string;
      try {
        key = normalizeApiKey(part);
      } catch (error) {
        invalid += 1;
        lastError = error as Error;
        continue;
      }
      const fp = keyFingerprint(key);
      if (keys.some((entry) => entry.fp === fp)) {
        duplicates += 1;
        continue;
      }
      const slot = this.nextSlot(keys);
      keys.push({ slot, ...this.encode(key), last4: key.slice(-4), fp });
      slots.push(slot);
    }
    if (slots.length === 0) {
      if (invalid > 0 && duplicates === 0 && lastError) throw lastError;
      if (duplicates > 0 && invalid === 0) {
        throw new Error(
          duplicates === 1 ? "this key is already in the list / این کلید قبلاً در فهرست هست" : "these keys are already in the list / این کلیدها قبلاً در فهرست هستند",
        );
      }
    }
    if (slots.length > 0) this.write(keys);
    return { added: slots.length, duplicates, invalid, slots };
  }

  remove(slot: number): void {
    const keys = this.read();
    if (!keys.some((entry) => entry.slot === slot)) throw new Error("this key is not stored any more / این کلید دیگر ذخیره نیست");
    this.write(keys.filter((entry) => entry.slot !== slot));
  }

  /** Metadata for the status (no key material), in list order. */
  info(): { slot: number; last4: string; encrypted: boolean; fp: string }[] {
    return this.read().map((entry) => ({ slot: entry.slot, last4: entry.last4, encrypted: entry.encrypted, fp: entry.fp }));
  }

  count(): number {
    return this.read().length;
  }

  /** Plain keys, main process only. Undecryptable keys are skipped unless none is left. */
  load(): RingKeyLike[] {
    const stored = this.read();
    if (stored.length === 0) {
      throw new Error(
        this.kind === "image"
          ? "add a Google AI Studio API key for images in Settings first (image models need billing) / اول در تنظیمات یک کلید API برای ساخت تصویر وارد کنید (مدل‌های تصویر به پرداخت نیاز دارند)"
          : "add your Google AI Studio API key in Settings first / اول کلید API را در تنظیمات وارد کنید",
      );
    }
    const keys: RingKeyLike[] = [];
    let lastError: unknown = null;
    stored.forEach((entry, index) => {
      try {
        keys.push({ slot: entry.slot, key: this.decrypt(entry, index + 1), fp: entry.fp });
      } catch (error) {
        lastError = error;
      }
    });
    if (keys.length === 0) throw lastError instanceof Error ? lastError : new Error("no usable API key");
    return keys;
  }

  loadOne(slot: number): RingKeyLike {
    const found = this.load().find((entry) => entry.slot === slot);
    if (!found) throw new Error("this key is not stored any more / این کلید دیگر ذخیره نیست");
    return found;
  }
}

/** In-memory settings + a reversible fake codec, for tests and the dev mock. */
export function memoryKeySettings(initial: Record<string, string> = {}): KeySettings & { values: Record<string, string> } {
  const values = { ...initial };
  return {
    values,
    get: (name) => values[name] ?? null,
    set: (name, value) => {
      values[name] = value;
    },
    flush: () => undefined,
  };
}
