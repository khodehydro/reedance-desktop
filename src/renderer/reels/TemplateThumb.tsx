import React, { useEffect, useRef } from "react";
import { captionAt, type ReelSpec } from "@shared/reels";
import { drawReelFrame, type ReelScene } from "./compositor";

/**
 * Live miniature of a look (1.0.68): the template / saved style drawn by the
 * real compositor with this song's lines, at a moment where a line is sung.
 */

const THUMB_SHORT = 84;

function thumbMoment(scene: ReelScene, spec: ReelSpec): number {
  const after = spec.brand.hook.trim() ? spec.brand.hookMs + 200 : 0;
  for (const line of scene.lines) {
    if (line.endMs <= spec.clip.startMs || line.startMs >= spec.clip.endMs) continue;
    const t = Math.max(after, line.startMs - spec.clip.startMs) + Math.min(1400, (line.endMs - line.startMs) * 0.55);
    if (captionAt(scene.lines, spec, t)) return t;
  }
  return Math.max(0, after + 600);
}

export function TemplateThumb({ scene, spec, ready }: { scene: ReelScene; spec: ReelSpec; ready: number }): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const landscape = scene.width > scene.height;
  const ratio = scene.width / scene.height;
  const width = landscape ? Math.round(THUMB_SHORT * ratio) : THUMB_SHORT;
  const height = landscape ? THUMB_SHORT : Math.round(THUMB_SHORT / ratio);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let alive = true;
    const handle = window.setTimeout(() => {
      if (!alive) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      const full = { ...scene, spec: { ...spec, brand: { ...spec.brand, hook: "", ctaEnabled: false } }, width: canvas.width, height: canvas.height };
      try {
        drawReelFrame(context, full, thumbMoment(full, full.spec), null);
      } catch {
        /* a thumbnail never breaks the tab */
      }
    }, 30);
    return () => {
      alive = false;
      window.clearTimeout(handle);
    };
  }, [scene, spec, width, height, ready]);
  // Twice the shown size (sharp on high-DPI screens); CSS scales it down.
  return <canvas ref={canvasRef} className="reels-thumbcanvas" width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
}
