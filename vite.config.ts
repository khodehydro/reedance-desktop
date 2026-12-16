import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { RENDERER_CSP as CSP } from "./src/shared/csp";
import { assertStubsExist, edition, editionDefine, operatorStubsVite } from "./scripts/edition.mjs";

/** Studio or operator (1.0.55, scripts/edition.mjs). */
const which = edition();
if (which === "operator") assertStubsExist();

/**
 * The production renderer is loaded from `file://` inside Electron, so the CSP
 * is injected into the built HTML. The dev server (used for the browser mock
 * preview) intentionally runs without it because Vite injects inline scripts.
 */

function cspPlugin(): Plugin {
  return {
    name: "reedance-csp",
    apply: "build",
    transformIndexHtml(html) {
      return html.replace(
        "<!--CSP-->",
        `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

/** The static boot splash and the window title name the operator app in its build. */
function editionHtmlPlugin(): Plugin {
  return {
    name: "reedance-edition-html",
    transformIndexHtml(html) {
      if (which !== "operator") return html;
      const edition = '<div class="boot-edition" aria-hidden="true">Studio</div>';
      if (!html.includes(edition)) throw new Error("index.html: the splash edition label is missing");
      return html.replaceAll("Reedance Studio", "Reedance Operator").replace(edition, edition.replace(">Studio<", ">Operator<"));
    },
  };
}

/** Which source files ended up in the renderer bundle (scripts/check-edition.mjs reads it). */
function editionModulesPlugin(): Plugin {
  return {
    name: "reedance-edition-modules",
    apply: "build",
    generateBundle(_options, bundle) {
      const inputs = new Set<string>();
      for (const item of Object.values(bundle)) {
        if (item.type !== "chunk") continue;
        for (const id of item.moduleIds) {
          const relative = path.relative(__dirname, id.split("?")[0]).split(path.sep).join("/");
          if (!relative.startsWith("..") && !relative.startsWith("\0")) inputs.add(relative);
        }
      }
      const dir = path.resolve(__dirname, "dist/edition");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "renderer-inputs.json"), `${JSON.stringify({ edition: which, inputs: [...inputs].sort() }, null, 2)}\n`);
    },
  };
}

export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: which === "operator" ? [operatorStubsVite(), react(), cspPlugin(), editionHtmlPlugin(), editionModulesPlugin()] : [react(), cspPlugin(), editionModulesPlugin()],
  define: editionDefine(which),
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "src/shared"),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true,
    // The browser preview is served through a proxied *.e2b.app host, so the
    // dev server must accept it instead of rejecting unknown Host headers.
    allowedHosts: true,
    cors: true,
  },
  build: {
    outDir: path.resolve(__dirname, "dist/renderer"),
    emptyOutDir: true,
    target: "chrome130",
    assetsInlineLimit: 8192,
    rollupOptions: {
      input: path.resolve(__dirname, "src/renderer/index.html"),
    },
  },
});
