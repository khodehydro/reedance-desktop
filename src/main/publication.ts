import type { PublicationOutcome } from "../shared/types";
import { audit, flushNow, get, run, scalar } from "./db";
import { exportRow } from "./projects";
import { nowIso, sha256Hex } from "./util";
import { packageUrlName } from "../shared/packNames";

/**
 * Publication check (1.0.73: there are no manifests and no signatures): the
 * owner gives the link the panel serves for a version, the Studio downloads
 * that `.rdpack` and records the version as published only when the bytes are
 * exactly the archived file. A published version can never get other bytes.
 */

const MAX_PACK_DOWNLOAD = 256 * 1024 * 1024;

/** Fetch while refusing to be redirected to a different origin. */
async function fetchSameOrigin(url: URL, maxBytes: number): Promise<{ bytes: Buffer; finalUrl: string }> {
  let current = url;
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current.toString(), {
      redirect: "manual",
      headers: { "cache-control": "no-cache" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error(`redirect without a location (HTTP ${response.status})`);
      const next = new URL(location, current);
      if (next.origin !== url.origin) throw new Error("redirected to a host outside the link's origin");
      if (next.protocol !== "https:") throw new Error("redirected to a non-HTTPS URL");
      current = next;
      continue;
    }
    if (!response.ok) throw new Error(`host answered HTTP ${response.status}`);
    const length = Number(response.headers.get("content-length") ?? "0");
    if (length > maxBytes) throw new Error("remote file is larger than the allowed limit");
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) throw new Error("remote file is larger than the allowed limit");
    return { bytes: Buffer.from(arrayBuffer), finalUrl: current.toString() };
  }
  throw new Error("too many redirects");
}

function assertHttpsPackUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("pack link is not a valid URL");
  }
  if (url.protocol !== "https:") throw new Error("pack link must use HTTPS");
  if (url.username || url.password) throw new Error("pack link must not contain credentials");
  if (url.hash) throw new Error("pack link must not contain a fragment");
  // Same link rule as the panel and Android: no query, and a versioned or simple pack name (1.0.35).
  const link = packageUrlName(url.toString());
  if ("error" in link) throw new Error(link.error);
  return url;
}

/**
 * Download the hosted `.rdpack` (the link given to the panel) and compare it
 * byte for byte (sha256 + size) with the archived version.
 */
export async function publishExport(exportId: string, packUrlRaw: string): Promise<PublicationOutcome> {
  const row = exportRow(exportId);
  if (!row) throw new Error("export not found");
  const packUrl = assertHttpsPackUrl(packUrlRaw);
  const pack = await fetchSameOrigin(packUrl, MAX_PACK_DOWNLOAD);
  const remotePackSha = sha256Hex(pack.bytes);
  if (remotePackSha !== row.pack_sha256) {
    // A simple host name (01.rdpack, 1.0.35) is overwritten per release: say which version the host serves.
    const served = get<{ version_code: number }>("SELECT version_code FROM exports WHERE song_id = ? AND pack_sha256 = ?", [
      row.song_id,
      remotePackSha,
    ]);
    if (served) {
      throw new Error(
        `the host serves v${served.version_code} of this content, not this version (upload the new file or wait for the host cache) / روی هاست هنوز نسخهٔ ${served.version_code} است`,
      );
    }
    if (pack.bytes.length !== row.pack_size) throw new Error("the hosted pack has a different size than this version");
    throw new Error("the hosted pack is not this version (sha256 differs)");
  }
  const timestamp = nowIso();
  const alreadyPublished = scalar<number>("SELECT COUNT(*) FROM publications WHERE export_id = ?", [exportId]) ?? 0;
  run(
    `INSERT INTO publications(export_id, pack_url, remote_pack_sha256, verified_at, published_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(export_id) DO UPDATE SET pack_url = excluded.pack_url, remote_pack_sha256 = excluded.remote_pack_sha256,
       verified_at = excluded.verified_at, published_at = excluded.published_at`,
    [exportId, packUrl.toString(), remotePackSha, timestamp, timestamp],
  );
  audit(exportId, alreadyPublished ? "publication-reverified" : "published", "operator", {
    packUrl: packUrl.toString(),
    remotePackSha256: remotePackSha,
  });
  flushNow();
  return { exportId, packUrl: packUrl.toString(), remotePackSha256: remotePackSha, verifiedAt: timestamp, publishedAt: timestamp };
}

export function publicationFor(exportId: string) {
  return get<{ pack_url: string; remote_pack_sha256: string; published_at: string }>(
    "SELECT pack_url, remote_pack_sha256, published_at FROM publications WHERE export_id = ?",
    [exportId],
  );
}
