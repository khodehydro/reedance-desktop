/**
 * LRCLIB (https://lrclib.net, 1.0.42): free, keyless synced-lyrics search.
 *
 * Called only when the operator presses the LRCLIB button on the song
 * timeline: the song title / artist (editable in the dialog) and the audio
 * duration are sent, nothing else. Requests are sequential, identify the
 * studio in `User-Agent` (as the API asks) and a 429 is reported with its
 * `Retry-After` instead of being retried. Only the LRC timestamps are used —
 * the renderer pairs them with the project's own lines (src/shared/lrc.ts).
 */
import type { LrclibQuery, LrclibRecord } from "../shared/types";

export const LRCLIB_BASE = "https://lrclib.net";
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_RESULTS = 20;

export type LrclibFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

export function lrclibUserAgent(version: string): string {
  return `Reedance Studio ${version} (https://github.com/khodehydro/reedance-desktop)`;
}

function cleanQuery(query: LrclibQuery): Required<Pick<LrclibQuery, "trackName" | "artistName">> & { albumName: string; durationSec: number | null } {
  const text = (value: unknown, field: string, required: boolean): string => {
    if (value === undefined || value === null) value = "";
    if (typeof value !== "string") throw new Error(`${field} must be text`);
    const trimmed = value.replace(/\s+/g, " ").trim();
    if (trimmed.length > 200) throw new Error(`${field} is too long`);
    if (required && !trimmed) throw new Error(`${field} is required`);
    return trimmed;
  };
  const duration = query.durationSec;
  return {
    trackName: text(query.trackName, "track name", true),
    artistName: text(query.artistName, "artist name", false),
    albumName: text(query.albumName, "album name", false),
    durationSec: typeof duration === "number" && Number.isFinite(duration) && duration >= 1 && duration <= 3600 ? Math.round(duration) : null,
  };
}

function toRecord(value: unknown): LrclibRecord | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "number") return null;
  const str = (key: string): string => (typeof row[key] === "string" ? (row[key] as string).slice(0, 300) : "");
  const synced = typeof row.syncedLyrics === "string" && row.syncedLyrics.trim() ? row.syncedLyrics.slice(0, 400_000) : null;
  return {
    id: row.id,
    trackName: str("trackName") || str("name"),
    artistName: str("artistName"),
    albumName: str("albumName"),
    durationSec: typeof row.duration === "number" ? row.duration : null,
    instrumental: row.instrumental === true,
    hasPlainLyrics: typeof row.plainLyrics === "string" && row.plainLyrics.trim().length > 0,
    syncedLyrics: synced,
  };
}

async function getJson(fetcher: LrclibFetch, url: string, userAgent: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(url, { headers: { "User-Agent": userAgent, Accept: "application/json" }, signal: controller.signal });
  } catch (error) {
    const aborted = controller.signal.aborted;
    throw new Error(
      aborted
        ? "LRCLIB did not answer in time · LRCLIB جواب نداد؛ بعداً دوباره امتحان کنید"
        : `LRCLIB is not reachable (${error instanceof Error ? error.message : String(error)}) · اتصال به LRCLIB برقرار نشد؛ اینترنت را بررسی کنید`,
    );
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 404) return null;
  if (response.status === 429 || response.status === 503) {
    const wait = Number(response.headers.get("retry-after") ?? "");
    const seconds = Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : 60;
    throw new Error(`LRCLIB asks to wait ${seconds} s before the next search · LRCLIB می‌خواهد ${seconds} ثانیه صبر کنید`);
  }
  if (!response.ok) throw new Error(`LRCLIB answered ${response.status} · LRCLIB خطای ${response.status} داد`);
  const length = Number(response.headers.get("content-length") ?? "0");
  if (length > MAX_BYTES) throw new Error("LRCLIB answer is too large");
  const body = await response.text();
  if (body.length > MAX_BYTES) throw new Error("LRCLIB answer is too large");
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw new Error("LRCLIB answer is not JSON");
  }
}

/**
 * Search LRCLIB. With a duration, the exact-signature `/api/get` (±2 s) comes
 * first; then `/api/search` by title + artist; if both find nothing, a free
 * `q` search. Records with synced lyrics come first, closest duration first.
 */
export async function searchLrclib(query: LrclibQuery, options: { version: string; fetch?: LrclibFetch; base?: string }): Promise<LrclibRecord[]> {
  const clean = cleanQuery(query);
  const fetcher: LrclibFetch = options.fetch ?? ((url, init) => fetch(url, init));
  const base = options.base ?? LRCLIB_BASE;
  const userAgent = lrclibUserAgent(options.version);
  const found = new Map<number, LrclibRecord>();
  const add = (value: unknown): void => {
    for (const item of Array.isArray(value) ? value : value ? [value] : []) {
      const record = toRecord(item);
      if (record && !found.has(record.id)) found.set(record.id, record);
    }
  };
  const params = (entries: Record<string, string>): string => new URLSearchParams(Object.entries(entries).filter(([, value]) => value !== "")).toString();

  if (clean.durationSec !== null && clean.artistName) {
    add(await getJson(fetcher, `${base}/api/get?${params({ track_name: clean.trackName, artist_name: clean.artistName, album_name: clean.albumName, duration: String(clean.durationSec) })}`, userAgent));
  }
  add(await getJson(fetcher, `${base}/api/search?${params({ track_name: clean.trackName, artist_name: clean.artistName })}`, userAgent));
  if (!found.size) {
    add(await getJson(fetcher, `${base}/api/search?${params({ q: `${clean.trackName} ${clean.artistName}`.trim() })}`, userAgent));
  }
  const target = clean.durationSec;
  return [...found.values()]
    .sort((a, b) => {
      const synced = Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics);
      if (synced) return synced;
      if (target === null) return 0;
      return Math.abs((a.durationSec ?? 1e9) - target) - Math.abs((b.durationSec ?? 1e9) - target);
    })
    .slice(0, MAX_RESULTS);
}
