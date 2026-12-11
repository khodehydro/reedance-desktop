/**
 * Electron runner of the reels export probe (1.0.45).
 *
 *   npx tsx scripts/reels-e2e/build.ts && npx electron scripts/reels-e2e/main.cjs
 *
 * Loads e2e/reels/probe.html in a hidden window (sandboxed, context-isolated,
 * like the studio), saves the files the probe hands over to e2e/reels/out/,
 * writes e2e/reels/report.json and exits 0 when every step passed.
 */
const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, ipcMain } = require("electron");

const root = path.resolve(__dirname, "../..");
const dir = path.join(root, "e2e", "reels");
const outDir = path.join(dir, "out");
fs.mkdirSync(outDir, { recursive: true });

let finished = false;
function finish(code, report) {
  if (finished) return;
  finished = true;
  fs.writeFileSync(path.join(dir, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  app.exit(code);
}

ipcMain.handle("probe:save", (_event, name, bytes) => {
  const safe = path.basename(String(name)).replace(/[^a-zA-Z0-9._-]/g, "_");
  fs.writeFileSync(path.join(outDir, safe), Buffer.from(bytes));
});

app.whenReady().then(() => {
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 700,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.webContents.on("console-message", (event, level, message) => {
    const text = typeof event?.message === "string" ? event.message : String(message ?? "");
    if (text.startsWith("REELS_REPORT ")) {
      const report = JSON.parse(text.slice("REELS_REPORT ".length));
      finish(report.ok ? 0 : 1, report);
    } else {
      console.log(`[renderer] ${text}`);
    }
  });
  win.webContents.on("render-process-gone", (_event, details) =>
    finish(1, { ok: false, steps: [{ name: "renderer", ok: false, error: JSON.stringify(details) }] }),
  );
  setTimeout(() => finish(1, { ok: false, steps: [{ name: "timeout", ok: false, error: "no report after 15 minutes" }] }), 15 * 60 * 1000);
  void win.loadFile(path.join(dir, "probe.html"));
});
