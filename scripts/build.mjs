import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function step(label, command, args) {
  console.log(`\n▶ ${label}`);
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`\n✖ ${label} failed`);
    process.exit(result.status ?? 1);
  }
}

step("building renderer (vite)", process.execPath, [
  path.join(root, "node_modules/vite/bin/vite.js"),
  "build",
]);
step("building main + preload (esbuild)", process.execPath, [path.join(root, "scripts/build-main.mjs")]);
// Operator (1.0.55): prove that no studio code or key reached the bundles.
if ((process.env.REEDANCE_EDITION ?? "studio").trim().toLowerCase() === "operator") {
  step("checking the operator edition", process.execPath, [path.join(root, "scripts/check-edition.mjs")]);
}
console.log(`\n✓ build complete (${process.env.REEDANCE_EDITION || "studio"}) → dist/`);
