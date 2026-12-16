import path from "node:path";
import { BrowserWindow, Menu, app, dialog, nativeImage, session, shell } from "electron";
import { CH } from "../shared/ipc";
import { allowPermissionCheck, allowPermissionRequest } from "./permissions";
import { closeDatabase, flushNow, openDatabase } from "./db";
import { purgePackManifests } from "./songPacks";
import { getSettings } from "./settings";
import { registerIpc } from "./ipc";
import { autoSyncCancel } from "./autoSync";
import { ensureStudioKeys } from "./keys";
import { ensureDirs } from "./paths";
import { registerMediaProtocol, registerMediaScheme } from "./protocol";
import { nextZoomLevel, zoomKeyAction, type ZoomAction } from "./zoom";
import { APP_NAME, IS_OPERATOR } from "../shared/edition";
import type { AppCommand } from "../shared/types";

const isDev = process.env.REEDANCE_DEV === "1";
const isSmokeTest = process.argv.includes("--smoke-test");

// A single instance keeps one SQLite writer and one archive scanner.
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

registerMediaScheme();

function sendCommand(command: AppCommand): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(CH.appCommand, command);
  }
}

function applyZoom(action: ZoomAction): void {
  const contents = BrowserWindow.getFocusedWindow()?.webContents ?? BrowserWindow.getAllWindows()[0]?.webContents;
  if (contents) contents.setZoomLevel(nextZoomLevel(contents.getZoomLevel(), action));
}

function buildMenu(): void {
  const isMac = process.platform === "darwin";
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    {
      label: "File",
      submenu: [
        { label: "Import draft…", accelerator: "CmdOrCtrl+O", click: () => sendCommand("import-draft") },
        { label: "New project…", accelerator: "CmdOrCtrl+N", click: () => sendCommand("new-project") },
        { label: "Open work package (.rdwork)…", accelerator: "CmdOrCtrl+Shift+O", click: () => sendCommand("import-work") },
        { type: "separator" },
        ...(IS_OPERATOR
          ? []
          : ([{ label: "Statistics", accelerator: "CmdOrCtrl+Shift+S", click: () => sendCommand("open-stats") }] as Electron.MenuItemConstructorOptions[])),
        { label: "Settings…", accelerator: "CmdOrCtrl+,", click: () => sendCommand("open-settings") },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        ...(isDev ? ([{ role: "toggleDevTools" }] as Electron.MenuItemConstructorOptions[]) : []),
        { type: "separator" },
        // The keys are handled in before-input-event (see zoom.ts); the menu only shows them.
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", registerAccelerator: false, click: () => applyZoom("reset") },
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", registerAccelerator: false, click: () => applyZoom("in") },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", registerAccelerator: false, click: () => applyZoom("out") },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Contract & help",
          click: () => {
            void shell.openExternal("https://github.com/khodehydro/reedance/blob/main/docs/architecture/WINDOWS_AGENT.md");
          },
        },
        {
          label: `About ${APP_NAME}`,
          click: () => {
            void dialog.showMessageBox({
              type: "info",
              title: APP_NAME,
              message: `${APP_NAME} ${app.getVersion()}`,
              detail: IS_OPERATOR
                ? "The song operator's app of the Reedance learning platform.\nImport the song draft, add the audio, cover and story audio, sync every line (Whisper or by hand), write with Gemini, record the teacher voices and check everything in the simulators. When the song is ready, save one encrypted work package (.rdwork) with your name and hand it to the studio.\n\nDeveloped with ❤️ by HYDRO team"
                : "Content studio for the Reedance learning platform.\nImport an AI-authored .rddraft.json, select the song audio from this computer, sync every lyric line on the waveform timeline, review, and export an encrypted .rdpack (the pack alone plus a cover next to it; the version is inside the pack, and an optional simple file name such as 01.rdpack for the download host).\n\nDeveloped with ❤️ by HYDRO team",
              buttons: ["OK"],
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(): BrowserWindow {
  const iconPath = path.join(app.getAppPath(), "build", "icon.png");
  const window = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    // The brand blue of the splash (index.html), so the very first frame is already the splash, as on Android.
    backgroundColor: "#0090FF",
    title: APP_NAME,
    icon: nativeImage.createFromPath(iconPath),
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "..", "preload", "index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: isDev,
      spellcheck: false,
      webviewTag: false,
      navigateOnDragDrop: false,
    },
  });

  // Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 on any layout and on the keypad.
  window.webContents.on("before-input-event", (event, input) => {
    const action = zoomKeyAction(input);
    if (!action) return;
    event.preventDefault();
    window.webContents.setZoomLevel(nextZoomLevel(window.webContents.getZoomLevel(), action));
  });

  window.once("ready-to-show", () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    const devUrl = process.env.REEDANCE_DEV_URL;
    if (isDev && devUrl && url.startsWith(devUrl)) return;
    if (url.startsWith("file://")) return;
    event.preventDefault();
  });

  window.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });

  const devUrl = process.env.REEDANCE_DEV_URL;
  if (isDev && devUrl) {
    void window.loadURL(devUrl);
  } else {
    void window.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  }

  if (isSmokeTest) {
    window.webContents.once("did-finish-load", () => {
      console.log("SMOKE_OK: renderer loaded");
      setTimeout(() => app.quit(), 1500);
    });
    window.webContents.on("render-process-gone", (_event, details) => {
      console.error("SMOKE_FAIL: renderer gone", details.reason);
      app.exit(1);
    });
  }

  return window;
}

app.on("web-contents-created", (_event, contents) => {
  contents.on("will-navigate", (event, url) => {
    if (isDev && process.env.REEDANCE_DEV_URL && url.startsWith(process.env.REEDANCE_DEV_URL)) return;
    if (url.startsWith("file://") || url.startsWith("rdmedia://")) return;
    event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
});

app.on("second-instance", () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window) {
    if (window.isMinimized()) window.restore();
    window.focus();
  }
});

app.whenReady().then(async () => {
  try {
    ensureDirs();
    await openDatabase();
    // Keys are provisioned by the app itself: exporting must never ask the
    // operator to create or pick key material.
    // The operator app (1.0.55) has no pack keys and writes no packs.
    if (!IS_OPERATOR) {
      try {
        ensureStudioKeys();
      } catch (error) {
        console.error("could not provision the studio keys", error);
      }
      // Songs (1.0.28) and ReeTalk (1.0.34) ship as a bare .rdpack: drop the old latest.json/manifests/.
      try {
        purgePackManifests(getSettings().archiveDir);
      } catch (error) {
        console.error("could not remove old pack manifests", error);
      }
    }
    // Everything is refused except the microphone for the Studio page itself (voices recorder, 1.0.49).
    const permissionDevUrl = isDev ? process.env.REEDANCE_DEV_URL : undefined;
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) =>
      callback(allowPermissionRequest(permission, details as { mediaTypes?: string[]; requestingUrl?: string }, permissionDevUrl)),
    );
    session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) =>
      allowPermissionCheck(permission, requestingOrigin, details as { mediaType?: string; requestingUrl?: string }, permissionDevUrl),
    );
    registerMediaProtocol();
    registerIpc();
    buildMenu();
    createWindow();
    if (isSmokeTest) {
      console.log("SMOKE_DB_OK");
    }
  } catch (error) {
    console.error("failed to start the studio", error);
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      `${error instanceof Error ? error.message : String(error)}\n\nThe local studio database could not be opened.`,
    );
    app.exit(1);
  }

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  // Stop a running whisper-cli / model download; a partial download resumes later.
  autoSyncCancel();
  try {
    flushNow();
  } catch (error) {
    console.error("failed to flush database at quit", error);
  }
});

app.on("will-quit", () => {
  try {
    closeDatabase();
  } catch (error) {
    console.error("failed to close database", error);
  }
});
