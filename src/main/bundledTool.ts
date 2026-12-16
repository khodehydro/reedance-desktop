import fs from "node:fs";
import path from "node:path";

/**
 * Where a program that ships with the installer lives (`resources/<dir>/<exe>`), with an environment
 * override for tests and development, and `vendor/<dir>` in a checkout (filled by scripts/fetch-*.mjs).
 * Used by ffmpeg (1.0.52) and the song downloader (spotDL + Deno, 1.0.64).
 */
export function bundledTool(dir: string, exeBase: string, envVar?: string): string | null {
  const exe = process.platform === "win32" ? `${exeBase}.exe` : exeBase;
  const candidates: string[] = [];
  const override = envVar ? process.env[envVar] : undefined;
  if (override && override.trim()) candidates.push(path.resolve(override));
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resources) candidates.push(path.join(resources, dir, exe));
  candidates.push(path.resolve(__dirname, "..", "..", "vendor", dir, exe));
  candidates.push(path.resolve(process.cwd(), "vendor", dir, exe));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* try the next one */
    }
  }
  return null;
}

/** The folder a bundled tool came from (its BUILD.json sits there). */
export function bundledToolDir(dir: string): string | null {
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    resources ? path.join(resources, dir) : null,
    path.resolve(__dirname, "..", "..", "vendor", dir),
    path.resolve(process.cwd(), "vendor", dir),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (fs.statSync(candidate).isDirectory()) return candidate;
    } catch {
      /* next */
    }
  }
  return null;
}
