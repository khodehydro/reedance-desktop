/**
 * Which browser permissions the Studio window gets (1.0.49).
 *
 * Everything is refused except the microphone (audio only, never the camera)
 * for the Studio's own page: the packaged file:// renderer or, in development,
 * the Vite dev server. It is used by the voices recorder. Pure, so it is
 * tested without Electron.
 */

function sameOrigin(url: string, base: string): boolean {
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

/** The Studio's own renderer page. */
export function isStudioPage(url: string | undefined, devUrl?: string): boolean {
  if (!url) return false;
  if (url.startsWith("file://")) return true;
  return !!devUrl && sameOrigin(url, devUrl);
}

/** `session.setPermissionRequestHandler`: getUserMedia({ audio }) from the Studio page only. */
export function allowPermissionRequest(
  permission: string,
  details: { mediaTypes?: readonly string[]; requestingUrl?: string } | undefined,
  devUrl?: string,
): boolean {
  if (permission !== "media") return false;
  const types = details?.mediaTypes ?? [];
  if (types.length === 0 || types.some((type) => type !== "audio")) return false;
  return isStudioPage(details?.requestingUrl, devUrl);
}

/** `session.setPermissionCheckHandler`: lets the page list microphones with their names; never the camera. */
export function allowPermissionCheck(
  permission: string,
  requestingOrigin: string | undefined,
  details: { mediaType?: string; requestingUrl?: string } | undefined,
  devUrl?: string,
): boolean {
  if (permission !== "media") return false;
  if (details?.mediaType === "video") return false;
  return isStudioPage(details?.requestingUrl || requestingOrigin, devUrl);
}
