import { build } from "esbuild";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertStubsExist, edition, editionDefine, operatorStubsEsbuild } from "./edition.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Main + preload are bundled to CommonJS and keep Node dependencies external so
 * electron-builder ships them from `node_modules`. `sql.js` needs its wasm
 * beside the bundle, so it is copied into dist/main.
 *
 * Exception (1.0.57): `@noble/*` (the post-quantum work-package crypto) is
 * ESM-only, so it is bundled into the CommonJS main instead of required.
 */
function nodeModulesExternal() {
  return {
    name: "node-modules-external",
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, (args) => {
        // Entry points and absolute paths (Windows: "D:\\…" also starts with a letter) are not packages.
        if (args.kind === "entry-point" || path.isAbsolute(args.path)) return undefined;
        if (args.path.startsWith("@noble/")) return undefined;
        return { path: args.path, external: true };
      });
    },
  };
}
const which = edition();
if (which === "operator") assertStubsExist();
console.log(`edition: ${which}`);

const result = await build({
  entryPoints: [path.join(root, "src/main/index.ts"), path.join(root, "src/preload/index.ts")],
  outdir: path.join(root, "dist"),
  outbase: path.join(root, "src"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  sourcemap: false,
  logLevel: "info",
  define: {
    "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production"),
    ...editionDefine(which),
  },
  // Operator (1.0.55): studio-only modules are replaced by their stubs.
  plugins: [...(which === "operator" ? [operatorStubsEsbuild()] : []), nodeModulesExternal()],
  metafile: true,
});

// Which source files ended up in the bundles (scripts/check-edition.mjs reads it).
mkdirSync(path.join(root, "dist/edition"), { recursive: true });
writeFileSync(
  path.join(root, "dist/edition/main-inputs.json"),
  `${JSON.stringify({ edition: which, inputs: Object.keys(result.metafile.inputs).sort() }, null, 2)}\n`,
);

mkdirSync(path.join(root, "dist/main"), { recursive: true });
copyFileSync(path.join(root, "node_modules/sql.js/dist/sql-wasm.wasm"), path.join(root, "dist/main/sql-wasm.wasm"));
console.log("main + preload built, sql-wasm.wasm copied");
