/**
 * Content-Security-Policy of the production renderer (file:// in Electron).
 * Injected into the built HTML by vite.config.ts; the reels e2e probe
 * (scripts/reels-e2e) runs under the same policy so encoder workers / wasm
 * are checked exactly as shipped.
 */
export const RENDERER_CSP = [
  "default-src 'none'",
  // wasm + blob workers: the AAC encoder fallback of the reels export (1.0.45).
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: rdmedia:",
  "media-src 'self' blob: rdmedia:",
  "font-src 'self' data:",
  "connect-src 'self' rdmedia:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "object-src 'none'",
].join("; ");
