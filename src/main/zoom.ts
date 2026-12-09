/**
 * Page zoom from the keyboard (1.0.36).
 *
 * Electron's `zoomIn` menu role listens for "CommandOrControl+Plus", which on
 * most keyboards only fires with Shift held (Ctrl+Shift+=). Ctrl+= — the key
 * people actually press, the same key as Ctrl+- — did nothing. The zoom keys
 * are therefore matched on the physical key (`input.code`), which also works
 * with a Persian or any other keyboard layout, and on the numeric keypad.
 */

export type ZoomAction = "in" | "out" | "reset";

export interface ZoomKeyInput {
  type: string;
  key: string;
  code: string;
  control: boolean;
  meta: boolean;
  alt: boolean;
}

export const ZOOM_STEP = 0.5;
export const ZOOM_MIN = -3;
export const ZOOM_MAX = 4;

export function zoomKeyAction(input: ZoomKeyInput, isMac = process.platform === "darwin"): ZoomAction | null {
  if (input.type !== "keyDown" || input.alt) return null;
  const modifier = isMac ? input.meta : input.control;
  if (!modifier) return null;
  switch (input.code) {
    case "Equal":
    case "NumpadAdd":
      return "in";
    case "Minus":
    case "NumpadSubtract":
      return "out";
    case "Digit0":
    case "Numpad0":
      return "reset";
    default:
      break;
  }
  // Layouts that put + / - elsewhere: fall back to the produced character.
  if (input.key === "+" || input.key === "=") return "in";
  if (input.key === "-" || input.key === "_") return "out";
  return null;
}

export function nextZoomLevel(current: number, action: ZoomAction): number {
  if (action === "reset") return 0;
  const next = current + (action === "in" ? ZOOM_STEP : -ZOOM_STEP);
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(next * 2) / 2));
}
