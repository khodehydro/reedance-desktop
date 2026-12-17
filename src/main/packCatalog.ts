import fs from "node:fs";
import path from "node:path";
import {
  CATALOG_FILE_NAME,
  catalogBytes,
  reeviewCatalog,
  reetalkCatalog,
  songCatalog,
  type CatalogCover,
  type CatalogKind,
  type PackCatalog,
  type PackFacts,
} from "../shared/catalog";
import type { PublishedReeview } from "../shared/reeview";
import type { Lesson, ReetalkDialogue } from "../shared/types";
import { packStorage } from "../shared/packMedia";
import { decryptPack, parsePackHeader } from "./crypto/pack";
import { readZipStrict, ZIP_MAX_TOTAL, type ZipProfile } from "./crypto/zip";
import { assertInside, writeFileAtomic } from "./paths";
import { sha256Hex } from "./util";

/**
 * `catalog.json` next to every pack (1.0.73, src/shared/catalog.ts): the
 * record is built from the written `.rdpack` only — decrypted, unzipped and
 * read like the Android app reads it — so it can never disagree with the file.
 */

const PROFILE: Record<CatalogKind, ZipProfile> = { song: "lesson", reetalk: "reetalk", reeview: "reeview" };
const CONTENT: Record<CatalogKind, string> = { song: "lesson.json", reetalk: "dialogue.json", reeview: "reeview.json" };
const COVER_MIME = { "cover.jpg": "image/jpeg", "cover.png": "image/png", "cover.webp": "image/webp" } as const;

/** The catalog record of a pack (bytes of the `.rdpack` and its file name). */
export function catalogForPack(kind: CatalogKind, pack: Buffer, fileName: string, aesKey: Buffer): PackCatalog {
  const header = parsePackHeader(pack);
  const zip = readZipStrict(decryptPack(pack, aesKey).plaintext, ZIP_MAX_TOTAL, PROFILE[kind]);
  const json = zip.files[CONTENT[kind]];
  if (!json) throw new Error(`the pack has no ${CONTENT[kind]}`);
  const content = JSON.parse(json.toString("utf8")) as unknown;
  const coverName = (Object.keys(COVER_MIME) as (keyof typeof COVER_MIME)[]).find((name) => zip.files[name]);
  const cover: CatalogCover | null = coverName
    ? { fileName: coverName, mimeType: COVER_MIME[coverName], sizeBytes: zip.files[coverName].length, sha256: sha256Hex(zip.files[coverName]) }
    : null;
  const storage = packStorage(kind, content, Object.fromEntries(zip.entries.map((entry) => [entry.name, entry.size])));
  const facts: PackFacts = {
    fileName,
    sizeBytes: pack.length,
    sha256: sha256Hex(pack),
    encryptionKeyId: header.keyId,
    entries: zip.entries.map((entry) => ({ name: entry.name, sizeBytes: entry.size })),
    storage: { keptBytes: storage.keptBytes, removableBytes: storage.removableBytes },
    cover,
  };
  if (kind === "song") return songCatalog(content as Lesson, facts);
  if (kind === "reetalk") return reetalkCatalog(content as ReetalkDialogue, facts);
  return reeviewCatalog(content as PublishedReeview, facts);
}

/** Write `<dir>/catalog.json` for a pack (unchanged bytes are left alone). Returns the path and the record. */
export function writePackCatalog(
  dir: string,
  kind: CatalogKind,
  pack: Buffer,
  fileName: string,
  aesKey: Buffer,
): { catalogPath: string; catalog: PackCatalog; json: string } {
  const catalog = catalogForPack(kind, pack, fileName, aesKey);
  const json = catalogBytes(catalog);
  const catalogPath = assertInside(dir, path.join(dir, CATALOG_FILE_NAME));
  const same = fs.existsSync(catalogPath) && fs.readFileSync(catalogPath, "utf8") === json;
  if (!same) writeFileAtomic(catalogPath, json, 0o644);
  return { catalogPath, catalog, json };
}
