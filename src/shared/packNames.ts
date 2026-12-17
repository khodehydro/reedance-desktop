/**
 * The pack file-name rule shared by Studio, the site panel and Android
 * (1.0.35). Pure (no Node APIs) so the renderer validates the host file name
 * as the operator types it.
 *
 * A release can be hosted under
 *  - a versioned name `v<code, 6+ digits>.rdpack` (1.0.72, no hash) — then
 *    the code must equal the version inside the pack; or
 *  - a simple name such as `01.rdpack` — then the name means nothing: the
 *    version comes from inside the pack.
 * Packs are deterministic (1.0.72): the same content and version always give
 * the same bytes, so nothing needs a hash; the catalog carries the version.
 */

export const MAX_CONTENT_VERSION = 2147483647;
/** Error tags the export screens recognise (1.0.72): a built version with other bytes, or a version below the newest. */
export const VERSION_TAKEN = "VERSION_TAKEN";
export const VERSION_LOWER = "VERSION_LOWER";
export const PACK_NAME_RE = /^v([0-9]{6,10})\.rdpack$/;
/**
 * A simple (fixed) file name the operator chooses for the download host, e.g.
 * `01.rdpack` or `en-t01-s01.rdpack` (1.0.35). Same rule as the site panel
 * (`package-identity.js`): lowercase letters, digits, `-` and `_`, at most 64
 * characters before `.rdpack`, and never starting with `v` + digit (that shape
 * is reserved for versioned names, which must then be complete and correct).
 */
export const SIMPLE_PACK_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}\.rdpack$/;
const RESERVED_VERSIONED_PREFIX = /^v[0-9]/;


function baseName(fileName: string): string {
  return fileName.split(/[\\/]/).pop() ?? "";
}

/** Optional identity checks of the *file name* (a fixed name such as `01.rdpack` has none). */
export function parsePackName(fileName: string): { version: number } | null {
  const match = PACK_NAME_RE.exec(baseName(fileName));
  if (!match) return null;
  const version = Number(match[1]);
  if (!Number.isSafeInteger(version) || version < 1 || version > MAX_CONTENT_VERSION) return null;
  // Canonical padding only (v000001, never v0000001), as the panel and Android require.
  if (String(version).padStart(6, "0") !== match[1]) return null;
  return { version };
}

export function isSimplePackName(fileName: string): boolean {
  return SIMPLE_PACK_NAME_RE.test(fileName) && !RESERVED_VERSIONED_PREFIX.test(fileName);
}

export type PackFileName =
  | { type: "versioned"; version: number }
  | { type: "simple" };

/**
 * The one file-name rule shared by Studio, the panel and Android: a versioned
 * name (its version checked against the pack), or a simple name (no meaning —
 * the version comes from inside the pack). Anything else is not a pack name (null).
 */
export function classifyPackName(fileName: string): PackFileName | null {
  const versioned = parsePackName(fileName);
  if (versioned) return { type: "versioned", ...versioned };
  return isSimplePackName(fileName) ? { type: "simple" } : null;
}

/**
 * Normalise what the operator typed as the host file name: trims, lowercases
 * and adds `.rdpack` (`01` → `01.rdpack`). Throws with a bilingual message
 * when the result is not a valid simple name.
 */
export function normalizeHostFileName(raw: string): string {
  let base = raw.trim().toLowerCase();
  if (base.endsWith(".rdpack")) base = base.slice(0, -".rdpack".length);
  const name = `${base}.rdpack`;
  if (!base) throw new Error("file name is empty / نام فایل خالی است");
  if (RESERVED_VERSIONED_PREFIX.test(name)) {
    throw new Error(
      "a simple name must not start with v + digit (reserved for versioned names) / نام ساده نباید با v و عدد شروع شود (مخصوص نام نسخه‌دار است)",
    );
  }
  if (!SIMPLE_PACK_NAME_RE.test(name)) {
    throw new Error(
      "use only a–z, 0–9, - and _ (max 64, first character a letter or digit) / فقط حروف کوچک انگلیسی، عدد، - و _ (حداکثر ۶۴ حرف، حرف اول حرف یا عدد)",
    );
  }
  return name;
}

/**
 * The file name of an https package link, under the rules of the panel and
 * Android: https, a host, no credentials, no query string or fragment, and a
 * valid pack name as the last path segment.
 */
export function packageUrlName(packageUrl: string): { fileName: string; name: PackFileName } | { error: string } {
  let url: URL;
  try {
    url = new URL(packageUrl);
  } catch {
    return { error: "package link is not a valid URL" };
  }
  if (url.protocol !== "https:" || !url.hostname) return { error: "package link must be https" };
  if (url.username || url.password) return { error: "package link must not contain credentials" };
  if (url.search || url.hash) return { error: "package link must not contain a query string or fragment" };
  const fileName = decodeURIComponent(url.pathname.split("/").pop() ?? "");
  const name = classifyPackName(fileName);
  if (!name) return { error: `invalid pack file name "${fileName}" (vNNNNNN.rdpack or a simple name such as 01.rdpack)` };
  return { fileName, name };
}

