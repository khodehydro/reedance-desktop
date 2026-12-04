/**
 * Storage of the operator's Google AI Studio API keys: any number of keys for
 * speech (TTS) and, separately, for cover images (1.0.22).
 *
 * Each key is encrypted with Electron safeStorage (Windows DPAPI: only this
 * Windows user can decrypt it) and kept in the studio database. Keys are read
 * only in the main process when a request is made; the renderer only ever
 * learns how many keys there are, their last four characters and their state.
 */
import { safeStorage } from "electron";
import type { ApiKeyKind } from "../shared/tts";
import { flushNow, getSetting, setSetting } from "./db";
import { KeyList, type KeyCodec, type KeySettings } from "./keyList";
import type { RingKey } from "./tts";

const settings: KeySettings = { get: getSetting, set: setSetting, flush: flushNow };

const codec: KeyCodec = {
  available: () => safeStorage.isEncryptionAvailable(),
  encrypt: (plain) => safeStorage.encryptString(plain),
  decrypt: (bytes) => safeStorage.decryptString(bytes),
};

export function keyList(kind: ApiKeyKind): KeyList {
  return new KeyList(kind, settings, codec);
}

export function loadApiKeys(kind: ApiKeyKind): RingKey[] {
  return keyList(kind).load();
}

export function loadApiKey(kind: ApiKeyKind, slot: number): RingKey {
  return keyList(kind).loadOne(slot);
}

export function storedKeyInfo(kind: ApiKeyKind): { slot: number; last4: string; encrypted: boolean; fp: string }[] {
  return keyList(kind).info();
}
