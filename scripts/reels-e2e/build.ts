/**
 * Bundles the reels export probe for the real-Electron e2e (1.0.45):
 * e2e/reels/probe.html + probe.js (ESM, code-split like the app so the AAC
 * fallback loads as its own chunk) under the production CSP.
 *
 *   npx tsx scripts/reels-e2e/build.ts
 */
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { RENDERER_CSP } from "../../src/shared/csp";

const root = path.resolve(__dirname, "../..");
const out = path.join(root, "e2e", "reels");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

void build({
  entryPoints: [path.join(root, "scripts/reels-e2e/probe.ts")],
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: "chrome130",
  outdir: out,
  alias: { "@shared": path.join(root, "src/shared") },
  // The AAC worker bundle probes for node's worker_threads inside a try/catch.
  external: ["worker_threads"],
  logLevel: "info",
}).then(() => {
  fs.writeFileSync(
    path.join(out, "probe.html"),
    `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${RENDERER_CSP}" />
    <title>reels probe</title>
  </head>
  <body>
    <script type="module" src="./probe.js"></script>
  </body>
</html>
`,
  );
  console.log(`probe written to ${out}`);
});
