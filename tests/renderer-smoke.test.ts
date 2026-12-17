import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

/**
 * Renderer smoke test.
 *
 * The real app runs inside Electron, but a crash on the very first render would
 * make the installer useless, so the renderer is bundled exactly like the
 * production build (CSS dropped, React in production mode) and mounted in jsdom
 * against the in-memory mock bridge. It proves the shell, the splash, the
 * library screen and the IPC-free mock path all mount without throwing.
 */
const repo = path.join(__dirname, "..");

async function bundle(): Promise<string> {
  const result = await build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import App from "./src/renderer/App";
        export function mount(element) {
          createRoot(element).render(React.createElement(App));
        }
      `,
      resolveDir: repo,
      sourcefile: "smoke-entry.tsx",
      loader: "tsx",
    },
    absWorkingDir: repo,
    bundle: true,
    write: false,
    format: "iife",
    globalName: "ReedanceApp",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    loader: { ".css": "empty", ".png": "dataurl", ".woff2": "empty", ".woff": "empty" },
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@shared": path.join(repo, "src/shared") },
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

let bundled: Promise<string> | null = null;

/** Bundles the renderer once and mounts it in a fresh jsdom window at `url`. */
async function boot(url: string) {
  bundled ??= bundle();
  const code = await bundled;

  const dom = new JSDOM(
    `<!doctype html><html lang="fa" dir="rtl"><head></head><body><div id="root"></div><div id="boot-splash"></div></body></html>`,
    { runScripts: "dangerously", pretendToBeVisual: true, url },
  );
  const { window } = dom;

  // jsdom has no canvas/AudioContext; the library screen does not use them, but
  // the modules import them lazily, so tiny stubs keep the mount deterministic.
  const stubs: Record<string, unknown> = {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    createObjectURL: () => "blob:mock",
    revokeObjectURL: () => undefined,
    // Chromium/Electron has it; jsdom's window does not (the editors clone drafts with it).
    structuredClone: (value: unknown) => structuredClone(value),
  };
  for (const [key, value] of Object.entries(stubs)) {
    if (!(key in window)) (window as unknown as Record<string, unknown>)[key] = value;
  }
  (window as unknown as { URL: typeof URL }).URL.createObjectURL = stubs.createObjectURL as () => string;
  (window as unknown as { URL: typeof URL }).URL.revokeObjectURL = stubs.revokeObjectURL as () => void;

  // Canvas + WebAudio are Electron-only in the real app; jsdom has neither, so
  // the waveform tab gets recording stubs instead of failing to mount.
  const drawn: string[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "measureText") return () => ({ width: 12 });
        if (prop === "createLinearGradient") return () => ({ addColorStop() {} });
        return (...args: unknown[]) => {
          drawn.push(String(prop));
          void args;
        };
      },
      set: () => true,
    },
  );
  (window.HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx;
  class FakeAudioContext {
    sampleRate = 44100;
    destination = {};
    close(): Promise<void> {
      return Promise.resolve();
    }
    async decodeAudioData(): Promise<unknown> {
      // Same length as the mock bridge's 24 s demo audio.
      const length = 8000 * 24;
      return {
        length,
        duration: 24,
        numberOfChannels: 1,
        sampleRate: 8000,
        getChannelData: () => new Float32Array(length).map((_, index) => Math.sin(index / 9) * 0.5),
      };
    }
  }
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  (window.HTMLMediaElement.prototype as unknown as { play: () => Promise<void> }).play = () => Promise.resolve();
  (window.HTMLMediaElement.prototype as unknown as { pause: () => void }).pause = () => undefined;

  // jsdom has no layout: give the timeline viewport and mini-map a real box
  // (800 × 200 at y = 100) so pointer → time mapping can be exercised.
  const originalRect = window.HTMLElement.prototype.getBoundingClientRect;
  (window.HTMLElement.prototype as unknown as { getBoundingClientRect: () => unknown }).getBoundingClientRect = function (this: HTMLElement) {
    if (this.classList.contains("tl-viewport")) return { left: 0, top: 100, right: 800, bottom: 300, width: 800, height: 200, x: 0, y: 100 };
    if (this.tagName === "CANVAS" && this.parentElement?.classList.contains("tl-overview")) {
      return { left: 0, top: 310, right: 800, bottom: 340, width: 800, height: 30, x: 0, y: 310 };
    }
    return originalRect.call(this);
  };

  const errors: string[] = [];
  window.addEventListener("error", (event: ErrorEvent) => errors.push(String(event.message)));
  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => errors.push(String(event.reason)));

  window.eval(`${code}\n;window.__mountReedance = ReedanceApp.mount;`);
  const mount = (window as unknown as { __mountReedance?: (el: Element) => void }).__mountReedance;
  assert.ok(typeof mount === "function", "App exports a mount function");

  const root = window.document.getElementById("root");
  assert.ok(root);
  mount(root as Element);

  // Let React commit and the mock bootstrap promises resolve.
  await new Promise((resolve) => setTimeout(resolve, 250));
  return { window, errors, drawn };
}

test("the renderer mounts the app shell, splash and library in a browser-like environment", async () => {
  const { window, errors, drawn } = await boot("http://localhost/");

  const text = window.document.body.textContent ?? "";
  assert.deepEqual(errors, []);
  assert.ok(text.includes("HYDRO team"), "the splash/footer credits the HYDRO team");
  assert.ok(text.includes("داشبورد") || text.includes("Dashboard"), "the library dashboard renders");
  assert.ok(window.document.querySelector(".sidebar"), "the app shell renders the navigation");

  const clickNav = async (label: string): Promise<string> => {
    const button = Array.from(window.document.querySelectorAll(".nav-item")).find((element) =>
      (element.textContent ?? "").includes(label),
    );
    assert.ok(button, `navigation entry ${label} exists`);
    (button as unknown as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 120));
    return window.document.body.textContent ?? "";
  };

  const stats = await clickNav("آمار");
  assert.ok(stats.includes("آمار و گزارش‌ها"), "the statistics page mounts");
  assert.ok(stats.includes("دامنهٔ گزارش"), "the statistics page explains its scope");

  const settings = await clickNav("تنظیمات");
  assert.ok(settings.includes("ظاهر"), "the settings page mounts");
  assert.ok(settings.includes("پوشهٔ خروجی‌ها"), "the output folder setting is offered");
  assert.ok(settings.includes("HYDRO team"), "the about section keeps the HYDRO team credit");
  assert.ok(!settings.includes("کلید رمزنگاری فایل‌ها"), "no key section is shown: keys are embedded, not operator-managed");
  assert.ok(!settings.includes("رمز فایل‌ها"), "no file-password field is left in Settings");
  assert.ok(!settings.includes("هویت بستهٔ کار"), "no studio key fingerprint is exposed (the studio work key is fixed)");
  assert.ok(settings.includes("اپراتورها"), "1.0.57: the studio lists the operator keys it knows");
  // 1.0.20: Gemini TTS key, connection test, model choice and the six voices.
  assert.ok(settings.includes("ساخت صدا با Gemini"), "the Gemini TTS section is in Settings");
  assert.ok(settings.includes("تست همهٔ کلیدها"), "with a connection test button");
  assert.equal(window.document.querySelectorAll(".tts-voice-row").length, 6, "three male and three female voices are listed");
  // 1.0.22: any number of keys, in two separate lists (speech and image).
  const ttsList = () => window.document.querySelector('.tts-key[data-kind="tts"]')!;
  const imageList = () => window.document.querySelector('.tts-key[data-kind="image"]')!;
  assert.ok(ttsList() && imageList(), "speech keys and image keys are separate lists");
  assert.ok(settings.includes("ساخت تصویر کاور با"), "the Gemini cover image section is in Settings");
  assert.equal(window.document.querySelectorAll(".tts-slot").length, 0, "no fixed empty slots any more: entering keys is optional");
  const areaSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
  const addKeys = async (list: Element, text: string): Promise<void> => {
    const area = list.querySelector("textarea.tts-add-input") as unknown as HTMLTextAreaElement;
    assert.ok(area, "the add-key field exists");
    areaSetter.call(area, text);
    area.dispatchEvent(new window.Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    (Array.from(list.querySelectorAll(".tts-add button")).find((button) => /افزودن/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 80));
  };
  // Two keys pasted together (one per line), then twelve more: well past the old limit of ten.
  await addKeys(ttsList(), "AIzaSyPREVIEW-key-number-0-0123456789\nAIzaSyPREVIEW-key-number-1-0123456789");
  assert.equal(ttsList().querySelectorAll(".tts-slot").length, 2, "two pasted keys become two entries");
  await addKeys(ttsList(), Array.from({ length: 12 }, (_, index) => `AIzaSyPREVIEW-more-${index}-abcdefghijklmnop`).join("\n"));
  assert.equal(ttsList().querySelectorAll(".tts-slot").length, 14, "fourteen speech keys: there is no upper limit");
  assert.ok(ttsList().querySelector(".tts-slot.is-active"), "the key in use is highlighted");
  assert.match(ttsList().textContent ?? "", /کلید ۱۴|کلید 14/, "keys are numbered by position");
  await addKeys(imageList(), "AIzaSyIMAGE-billing-key-0123456789abc");
  assert.equal(imageList().querySelectorAll(".tts-slot").length, 1, "the image key lands in the image list only");
  assert.equal(ttsList().querySelectorAll(".tts-slot").length, 14, "the speech list is unchanged");
  assert.match(imageList().textContent ?? "", /سطح رایگان ندارند/, "the image list explains that billing is required");
  // Removing one speech key.
  (Array.from(ttsList().querySelectorAll(".tts-slot")[13].querySelectorAll("button")).find((button) => /حذف/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(ttsList().querySelectorAll(".tts-slot").length, 13, "a key can be removed");
  (Array.from(ttsList().querySelectorAll("button")).find((button) => /تست همهٔ کلیدها/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.equal(ttsList().querySelectorAll(".tts-slot-test.is-ok").length, 13, "every saved key is tested");
  assert.equal(imageList().querySelectorAll(".tts-slot-test").length, 0, "testing speech keys leaves the image list alone");

  const library = await clickNav("داشبورد");
  assert.ok(library.includes("آخرین پروژه‌های ویرایش‌شده"), "navigation returns to the library dashboard");

  // 1.0.36: every card has a one-click export; songs filter by artist, ReeTalk by season.
  assert.ok(
    Array.from(window.document.querySelectorAll(".project-card button")).some((button) => /خروجی سریع/.test(button.textContent ?? "")),
    "project cards offer a quick export",
  );
  // 1.0.38: and a button that opens the content's package folder.
  const folderButton = Array.from(window.document.querySelectorAll(".project-card button")).find((button) => /^پوشه$/.test((button.textContent ?? "").trim()));
  assert.ok(folderButton, "project cards offer the package folder");
  assert.ok(/پوشهٔ خروجی/.test(folderButton!.getAttribute("title") ?? ""), "the folder button explains which folder opens");
  (folderButton as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 60));
  const clickSub = async (groupLabel: string, languageLabel: string): Promise<void> => {
    const group = Array.from(window.document.querySelectorAll(".nav-group")).find((element) => (element.querySelector(".nav-group-title")?.textContent ?? "").includes(groupLabel));
    assert.ok(group, `sidebar group ${groupLabel}`);
    const item = Array.from(group!.querySelectorAll(".nav-sub-item")).find((element) => (element.textContent ?? "").includes(languageLabel));
    assert.ok(item, `sidebar language ${languageLabel}`);
    (item as unknown as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 120));
  };
  await clickSub("آهنگ", "انگلیسی");
  const facetRow = (): Element | null => window.document.querySelector(".facet-row");
  assert.ok(/همهٔ خواننده‌ها/.test(facetRow()?.textContent ?? ""), "English songs show the artist filter");
  const cardsBefore = window.document.querySelectorAll(".project-card").length;
  const billie = Array.from(facetRow()!.querySelectorAll(".chip")).find((chip) => (chip.textContent ?? "").includes("Billie Eilish")) as unknown as HTMLElement;
  assert.ok(billie, "the artist chip is listed");
  billie.click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(window.document.querySelectorAll(".project-card").length, 2, `only Billie Eilish's songs remain (was ${cardsBefore})`);
  await clickSub("ری‌تاک", "انگلیسی");
  assert.ok(/همهٔ فصل‌ها/.test(facetRow()?.textContent ?? "") && /فصل ۱/.test(facetRow()?.textContent ?? ""), "English ReeTalk shows the season filter");
  const season2 = Array.from(facetRow()!.querySelectorAll(".chip")).find((chip) => (chip.textContent ?? "").includes("فصل ۲")) as unknown as HTMLElement;
  season2.click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(window.document.querySelectorAll(".project-card").length, 1, "only season 2 remains");
  await clickNav("داشبورد");

  const card = window.document.querySelector(".project-card");
  assert.ok(card, "the mock library lists at least one project");
  const openButton = Array.from(card!.querySelectorAll("button")).find((button) =>
    /بازکردن|باز کردن|Open/i.test(button.textContent ?? ""),
  );
  assert.ok(openButton, "the project card exposes an open action");
  (openButton as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 200));
  const projectText = window.document.body.textContent ?? "";
  assert.ok(projectText.includes("midnight-avenue"), "the project workspace opens");
  assert.ok(/نمای کلی|Overview/.test(projectText), "the overview tab is the default");
  assert.ok(projectText.includes("تایم‌لاین"), "the timeline tab is present");
  // 1.0.68: exact song statistics with copy (row, group, all).
  // 1.0.74: grammar, "sentences & expressions" and notes are three groups.
  assert.equal(window.document.querySelectorAll(".stats-group").length, 10, "ten statistic groups");
  assert.ok(window.document.querySelectorAll(".stats-row").length >= 40, "every number has its own row");
  assert.ok(/آمار دقیق آهنگ/.test(projectText) && /کپی همهٔ آمار/.test(projectText), "the stats panel and copy-all render");

  // 1.0.38: undo / redo for content edits (buttons + Ctrl+Z / Ctrl+Y, also inside the field).
  const historyButton = (label: string): HTMLButtonElement =>
    Array.from(window.document.querySelectorAll(".history-buttons button")).find((button) => (button.textContent ?? "").trim() === label) as unknown as HTMLButtonElement;
  assert.ok(historyButton("برگشت") && historyButton("جلو"), "the project header has undo and redo");
  assert.ok(historyButton("برگشت").disabled && historyButton("جلو").disabled, "nothing to undo or redo before an edit");
  const titleInput = (): HTMLInputElement => {
    const field = Array.from(window.document.querySelectorAll(".field")).find((element) => element.querySelector(".field-label")?.textContent === "title");
    return field!.querySelector("input") as unknown as HTMLInputElement;
  };
  const originalTitle = titleInput().value;
  const typeInto = (input: HTMLInputElement, value: string): void => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  typeInto(titleInput(), `${originalTitle} A`);
  typeInto(titleInput(), `${originalTitle} AB`); // typing without a pause = one step
  await pause(50);
  assert.equal(titleInput().value, `${originalTitle} AB`);
  assert.ok(!historyButton("برگشت").disabled, "an edit can be undone");
  assert.match(historyButton("برگشت").getAttribute("title") ?? "", /نمای کلی/, "the undo tooltip names the tab of the change");
  historyButton("برگشت").click();
  await pause(50);
  assert.equal(titleInput().value, originalTitle, "undo restores the title (both keystrokes are one step)");
  assert.ok(historyButton("برگشت").disabled && !historyButton("جلو").disabled, "the step moved to redo");
  historyButton("جلو").click();
  await pause(50);
  assert.equal(titleInput().value, `${originalTitle} AB`, "redo brings the edit back");
  titleInput().dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  await pause(50);
  assert.equal(titleInput().value, originalTitle, "Ctrl+Z inside the content field undoes the content edit");
  window.document.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: "y", code: "KeyY", ctrlKey: true, bubbles: true }));
  await pause(50);
  assert.equal(titleInput().value, `${originalTitle} AB`, "Ctrl+Y redoes");
  historyButton("برگشت").click();
  await pause(900); // let the debounced save write the restored title before moving on

  const timelineTab = Array.from(window.document.querySelectorAll(".tab")).find((element) =>
    (element.textContent ?? "").includes("تایم‌لاین"),
  );
  assert.ok(timelineTab, "the timeline tab button exists");
  (timelineTab as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  const timelineText = window.document.body.textContent ?? "";
  assert.ok(/ثبت شروع سطر|Capture line start/.test(timelineText), "the waveform editor mounts");
  assert.equal(window.document.querySelectorAll(".history-buttons").length, 0, "the timeline uses its own undo for timings");
  assert.ok(
    Array.from(window.document.querySelectorAll(".ai-sync-btn")).some((button) => /سینک خودکار با هوش مصنوعی/.test(button.textContent ?? "")),
    "the song lyrics timeline offers the Whisper auto-sync (1.0.36)",
  );
  (Array.from(window.document.querySelectorAll(".ai-sync-btn")).find((button) => /سینک خودکار با هوش مصنوعی/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 150));
  const lyricsDialog = window.document.querySelector(".modal")?.textContent ?? "";
  assert.ok(/سینک خودکار لیریک آهنگ/.test(lyricsDialog), "the lyrics auto-sync dialog opens");
  assert.ok(/آماده‌سازی صدای خواننده پیش از Whisper/.test(lyricsDialog), "the vocal separation choice is offered");
  const methods = Array.from(window.document.querySelectorAll('.autosync-methods input[name="autosync-vocal"]')) as unknown as HTMLInputElement[];
  assert.equal(methods.length, 3, "AI / simple / no separation (1.0.37)");
  assert.ok(methods[0].checked, "the AI separator is the default");
  assert.ok(/Mel-Band RoFormer/.test(lyricsDialog), "the separator model is named");
  const separatorDownload = Array.from(window.document.querySelectorAll(".autosync-separator button")).find((button) => /دانلود مدل جداساز/.test(button.textContent ?? ""));
  assert.ok(separatorDownload, "the separator model can be downloaded from the dialog");
  assert.ok(/457 MB/.test(separatorDownload?.textContent ?? ""), "its size is shown before the download");
  (Array.from(window.document.querySelectorAll(".modal button")).find((button) => /^بستن$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(window.document.querySelector(".wave-canvas"), "the waveform canvas is rendered");
  assert.ok(window.document.querySelectorAll(".line-row").length > 0, "lyric lines are listed under the waveform");
  assert.ok(window.document.querySelector(".capture-dock .capture-start"), "the start capture button sits in the capture dock");
  assert.ok(window.document.querySelector(".capture-dock .capture-end"), "the end capture button sits next to it");
  assert.ok(window.document.querySelectorAll(".inspector .time-cell").length === 2, "the selected clip has start and end editors");
  assert.ok(window.document.querySelector(".tl-overview canvas"), "the whole-file mini-map is rendered");

  // ---- CapCut-style editing: drag a line from the list onto the timeline ----
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const pointer = (target: EventTarget, type: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
    target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, ...extra }));
  const clipsBefore = doc.querySelectorAll(".tl-clip").length;
  assert.ok(clipsBefore > 1, "placed lines are drawn as clips");
  assert.equal(doc.querySelectorAll(".tl-clip.is-selected").length, 1, "exactly one clip is selected");
  assert.equal(doc.querySelectorAll(".tl-clip.is-locked").length, clipsBefore - 1, "every other clip is locked");

  const removeButton = Array.from(doc.querySelectorAll(".inspector button")).find((button) => /برداشتن از تایم‌لاین|Remove from timeline/.test(button.textContent ?? ""));
  assert.ok(removeButton, "the selected clip can be sent back to the list");
  (removeButton as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(doc.querySelectorAll(".tl-clip").length, clipsBefore - 1, "removing a line takes its clip off the timeline");
  const firstRow = () => doc.querySelector(".line-row") as unknown as HTMLElement;
  assert.ok(firstRow().classList.contains("is-unplaced"), "the removed line is back in the list as unplaced");

  // Press on the row, travel over the list (outside the timeline), then over the timeline.
  pointer(firstRow(), "pointerdown", 600, 520);
  pointer(window, "pointermove", 620, 540);
  await wait(20);
  assert.equal((doc.querySelector(".drag-ghost") as unknown as HTMLElement).style.display, "flex", "a drag card follows the pointer");
  assert.ok(!doc.querySelector(".tl-drop"), "no drop preview while outside the timeline");
  pointer(window, "pointermove", 100, 250);
  await wait(20);
  assert.ok(doc.querySelector(".tl-drop"), "a drop preview appears over the clip track");
  assert.ok(doc.querySelector(".tl-viewport.is-drop-target"), "the timeline highlights as a drop target");
  pointer(window, "pointerup", 100, 250);
  await wait(50);
  assert.ok(!doc.querySelector(".tl-drop"), "the preview is gone after the drop");
  assert.ok(firstRow().classList.contains("is-placed"), "the dropped line is on the timeline");
  assert.ok(firstRow().classList.contains("line-selected"), "the dropped line becomes the selected clip");
  // 40 px/s initial zoom → x = 100 px is 2.5 s.
  assert.ok((firstRow().querySelector(".bin-time")?.textContent ?? "").startsWith("00:02.500"), "the clip starts where it was dropped");

  // Trim the selected clip's end with its handle.
  const endHandle = doc.querySelector(".tl-clip.is-selected .tl-handle-end");
  assert.ok(endHandle, "the selected clip has trim handles");
  assert.equal(doc.querySelectorAll(".tl-clip.is-locked .tl-handle").length, 0, "locked clips have no handles");
  pointer(endHandle!, "pointerdown", 150, 250);
  pointer(window, "pointermove", 140, 250);
  await wait(20);
  assert.ok(doc.querySelector(".tl-clip.is-editing .tl-clip-readout"), "a live time readout shows while trimming");
  pointer(window, "pointerup", 140, 250);
  await wait(50);
  const endInput = () => doc.querySelectorAll(".inspector .time-cell input")[1] as unknown as HTMLInputElement;
  assert.equal(endInput().value, "00:03.500", "the end follows the handle (x = 140 px → 3.5 s)");

  // Undo restores the previous end.
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
  await wait(50);
  assert.notEqual(endInput().value, "00:03.500", "Ctrl+Z undoes the trim");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true, bubbles: true }));
  await wait(50);
  assert.equal(endInput().value, "00:03.500", "Ctrl+Shift+Z redoes it");

  // ---- 1.0.40/1.0.41: imported lyric timings (lyrics[].sync of a draft) and "Shift all" ----
  const toolbarButton = (pattern: RegExp) =>
    Array.from(doc.querySelectorAll(".timeline-status button")).find((button) => pattern.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(toolbarButton(/زمان‌ها از جیسون سینک‌شده/), "the song timeline can take the timings of a synced JSON");
  const lineTotal = doc.querySelectorAll(".line-row").length;
  const originalConfirm = window.confirm;
  window.confirm = () => true; // every mock line is timed already: replace them all
  toolbarButton(/زمان‌ها از جیسون سینک‌شده/).click();
  await wait(200);
  window.confirm = originalConfirm;
  assert.ok(doc.querySelector(".import-note.is-low"), "the unsure imported line is yellow");
  assert.ok((doc.querySelector(".bin-filter.is-on")?.textContent ?? "").includes("بازبینی"), "the list jumps to the lines to review");
  (Array.from(doc.querySelectorAll(".bin-filter")).find((button) => (button.textContent ?? "").includes("همه")) as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, lineTotal - 1, "every line but the unmatched one is labelled imported");
  assert.match(doc.querySelector(".timeline-status")?.textContent ?? "", /وارداتیِ تأییدنشده: \d+/, "the unconfirmed count is shown");
  assert.ok(toolbarButton(/تأیید همه/) && toolbarButton(/پاک کردن وارداتی‌ها/), "confirm-all and clear are offered");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
  await wait(50);
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, 0, "Ctrl+Z undoes the whole import in one step");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true, bubbles: true }));
  await wait(50);
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, lineTotal - 1, "Ctrl+Shift+Z brings it back");

  const firstStart = () => (doc.querySelectorAll(".line-row .bin-time")[0]?.textContent ?? "").slice(0, 9);
  const startBefore = firstStart();
  toolbarButton(/جابه‌جایی همه/).click();
  await wait(30);
  const shiftInput = doc.querySelector(".shift-all input") as unknown as HTMLInputElement;
  assert.ok(shiftInput, "the shift field opens");
  typeInto(shiftInput, "0.5");
  await wait(20);
  (Array.from(doc.querySelectorAll(".shift-all button")).find((button) => (button.textContent ?? "").trim() === "اعمال") as unknown as HTMLElement).click();
  await wait(50);
  assert.notEqual(firstStart(), startBefore, "every timing moved");
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, lineTotal - 1, "shifted imported timings keep their label (still to be confirmed)");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
  await wait(50);
  assert.equal(firstStart(), startBefore, "Ctrl+Z undoes the shift");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
  await wait(700); // undo the import too and let the debounced save settle

  // ---- 1.0.42: LRCLIB synced-lyrics search next to the AI sync ----
  const lrclibButton = Array.from(doc.querySelectorAll("button")).find((button) => /سینک از LRCLIB/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(lrclibButton, "the song timeline offers LRCLIB next to the AI sync");
  assert.ok(lrclibButton.closest("span")?.querySelector(".ai-sync-btn"), "it sits beside the AI sync button");
  lrclibButton.click();
  await wait(250); // the dialog searches right away
  const lrclibModal = () => doc.querySelector(".modal") as unknown as HTMLElement;
  assert.match(lrclibModal().textContent ?? "", /سینک لیریک از LRCLIB/);
  assert.equal(doc.querySelectorAll(".lrclib-result").length, 2, "both demo records are listed");
  assert.ok(doc.querySelector(".lrclib-result.is-selected"), "the first synced record is picked");
  assert.ok((doc.querySelectorAll(".lrclib-result")[1] as unknown as HTMLButtonElement).disabled, "a record without timings cannot be picked");
  assert.match(lrclibModal().textContent ?? "", new RegExp(`${lineTotal - 1} از ${lineTotal} سطر جفت شد`), "every line but the missing one is paired by its words");
  assert.equal(doc.querySelectorAll(".lrclib-pairs li.is-missing").length, 1);
  const applySync = Array.from(lrclibModal().querySelectorAll("button")).find((button) => /اعمال سینک/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(!applySync.disabled);
  window.confirm = () => true;
  applySync.click();
  await wait(150);
  window.confirm = originalConfirm;
  assert.ok(!doc.querySelector(".lrclib-results"), "the dialog closes after applying");
  (Array.from(doc.querySelectorAll(".bin-filter")).find((button) => (button.textContent ?? "").includes("همه")) as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, lineTotal - 1, "LRCLIB timings arrive labelled imported");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
  await wait(700);
  assert.equal(doc.querySelectorAll(".line-row .import-chip").length, 0, "Ctrl+Z undoes the LRCLIB sync in one step");

  // Android simulator: phone frame with the lyric player.
  const previewTab = Array.from(window.document.querySelectorAll(".tab")).find((element) =>
    (element.textContent ?? "").includes("شبیه‌ساز اندروید"),
  );
  assert.ok(previewTab, "the Android simulator tab exists");
  (previewTab as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.ok(window.document.querySelector(".phone .ph-lyrics"), "the simulator renders the phone lyric player");
  assert.ok(window.document.querySelectorAll(".ph-lyric").length > 0, "the simulator lists the lyric lines");
  assert.ok(/آمادگی خروجی|Export readiness/.test(window.document.body.textContent ?? ""), "the simulator shows export readiness");

  // ---- 1.0.43: line-by-line sync editor beside the phone ----
  const panel = () => doc.querySelector(".ss-panel") as unknown as HTMLElement;
  assert.ok(panel(), "the simulator opens with the line-by-line sync editor");
  assert.match(panel().textContent ?? "", /ویرایشگر سینک خط‌به‌خط/);
  assert.ok(panel().querySelector(".ss-scope canvas"), "the selected line gets a waveform close-up");
  assert.equal(doc.querySelectorAll(".ss-item").length, doc.querySelectorAll(".ph-lyric").length, "every lyric line is listed in the editor");
  assert.match(panel().querySelector(".ss-line-n")?.textContent ?? "", /سطر 1/, "the first line is in front");
  assert.ok(doc.querySelector(".ph-lyric.is-sync-selected[data-index='0']"), "the phone marks the line being edited");
  const ssButton = (label: RegExp) => Array.from(panel().querySelectorAll("button")).find((button) => label.test((button.textContent ?? "").trim())) as unknown as HTMLButtonElement;
  const startField = () => panel().querySelector(".ss-edge input") as unknown as HTMLInputElement;
  const parseClock = (value: string) => {
    const match = /^(\d+):(\d+)\.(\d+)$/.exec(value.trim());
    return match ? Number(match[1]) * 60000 + Number(match[2]) * 1000 + Number(match[3]) : NaN;
  };
  // Second line: nudge its start, then undo it with Ctrl+Z.
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }));
  await wait(60);
  assert.match(panel().querySelector(".ss-line-n")?.textContent ?? "", /سطر 2/, "↓ moves to the next line");
  const before = parseClock(startField().value);
  assert.ok(Number.isFinite(before), `the start is shown as a clock (${startField().value})`);
  ssButton(/^\+20$/).click();
  await wait(40);
  assert.equal(parseClock(startField().value), before + 20, "+20 moves the start 20 ms later");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "]", code: "BracketRight", shiftKey: true, bubbles: true }));
  await wait(40);
  assert.equal(parseClock(startField().value), before + 120, "Shift+] moves it 100 ms more");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  await wait(40);
  assert.equal(parseClock(startField().value), before, "Ctrl+Z undoes both nudges");
  // The neighbours are part of the edit: previous · this · next with the two boundaries.
  const neighbourRows = panel().querySelectorAll(".ss-neighbours .ss-nb-line");
  assert.equal(neighbourRows.length, 3, "the previous, this and the next line are shown together");
  assert.match(neighbourRows[0].textContent ?? "", /^1/, "the previous line is line 1");
  assert.ok(neighbourRows[1].classList.contains("is-current"));
  const edges = panel().querySelectorAll(".ss-neighbours .ss-nb-edge");
  assert.equal(edges.length, 2, "both boundaries of the line can be moved");
  assert.match(edges[0].textContent ?? "", /مرز 1 \| 2/);
  assert.match(edges[1].textContent ?? "", /مرز 2 \| 3/);
  (Array.from(edges[0].querySelectorAll("button")).find((button) => (button.textContent ?? "").trim() === "+20") as unknown as HTMLElement).click();
  await wait(40);
  assert.equal(parseClock(startField().value), before + 20, "moving the boundary 1|2 moves this line's start");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  await wait(40);
  assert.equal(parseClock(startField().value), before, "and Ctrl+Z puts it back");
  assert.ok(ssButton(/قبلی تا بعدی/), "the line can be heard with both neighbours");
  (neighbourRows[0].querySelector(".ss-nb-main") as unknown as HTMLElement).click();
  await wait(40);
  assert.match(panel().querySelector(".ss-line-n")?.textContent ?? "", /سطر 1/, "clicking a neighbour edits it");
  assert.match(panel().querySelector(".ss-neighbours .ss-nb-line")?.textContent ?? "", /اولین سطر/, "the first line has no previous one");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowDown", code: "ArrowDown", bubbles: true }));
  await wait(40);
  // A typed start before the previous line is refused with the reason.
  const inputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  startField().focus();
  inputSetter.call(startField(), "00:00.000");
  startField().dispatchEvent(new window.Event("input", { bubbles: true }));
  startField().blur();
  await wait(60);
  assert.match(doc.body.textContent ?? "", /نمی‌تواند قبل از سطر قبلی شروع شود/, "an out-of-order start is refused with the reason");
  assert.equal(parseClock(startField().value), before, "and nothing changed");
  // A valid typed start is saved like the timeline does.
  startField().focus();
  const typed = before + 300;
  inputSetter.call(startField(), `${String(Math.floor(typed / 60000)).padStart(2, "0")}:${String(Math.floor((typed % 60000) / 1000)).padStart(2, "0")}.${String(typed % 1000).padStart(3, "0")}`);
  startField().dispatchEvent(new window.Event("input", { bubbles: true }));
  startField().blur();
  await wait(900);
  assert.equal(parseClock(startField().value), before + 300, "a typed start is applied");
  assert.match(panel().querySelector(".ss-save")?.textContent ?? "", /ذخیره شد/, "and saved after a short pause");
  // ▶ on a phone line puts that line in the editor.
  (doc.querySelectorAll(".ph-lyric-play")[3] as unknown as HTMLElement).click();
  await wait(60);
  assert.match(panel().querySelector(".ss-line-n")?.textContent ?? "", /سطر 4/, "playing a phone line opens it in the editor");
  assert.ok(ssButton(/پخش سطر/) && ssButton(/تکرار/) && ssButton(/با پیش‌پخش/), "play, loop and lead-in are offered");
  ssButton(/^\+0\.5s$/).click();
  await wait(60);
  assert.match(doc.body.textContent ?? "", /از سطر 4 به بعد 0\.5 ثانیه دیرتر شد/, "a ripple shift moves this and every later line");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  await wait(40);
  // Filters: the untimed list is empty for a fully timed song.
  (Array.from(panel().querySelectorAll(".ss-chip")).find((chip) => /بی‌زمان/.test(chip.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(40);
  assert.match(panel().querySelector(".ss-list")?.textContent ?? "", /چیزی در این فهرست نیست/);
  (Array.from(panel().querySelectorAll(".ss-chip")).find((chip) => /^همه/.test((chip.textContent ?? "").trim())) as unknown as HTMLElement).click();
  // The editor can be closed (and is remembered closed); the phone stays.
  (doc.querySelector(".ss-toggle") as unknown as HTMLElement).click();
  await wait(40);
  assert.ok(!doc.querySelector(".ss-panel"), "the editor closes");
  assert.ok(!doc.querySelector(".ph-lyric.is-sync-selected"), "and the phone loses the editor outline");
  (doc.querySelector(".ss-toggle") as unknown as HTMLElement).click();
  await wait(60);
  assert.ok(doc.querySelector(".ss-panel"), "and opens again");
  await wait(700);
  const cardsPill = Array.from(doc.querySelectorAll(".ph-pill")).find((element) => (element.textContent ?? "").includes("کارت‌ها")) as unknown as HTMLElement;
  assert.ok(cardsPill, "the song simulator has a Cards page");
  cardsPill.click();
  await wait(60);
  assert.ok(doc.querySelectorAll(".ph-learning .ph-card").length > 0, "song learning cards render in the simulator");
  assert.ok(doc.querySelector(".ph-related-synonyms .ph-related-chip"), "word cards show synonyms in the simulator");
  assert.ok(doc.querySelector(".ph-related-antonyms .ph-related-chip"), "word cards show antonyms in the simulator");
  assert.ok(doc.querySelector(".ph-learning .ph-card .ph-table"), "word tables (conjugation) render on the word card");
  assert.ok(Array.from(doc.querySelectorAll(".ph-evidence")).some((button) => /شنیدن در آهنگ/.test(button.textContent ?? "")), "cards linked to timed lines can play their part of the song");
  // Tapping a lyric line opens Android's "Learn this line" sheet (Grammar / Notes / Sentences / Words, 1.0.74).
  const originalPill = Array.from(doc.querySelectorAll(".ph-pill")).find((element) => (element.textContent ?? "").includes("متن اصلی")) as unknown as HTMLElement;
  originalPill.click();
  await wait(60);
  const lineBodies = doc.querySelectorAll(".ph-lyric-body[role=button]");
  assert.ok(lineBodies.length > 1, "lyric lines are tappable");
  (lineBodies[1] as unknown as HTMLElement).click();
  await wait(80);
  const sheet = doc.querySelector(".ph-line-sheet");
  assert.ok(sheet, "the line learning sheet opens");
  assert.ok(/یادگیری این خط/.test(sheet?.textContent ?? ""), "the sheet has the Android title");
  assert.equal(sheet?.querySelectorAll(".ph-pill").length, 4, "Grammar / Notes / Sentences / Words tabs");
  assert.ok((sheet?.querySelector(".ph-pill.is-on")?.textContent ?? "").includes("گرامر"), "opens on the first non-empty tab (grammar)");
  assert.ok(sheet?.querySelector(".ph-line-sheet-body .ph-card"), "the grammar card of the line is shown");
  const wordsPill = Array.from(sheet?.querySelectorAll(".ph-pill") ?? []).find((element) => (element.textContent ?? "").includes("لغات")) as unknown as HTMLElement;
  wordsPill.click();
  await wait(60);
  assert.ok(doc.querySelectorAll(".ph-line-sheet-body .ph-card").length >= 2, "the words of the line are listed");
  assert.ok(doc.querySelector(".ph-line-sheet-body .ph-card.is-gloss"), "a token without a card shows only its gloss");
  (doc.querySelector(".ph-line-sheet-x") as unknown as HTMLElement).click();
  await wait(60);
  assert.ok(!doc.querySelector(".ph-line-sheet"), "the sheet closes");

  // The story tab must mount its story-audio timeline once a story audio is
  // added: same waveform/transport/capture-line toolkit as the lyric timeline.
  const storyTab = Array.from(window.document.querySelectorAll(".tab")).find((element) =>
    (element.textContent ?? "").includes("داستان"),
  );
  assert.ok(storyTab, "the story tab button exists");
  (storyTab as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 160));
  const addStoryAudio = Array.from(window.document.querySelectorAll("button")).find((button) =>
    /افزودن صوت داستان|Add story audio/.test(button.textContent ?? ""),
  );
  assert.ok(addStoryAudio, "the story audio add button renders");
  (addStoryAudio as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  const storyText = window.document.body.textContent ?? "";
  assert.ok(/story\.mp3/.test(storyText), "the added story audio is shown");
  // 1.0.39: adding (or replacing, removing) a media file is an undo step too.
  assert.match(historyButton("برگشت").getAttribute("title") ?? "", /تعویض صوت داستان/, "the undo step names the story audio");
  historyButton("برگشت").click();
  await wait(300);
  // (the toast still mentions story.mp3; the sync view exists only while a story audio does)
  assert.equal(doc.querySelectorAll(".story-view-switch").length, 0, "undo removes the added story audio");
  assert.ok(
    Array.from(doc.querySelectorAll("button")).some((button) => /افزودن صوت داستان|Add story audio/.test(button.textContent ?? "")),
    "the story tab offers adding it again",
  );
  assert.match(historyButton("جلو").getAttribute("title") ?? "", /صوت داستان/);
  historyButton("جلو").click();
  await wait(300);
  assert.equal(doc.querySelectorAll(".story-view-switch").length, 1, "redo brings the story audio back");
  // 1.0.15: the story is synced line by line in the "Sync with audio" view —
  // the same CapCut-style editor as the lyric timeline, fed with story lines.
  const syncView = Array.from(doc.querySelectorAll(".story-view-switch .bin-filter")).find((element) =>
    (element.textContent ?? "").includes("سینک با صوت"),
  ) as unknown as HTMLElement;
  assert.ok(syncView, "the story tab offers the sync view once a story audio exists");
  assert.match(syncView.textContent ?? "", /0\/\d+/, "the sync view shows the timed/total count");
  syncView.click();
  await wait(200);
  assert.ok(window.document.querySelector(".story-timeline .timeline-ltr .playhead"), "the story audio timeline mounts the playhead (capture position)");
  assert.ok(window.document.querySelector(".story-timeline .timeline-ltr .wave-canvas"), "the story audio timeline mounts the waveform");
  const storyRows = doc.querySelectorAll(".story-timeline .line-row");
  assert.ok(storyRows.length >= 2, "the story lines are the drag source of the story timeline");
  assert.match(storyRows[0]?.textContent ?? "", /ص1/, "each story line carries its page badge");
  assert.match(doc.body.textContent ?? "", /سینک ناقص/, "an unsynced story is flagged as blocking the export");
  // 1.0.16: the story timeline offers the automatic sync (local Whisper).
  const autoSync = Array.from(doc.querySelectorAll(".story-timeline button")).find((button) =>
    /سینک خودکار با هوش مصنوعی/.test(button.textContent ?? ""),
  ) as unknown as HTMLElement;
  assert.ok(autoSync, "the story timeline has the automatic sync button");
  autoSync.click();
  await wait(100);
  assert.ok(doc.querySelector(".modal .autosync"), "the automatic sync dialog opens");
  assert.equal(doc.querySelectorAll(".autosync-model").length, 2, "large-v3 and large-v3-turbo are offered");
  assert.match(doc.querySelector(".autosync-model.is-on")?.textContent ?? "", /large-v3 — بهترین کیفیت/, "the best model is the default");
  const downloadModel = Array.from(doc.querySelectorAll(".modal button")).find((button) => /دانلود مدل/.test(button.textContent ?? "")) as unknown as HTMLElement;
  assert.ok(downloadModel, "the model can be downloaded from the dialog");
  downloadModel.click();
  await wait(1800);
  assert.ok(
    Array.from(doc.querySelectorAll(".modal button")).some((button) => /شروع سینک خودکار/.test(button.textContent ?? "")),
    "after the download the sync can start",
  );
  (Array.from(doc.querySelectorAll(".modal button")).find((button) => /^بستن$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(doc.querySelector(".modal .autosync"), null, "the dialog closes");

  const distributeStory = Array.from(doc.querySelectorAll(".story-timeline button")).find((button) =>
    /توزیع یکنواخت/.test(button.textContent ?? ""),
  ) as unknown as HTMLElement;
  assert.ok(distributeStory, "the story timeline can spread the lines over the narration");
  distributeStory.click();
  await wait(250);
  assert.match(doc.body.textContent ?? "", /داستان کامل سینک شده/, "after distributing, the story counts as synced");
  assert.equal(doc.querySelectorAll(".story-timeline .line-row.is-placed").length, storyRows.length, "every story line is on the timeline");

  // The simulator's story reader highlights the line under the narration playhead.
  (Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("شبیه‌ساز اندروید")) as unknown as HTMLElement).click();
  await wait(200);
  const storyPill = Array.from(doc.querySelectorAll(".ph-pill")).find((element) => (element.textContent ?? "").includes("داستان")) as unknown as HTMLElement;
  assert.ok(storyPill, "the song simulator has a Story page");
  storyPill.click();
  await wait(120);
  assert.ok(doc.querySelector(".ph-story .ph-story-title"), "the story reader renders its title");
  assert.ok(doc.querySelector(".ph-story-line.is-active"), "the line at the narration playhead is highlighted");
  assert.ok(doc.querySelector(".ph-story-line[role=button]"), "timed story lines can be tapped to seek");

  // Every remaining project tab must mount too: the content editors, the quiz
  // editor and the review/export panel all read from the same bridge.
  for (const label of ["متن و واژه", "آموزش", "آزمون", "خروجی"]) {
    const tab = Array.from(window.document.querySelectorAll(".tab")).find((element) =>
      (element.textContent ?? "").includes(label),
    );
    assert.ok(tab, `the ${label} tab exists`);
    (tab as unknown as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 160));
  }
  // Every song card can play its part of the song; line links use the line picker.
  const learningTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("آموزش")) as unknown as HTMLElement;
  learningTab.click();
  await wait(120);
  // "By line" (default): the Android line sheet per line, with link controls.
  assert.ok(doc.querySelectorAll(".line-learn-item").length > 1, "the by-line view lists the lyric lines");
  assert.ok(/G1/.test(doc.querySelectorAll(".line-learn-item")[1]?.textContent ?? ""), "line 2 shows its grammar count");
  (doc.querySelectorAll(".line-learn-item")[1] as unknown as HTMLElement).click();
  await wait(80);
  assert.ok(/keep|نگه/.test(doc.querySelector(".line-learn-detail")?.textContent ?? ""), "the selected line's sheet is shown");
  assert.ok(doc.querySelector(".line-learn-token.is-gloss select"), "a token without a card can be linked to a card");
  const newGrammar = Array.from(doc.querySelectorAll(".line-learn-detail button")).find((button) => /نکتهٔ گرامری جدید/.test(button.textContent ?? "")) as unknown as HTMLElement;
  newGrammar.click();
  await wait(100);
  assert.ok(/G2/.test(doc.querySelectorAll(".line-learn-item")[1]?.textContent ?? ""), "a new grammar card is linked to the line");
  assert.ok(doc.querySelector(".line-learn-detail .card"), "the new card opens for editing");
  // 1.0.74: one "sentences & expressions" list with kind filters, and a separate notes list.
  const sentencesTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("جمله‌ها و اصطلاحات")) as unknown as HTMLElement;
  assert.ok(sentencesTab, "the sentences & expressions tab exists");
  sentencesTab.click();
  await wait(120);
  assert.ok(doc.querySelector(".filter-chips .chip"), "sentences are filtered by kind");
  assert.ok(/اصطلاح/.test(doc.querySelector(".filter-chips")?.textContent ?? ""), "idiom is one of the kinds");
  const notesTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").trim().startsWith("نکته‌ها")) as unknown as HTMLElement;
  assert.ok(notesTab, "the notes tab exists");
  notesTab.click();
  await wait(120);
  assert.ok(/داستان آهنگ/.test(doc.body.textContent ?? ""), "the notes list shows the song's notes");
  const vocabularyTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("واژگان")) as unknown as HTMLElement;
  vocabularyTab.click();
  await wait(120);
  assert.ok(doc.querySelectorAll(".card .seg-play").length > 0, "vocabulary cards have a ▶ button");
  // Synonyms / antonyms editor on every word card.
  assert.ok(doc.querySelector('.related-words[data-kind="synonyms"] .related-row'), "existing synonyms are editable");
  const antonymsOfKeep = doc.querySelectorAll('.related-words[data-kind="antonyms"]')[1] as unknown as HTMLElement;
  assert.equal(antonymsOfKeep.querySelectorAll(".related-row").length, 0, "a word without antonyms shows none");
  const addAntonym = Array.from(antonymsOfKeep.querySelectorAll("button")).find((button) => /متضاد/.test(button.textContent ?? "")) as unknown as HTMLElement;
  addAntonym.click();
  await wait(80);
  assert.equal(
    (doc.querySelectorAll('.related-words[data-kind="antonyms"]')[1] as unknown as HTMLElement).querySelectorAll(".related-row").length,
    1,
    "+ Antonym adds an editable row",
  );
  const lyricsTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("متن و واژه")) as unknown as HTMLElement;
  lyricsTab.click();
  await wait(120);
  assert.ok(/زبان سطر|line language/.test(doc.body.textContent ?? ""), "each lyric line has a language selector");
  const reviewTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("خروجی")) as unknown as HTMLElement;
  reviewTab.click();
  await wait(160);
  assert.ok(/جایگزینی JSON|Replace JSON/.test(doc.body.textContent ?? ""), "the project header offers Replace JSON");

  const reviewText = window.document.body.textContent ?? "";
  assert.ok(/دریافت فایل خروجی|Get the output file/.test(reviewText), "the one-click export button renders");
  assert.ok(window.document.querySelector(".export-hero"), "the export panel explains readiness");
  assert.ok(!reviewText.includes("چک‌لیست حقوق"), "the rights checklist page is gone");
  assert.ok(/نام فایل روی هاست دانلود|File name on the download host/.test(reviewText), "the simple host file name section renders (1.0.35)");

  // 1.0.45: Reels / social content builder.
  const reelsTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("ریلز و محتوا")) as unknown as HTMLElement;
  assert.ok(reelsTab, "the Reels tab exists");
  reelsTab.click();
  await wait(400);
  assert.ok(doc.querySelector(".reels-tab"), "the Reels tab mounts");
  assert.ok(doc.querySelector(".reels-tab[data-native-undo]"), "the content history leaves Ctrl+Z inside the reels tab alone");
  const reelCanvas = doc.querySelector("canvas.reels-canvas") as unknown as HTMLCanvasElement;
  assert.ok(reelCanvas, "the reel preview canvas renders");
  assert.equal(reelCanvas.width, 540, "9:16 preview: 540 px wide");
  assert.equal(reelCanvas.height, 960, "9:16 preview: 960 px high");
  assert.equal(doc.querySelectorAll(".reels-template").length, 22, "twenty-two templates (1.0.72)");
  // 1.0.72: brand templates, collapse/expand all, word-by-word cards and the invite card settings.
  assert.ok(Array.from(doc.querySelectorAll(".reels-cat")).some((button) => /امضای ری‌دنس/.test(button.textContent ?? "")), "the brand category exists");
  const foldButtons = Array.from(doc.querySelectorAll(".reels-fold-bar button")) as unknown as HTMLElement[];
  assert.equal(foldButtons.length, 2, "collapse all and expand all");
  foldButtons[0].click();
  await wait(80);
  assert.equal(Array.from(doc.querySelectorAll(".reels-controls details.reels-group")).filter((group) => (group as unknown as HTMLDetailsElement).open).length, 0, "collapse all closes every group");
  foldButtons[1].click();
  await wait(80);
  assert.equal(
    Array.from(doc.querySelectorAll(".reels-controls details.reels-group")).filter((group) => !(group as unknown as HTMLDetailsElement).open).length,
    0,
    "expand all opens every group",
  );
  assert.ok(/کارت‌های معنی واژه‌به‌واژه/.test(doc.body.textContent ?? ""), "the word-by-word cards group renders");
  assert.ok(/مارکت‌ها/.test(doc.body.textContent ?? "") && /انیمیشن ورود هر بخش/.test(doc.body.textContent ?? ""), "the invite card has store and entrance settings");
  assert.ok(doc.querySelectorAll(".reels-controls textarea").length >= 2, "the invite title and text are multi-line");
  assert.equal(doc.querySelectorAll(".reels-format").length, 4, "four video sizes");
  assert.equal(doc.querySelectorAll(".reels-font").length, 15, "fifteen fonts");
  // 1.0.68: template categories filter the gallery.
  (Array.from(doc.querySelectorAll(".reels-cat")).find((button) => /رترو/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(80);
  assert.ok(doc.querySelectorAll(".reels-template").length > 0 && doc.querySelectorAll(".reels-template").length < 22, "a category shows only its templates");
  (Array.from(doc.querySelectorAll(".reels-cat")).find((button) => /^همه$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await wait(80);
  assert.ok(doc.querySelectorAll(".reels-palette").length >= 10, "colour sets render");
  // 1.0.68: the clip is set by dragging handles (whole-song bar + close-up), keyboard too.
  const handles = doc.querySelectorAll(".reels-rangebar-handle.is-start");
  assert.equal(handles.length, 2, "start handles on the overview and the close-up bar");
  assert.equal(doc.querySelectorAll(".reels-rangebar-handle.is-end").length, 2, "end handles");
  const rangeStartBefore = Number(handles[0].getAttribute("aria-valuenow"));
  handles[0].dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true }));
  await wait(80);
  assert.equal(Number(doc.querySelectorAll(".reels-rangebar-handle.is-start")[0].getAttribute("aria-valuenow")), rangeStartBefore + 1000, "Shift+→ moves the start by one second");
  (Array.from(doc.querySelectorAll(".reels-toolbar button")).find((button) => /واگرد/.test(button.getAttribute("title") ?? "")) as unknown as HTMLElement).click();
  await wait(80);
  assert.equal(Number(doc.querySelectorAll(".reels-rangebar-handle.is-start")[0].getAttribute("aria-valuenow")), rangeStartBefore, "the range move can be undone");
  assert.ok(drawn.includes("fillText"), "the reel frame draws text");
  assert.ok(/ساخت و ذخیرهٔ ویدیو MP4/.test(doc.body.textContent ?? ""), "the MP4 export button renders");
  assert.ok(/زیرنویس SRT/.test(doc.body.textContent ?? ""), "the SRT export renders");
  // Size: landscape switches the preview canvas.
  (Array.from(doc.querySelectorAll(".reels-format")).find((element) => /افقی/.test(element.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(120);
  assert.equal((doc.querySelector("canvas.reels-canvas") as unknown as HTMLCanvasElement).width, 960, "16:9 preview: 960 px wide");
  // Undo / redo of reel edits (own history, both directions).
  const reelUndo = Array.from(doc.querySelectorAll(".reels-toolbar button")).find((button) => /واگرد/.test(button.getAttribute("title") ?? "")) as unknown as HTMLButtonElement;
  assert.ok(reelUndo && !reelUndo.disabled, "the size change can be undone");
  reelUndo.click();
  await wait(120);
  assert.equal((doc.querySelector("canvas.reels-canvas") as unknown as HTMLCanvasElement).width, 540, "undo brings back 9:16");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, shiftKey: true, bubbles: true }));
  await wait(120);
  assert.equal((doc.querySelector("canvas.reels-canvas") as unknown as HTMLCanvasElement).width, 960, "Ctrl+Shift+Z redoes the size change");
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, bubbles: true }));
  await wait(120);
  assert.equal((doc.querySelector("canvas.reels-canvas") as unknown as HTMLCanvasElement).width, 540, "Ctrl+Z undoes it again");
  // Background: several images instead of a video.
  (Array.from(doc.querySelectorAll(".reels-seg-btn")).find((button) => /تصویر\(ها\)/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(100);
  (Array.from(doc.querySelectorAll(".reels-drop button")).find((button) => /افزودن تصویر/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(250);
  assert.equal(doc.querySelectorAll(".reels-thumb").length, 3, "three images are added to the slideshow");
  (doc.querySelectorAll(".reels-thumb .reels-icon-btn")[2] as unknown as HTMLElement).click();
  await wait(100);
  assert.equal(doc.querySelectorAll(".reels-thumb").length, 2, "an image can be removed");
  // Video background asks for a file.
  (Array.from(doc.querySelectorAll(".reels-seg-btn")).find((button) => /^ویدیو$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await wait(100);
  assert.ok(/ویدیو را اینجا رها کنید/.test(doc.body.textContent ?? ""), "the video background offers drop / choose");
  // Word cards follow the clip (the default brand template has them off; switch them on).
  const cardsToggle = Array.from(doc.querySelectorAll("label.toggle")).find((label) => /نمایش کارت واژه هنگام خوانده‌شدن واژه/.test(label.textContent ?? ""));
  assert.ok(cardsToggle, "the word card switch renders");
  const cardsInput = cardsToggle.querySelector("input") as unknown as HTMLInputElement;
  if (!cardsInput.checked) cardsInput.click();
  await wait(150);
  assert.ok(doc.querySelectorAll(".reels-cardlist li").length >= 1, "word cards are scheduled for the clip");
  // 1.0.72: the word-by-word row switch.
  const rowToggle = Array.from(doc.querySelectorAll("label.toggle")).find((label) => /برای هر واژه یک کارت با معنی همان واژه/.test(label.textContent ?? ""));
  assert.ok(rowToggle, "the word-by-word row switch renders");
  (rowToggle.querySelector("input") as unknown as HTMLInputElement).click();
  await wait(150);
  assert.ok(/هم‌زمان با خوانده‌شدن هر واژه/.test(doc.body.textContent ?? ""), "the word row settings open");
  // A second reel, then delete it again.
  const reelCount = (): number => doc.querySelectorAll(".reels-picker option").length;
  const reelsBefore = reelCount();
  (Array.from(doc.querySelectorAll(".reels-toolbar button")).find((button) => /ریلز تازه/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(120);
  assert.equal(reelCount(), reelsBefore + 1, "a new reel is added");
  (Array.from(doc.querySelectorAll(".reels-toolbar button")).find((button) => /حذف این ریلز/.test(button.getAttribute("title") ?? "")) as unknown as HTMLElement).click();
  await wait(120);
  assert.equal(reelCount(), reelsBefore, "the reel is removed");
  await wait(700);
  assert.ok(window.localStorage.getItem("reedance.mock.reels.demo-project") !== null || Object.keys(window.localStorage).some((key) => key.startsWith("reedance.mock.reels.")), "reels are saved (browser preview: localStorage)");

  // Light/dark/System theme switch: the resolved theme lands on <html>.
  assert.equal(window.document.documentElement.dataset.theme, "dark");
  const toggle = window.document.querySelector(".theme-toggle");
  assert.ok(toggle, "the theme toggle is in the top bar");
  (toggle as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.ok((window.document.querySelector(".theme-toggle")?.getAttribute("title") ?? "").includes("سیستم"), "dark → system");
  (window.document.querySelector(".theme-toggle") as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(window.document.documentElement.dataset.theme, "light");
  (window.document.querySelector(".theme-toggle") as unknown as HTMLElement).click();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(window.document.documentElement.dataset.theme, "dark");
  assert.ok(window.document.querySelector(".app"), "the shell survives the theme change");

  // 1.0.33 flat redesign: no gradients, lucide icons in the shell.
  assert.ok(window.document.querySelector(".theme-toggle svg"), "the theme toggle is a lucide icon");
  assert.ok(window.document.querySelectorAll(".sidebar svg").length >= 4, "sidebar items carry icons");

  assert.deepEqual(errors, [], errors.join("; "));
});

test("the Android simulator renders a ReeTalk scenario as the chat screen", async () => {
  const { window, errors } = await boot("http://localhost/?demo=reetalk");
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = window.document.querySelector(".project-card");
  assert.ok(card, "the ReeTalk demo project is listed");
  const openButton = Array.from(card!.querySelectorAll("button")).find((button) =>
    /بازکردن|باز کردن|Open/i.test(button.textContent ?? ""),
  );
  (openButton as unknown as HTMLElement).click();
  await wait(200);

  const tab = Array.from(window.document.querySelectorAll(".tab")).find((element) =>
    (element.textContent ?? "").includes("شبیه‌ساز اندروید"),
  );
  assert.ok(tab, "ReeTalk projects get the simulator tab");
  (tab as unknown as HTMLElement).click();
  await wait(250);

  const doc = window.document;
  assert.ok(doc.querySelector(".phone .ph-chat"), "the chat screen renders inside the phone frame");
  assert.equal(doc.querySelectorAll(".ph-pills .ph-pill").length, 6, "chat + words + grammar + sentences + notes + questions");
  assert.ok(doc.querySelector(".ph-cover img"), "the cover is shown before playback, like the app");
  assert.ok(doc.querySelector(".ph-hint"), "the tap-play hint bubble is shown");
  assert.equal(doc.querySelectorAll(".ph-avatar").length, 2, "both speakers have an avatar");
  assert.ok((doc.querySelector(".ph-player")?.textContent ?? "").includes("Sara"), "speaker names come from the scenario");
  assert.ok(doc.querySelector(".ph-play"), "the central play button exists");
  // 1.0.43: the sync editor works turn by turn for ReeTalk too.
  assert.match(doc.querySelector(".ss-panel .ss-line-n")?.textContent ?? "", /نوبت 1/, "the ReeTalk simulator edits turns");
  assert.ok(doc.querySelector(".ss-panel .ss-line .badge"), "the turn shows its speaker");

  // Learning pages render from the scenario's learning block.
  const pill = (label: string) =>
    Array.from(doc.querySelectorAll(".ph-pill")).find((element) => (element.textContent ?? "").includes(label)) as unknown as HTMLElement;
  pill("لغات").click();
  await wait(80);
  assert.ok(doc.querySelectorAll(".ph-learning .ph-card").length > 0, "vocabulary cards render");
  pill("سؤال").click();
  await wait(80);
  const option = doc.querySelector(".ph-option") as unknown as HTMLElement;
  assert.ok(option, "quiz options render");
  option.click();
  await wait(80);
  assert.ok(doc.querySelector(".ph-option.is-correct"), "answering reveals the correct option");
  pill("چت").click();
  await wait(80);
  assert.ok(doc.querySelector(".ph-chat"), "returning to chat works");

  // ReeTalk content is editable after import: dialogue + learning editors.
  const projectTab = (label: string) => Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes(label)) as unknown as HTMLElement;
  assert.ok(projectTab("گفت‌وگو و نوبت‌ها"), "ReeTalk projects get a dialogue editor");
  projectTab("گفت‌وگو و نوبت‌ها").click();
  await wait(150);
  const turns = doc.querySelectorAll(".rt-turn");
  assert.ok(turns.length >= 8, "every turn is listed for editing");
  assert.ok(turns[0].querySelector(".seg-play"), "each turn has a ▶ button");
  const turnText = turns[0].querySelectorAll("input")[0] as unknown as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  setter.call(turnText, `${turnText.value} edited`);
  turnText.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(50);
  assert.ok(/تغییر ذخیره‌نشده|ذخیره/.test(doc.querySelector(".save-pill")?.textContent ?? ""), "editing a turn marks the project dirty / saving");

  projectTab("آموزش و سؤال").click();
  await wait(150);
  assert.ok(doc.querySelectorAll(".rt-card").length > 0, "word cards are editable");
  assert.ok(doc.querySelector(".rt-card .seg-play"), "every learning card has a ▶ button");
  assert.ok(doc.querySelector(".rt-card .unit-linker"), "cards pick the turns they are heard in");
  const questionsTab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").startsWith("سؤالات")) as unknown as HTMLElement;
  questionsTab.click();
  await wait(100);
  assert.ok(doc.querySelectorAll(".rt-option").length >= 2, "question options are editable");

  // 1.0.19: audio and cover can be dragged from the computer onto their zones.
  projectTab("نمای کلی").click();
  await wait(150);
  const dropEvent = (type: string, names: string[]) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    const files = names.map((name) => ({ name, size: 2048, type: name.endsWith(".mp3") ? "audio/mpeg" : "" }));
    Object.defineProperty(event, "dataTransfer", {
      value: { types: ["Files"], files, items: files.map((file) => ({ kind: "file", type: file.type })), dropEffect: "none" },
    });
    return event;
  };
  const audioZone = doc.querySelector(".dropzone-audio .panel") as unknown as HTMLElement;
  assert.ok(audioZone, "the audio section is a drop zone");
  assert.match(doc.querySelector(".dropzone-audio")?.textContent ?? "", /بکشید و رها کنید/, "the zone tells that files can be dropped");
  audioZone.dispatchEvent(dropEvent("dragenter", ["take-2.mp3"]));
  await wait(30);
  assert.match(doc.querySelector(".dropzone-audio.is-accept .dropzone-overlay")?.textContent ?? "", /رها کنید تا صوت جایگزین شود/, "dragging shows what the drop will do");
  audioZone.dispatchEvent(dropEvent("drop", ["notes.txt", "take-2.mp3"]));
  await wait(250);
  assert.equal(doc.querySelector(".dropzone-overlay"), null, "the overlay goes away on drop");
  assert.match(doc.body.textContent ?? "", /take-2\.mp3/, "the dropped audio (first accepted file) was imported");
  const coverZone = doc.querySelector(".dropzone-cover .cover-box") as unknown as HTMLElement;
  assert.ok(coverZone, "the cover is its own drop zone inside the audio section");
  coverZone.dispatchEvent(dropEvent("drop", ["notes.pdf"]));
  await wait(80);
  assert.match(doc.body.textContent ?? "", /این نوع فایل اینجا پذیرفته نمی‌شود/, "a wrong file type is refused with a message");

  // 1.0.20: one-click Gemini voice for the dialogue (mock bridge: nothing is sent).
  const ttsButton = doc.querySelector(".tts-btn") as unknown as HTMLElement;
  assert.ok(ttsButton, "the overview offers Gemini voice generation");
  ttsButton.click();
  await wait(150);
  const ttsModal = () => doc.querySelector(".modal .tts-dialog");
  assert.ok(ttsModal(), "the generate dialog opens");
  assert.equal(doc.querySelectorAll(".tts-speaker select").length, 2, "one voice per speaker");
  assert.match(ttsModal()?.textContent ?? "", /اول کلید API را وارد کنید/, "asks for the key when none is saved");
  const areaSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
  const keyInput = doc.querySelector(".modal .tts-add textarea") as unknown as HTMLTextAreaElement;
  areaSetter.call(keyInput, "AIzaSyTEST-preview-key-0123456789");
  keyInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(30);
  (Array.from(doc.querySelectorAll(".modal button")).find((button) => /ذخیره کلید/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(100);
  const generate = Array.from(doc.querySelectorAll(".modal button")).find((button) => /^ساخت صدا$/.test((button.textContent ?? "").trim())) as unknown as HTMLButtonElement;
  assert.ok(generate && !generate.disabled, "generation is enabled once a key is saved");
  generate.click();
  await wait(1400);
  assert.match(ttsModal()?.textContent ?? "", /صدا ساخته و روی پروژه قرار گرفت/, "the result is reported");
  (Array.from(doc.querySelectorAll(".modal button")).find((button) => /^بستن$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(ttsModal(), null, "the generate dialog closes");

  // 1.0.22: a Gemini cover illustration (mock bridge: nothing is sent).
  const coverButton = doc.querySelector(".cover-gen-btn") as unknown as HTMLElement;
  assert.ok(coverButton, "the overview offers a Gemini cover image");
  coverButton.click();
  await wait(150);
  const coverModal = () => doc.querySelector(".modal .cover-gen");
  assert.ok(coverModal(), "the cover dialog opens");
  assert.match(coverModal()?.textContent ?? "", /کلید API برای تصویر لازم است/, "asks for an image key (the speech key is not reused for images)");
  assert.match(coverModal()?.textContent ?? "", /Stylized 2D character illustration/, "the full prompt with the fixed house style is shown");
  assert.match(coverModal()?.textContent ?? "", /No collage, speech bubbles, lettering/, "the prompt forbids any text");
  const sceneArea = () => doc.querySelector(".modal .cover-gen textarea:not(.tts-add-input)") as unknown as HTMLTextAreaElement;
  assert.match(sceneArea().value, /not established/, "the default scene asserts no venue");
  const writeButton = () => Array.from(doc.querySelectorAll(".modal button")).find((button) => /نوشتن صحنه از روی گفت‌وگو/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(writeButton() && !writeButton().disabled, "the speech key may write the scene (free text model)");
  const generateCover = () => Array.from(doc.querySelectorAll(".modal button")).find((button) => /ساخت تصویر|ساخت یکی دیگر/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(generateCover().disabled, "no image is generated without an image key");
  const imageKey = doc.querySelector(".modal .cover-gen .tts-add textarea") as unknown as HTMLTextAreaElement;
  areaSetter.call(imageKey, "AIzaSyIMAGE-preview-key-0123456789");
  imageKey.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(30);
  (Array.from(doc.querySelectorAll(".modal .cover-gen .tts-add button")).find((button) => /ذخیره کلید/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(100);
  writeButton().click();
  await wait(1100);
  assert.match(sceneArea().value, /greets/, "the scene was written from the dialogue");
  assert.ok(!generateCover().disabled, "generation is enabled once an image key is saved");
  generateCover().click();
  await wait(2600);
  assert.ok(doc.querySelector(".cover-gen-image"), "the generated image is shown before it is attached");
  assert.match(coverModal()?.textContent ?? "", /1280×768/, "the 5:3 size is reported");
  const use = Array.from(doc.querySelectorAll(".modal button")).find((button) => /استفاده به‌عنوان کاور|جایگزین کاور فعلی/.test(button.textContent ?? "")) as unknown as HTMLElement;
  assert.ok(use, "the image can be used as the cover");
  use.click();
  await wait(200);
  assert.equal(coverModal(), null, "the dialog closes once the cover is attached");

  // 1.0.18: the ReeTalk timeline offers the Whisper auto-sync in dialogue mode.
  projectTab("تایم‌لاین").click();
  await wait(200);
  const autoSync = Array.from(doc.querySelectorAll("button")).find((button) => /سینک خودکار با هوش مصنوعی/.test(button.textContent ?? "")) as unknown as HTMLElement;
  assert.ok(autoSync, "the ReeTalk timeline has the automatic sync button");
  assert.ok(autoSync.classList.contains("ai-sync-btn"), "the redesigned AI button is used");
  assert.ok(autoSync.querySelector("svg.ai-sparkle"), "with its sparkle icon");
  assert.match(autoSync.getAttribute("title") ?? "", /مکالمه/, "the button speaks about the dialogue");
  autoSync.click();
  await wait(100);
  assert.ok(doc.querySelector(".modal .autosync"), "the automatic sync dialog opens for a dialogue");
  assert.match(doc.querySelector(".modal")?.textContent ?? "", /سینک خودکار مکالمه/, "the dialog is in dialogue mode");
  assert.match(doc.querySelector(".modal .autosync")?.textContent ?? "", /نوبت/, "turn wording, not story lines");
  assert.equal(doc.querySelectorAll(".autosync-model").length, 2, "the same two models are offered");
  (Array.from(doc.querySelectorAll(".modal button")).find((button) => /^بستن$/.test((button.textContent ?? "").trim())) as unknown as HTMLElement).click();
  await wait(50);
  assert.equal(doc.querySelector(".modal .autosync"), null, "the dialog closes");
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.32: the sidebar groups packages by type and language", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const text = () => doc.body.textContent ?? "";

  const groups = Array.from(doc.querySelectorAll(".sidebar .nav-group"));
  assert.equal(groups.length, 2, "two package groups in the sidebar");
  assert.match(groups[0].textContent ?? "", /پکیج آهنگ‌ها/, "the first group is song packs");
  assert.match(groups[1].textContent ?? "", /پکیج ری‌تاک/, "the second group is ReeTalk packs");
  for (const group of groups) {
    const subs = group.querySelectorAll(".nav-sub-item");
    assert.equal(subs.length, 7, "every supported language is listed under each group");
    assert.match(group.textContent ?? "", /انگلیسی/);
    assert.match(group.textContent ?? "", /ترکی/);
    assert.match(group.textContent ?? "", /اسپانیایی/);
  }

  // The dashboard summarises both types instead of mixing every project in one grid.
  assert.equal(doc.querySelectorAll(".kind-panel").length, 2, "the dashboard has one panel per package type");
  assert.ok(doc.querySelectorAll(".project-card").length <= 6, "the dashboard shows only the recent projects");

  // Collapse / expand the song group.
  const caret = groups[0].querySelector(".nav-caret") as unknown as HTMLElement;
  assert.equal(caret.getAttribute("aria-expanded"), "true");
  caret.click();
  await wait(40);
  assert.equal(doc.querySelectorAll(".sidebar .nav-group")[0].querySelectorAll(".nav-sub-item").length, 0, "the song group collapses");
  assert.equal(window.localStorage.getItem("reedance.sidebar.open"), JSON.stringify({ song: false, reetalk: true }), "the open state is remembered");
  (doc.querySelectorAll(".sidebar .nav-caret")[0] as unknown as HTMLElement).click();
  await wait(40);

  const sub = (groupIndex: number, label: string) =>
    Array.from(doc.querySelectorAll(".sidebar .nav-group")[groupIndex].querySelectorAll(".nav-sub-item")).find((element) =>
      (element.textContent ?? "").includes(label),
    ) as unknown as HTMLElement;

  // Songs · English: only English songs, no ReeTalk.
  sub(0, "انگلیسی").click();
  await wait(80);
  assert.match(doc.querySelector(".page-head h1")?.textContent ?? "", /پکیج آهنگ‌ها · انگلیسی/, "the page title names the type and language");
  const englishSongs = Array.from(doc.querySelectorAll(".project-card h3")).map((element) => element.textContent);
  assert.ok(englishSongs.includes("Golden Hour") && englishSongs.includes("Paper Planes"), "English songs are listed");
  assert.ok(!englishSongs.includes("At the airport"), "ReeTalk packs are not mixed in");
  assert.ok(!englishSongs.includes("Gül Pembe"), "other languages are not mixed in");
  assert.ok(sub(0, "انگلیسی").classList.contains("nav-active"), "the sub-item is highlighted");
  assert.match(doc.querySelector(".topbar .crumb-current")?.textContent ?? "", /انگلیسی/, "the top bar shows the section");

  // ReeTalk · Turkish.
  sub(1, "ترکی").click();
  await wait(80);
  const turkishTalks = Array.from(doc.querySelectorAll(".project-card h3")).map((element) => element.textContent);
  assert.deepEqual(turkishTalks, ["Otelde"], "only Turkish ReeTalk packs");
  assert.ok(!Array.from(doc.querySelectorAll(".page-actions button")).some((button) => /آهنگ خالی/.test(button.textContent ?? "")), "no blank-song button in the ReeTalk section");

  // The group header shows every language of that type, grouped.
  (doc.querySelectorAll(".sidebar .nav-group-title")[1] as unknown as HTMLElement).click();
  await wait(80);
  assert.equal(doc.querySelectorAll(".lang-group").length, 2, "ReeTalk packs are grouped per language (EN, TR)");
  assert.equal(doc.querySelectorAll(".project-card").length, 4, "four ReeTalk projects in the preview");

  // Opening a project and going back returns to the same section.
  sub(0, "انگلیسی").click();
  await wait(80);
  const openButton = Array.from(doc.querySelectorAll(".project-card button")).find((button) => /باز کردن/.test(button.textContent ?? "")) as unknown as HTMLElement;
  openButton.click();
  await wait(200);
  assert.ok(doc.querySelector(".topbar .crumb-back"), "the project page has a back crumb");
  assert.match(doc.querySelector(".topbar .crumb-back")?.textContent ?? "", /پکیج آهنگ‌ها · انگلیسی/, "the back crumb names the section it came from");
  (doc.querySelector(".topbar .crumb-back") as unknown as HTMLElement).click();
  await wait(100);
  assert.match(doc.querySelector(".page-head h1")?.textContent ?? "", /پکیج آهنگ‌ها · انگلیسی/, "back returns to the same section");
  assert.ok(text().includes("Golden Hour"));

  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.33: the renderer styles and components contain no gradients", () => {
  const roots = ["src/renderer/styles", "src/renderer/components", "src/renderer/dev", "src/renderer/reels", "src/renderer/reeview"];
  const offenders: string[] = [];
  // 1.0.46: walk sub-folders too (components/voices).
  const walk = (dir: string): void => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) {
        walk(file);
        continue;
      }
      const text = fs.readFileSync(file, "utf8");
      if (/gradient/i.test(text)) offenders.push(file);
    }
  };
  for (const root of roots) walk(root);
  const html = fs.readFileSync("src/renderer/index.html", "utf8");
  if (/gradient/i.test(html)) offenders.push("src/renderer/index.html");
  assert.deepEqual(offenders, [], `gradients found in: ${offenders.join(", ")}`);
});

test("1.0.67: the song class is gone; a song has the voices tab and no class tab", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = doc.querySelector(".project-card");
  const openButton = Array.from(card!.querySelectorAll("button")).find((button) => /بازکردن|باز کردن|Open/i.test(button.textContent ?? ""));
  (openButton as unknown as HTMLElement).click();
  await wait(200);
  const tabs = Array.from(doc.querySelectorAll(".tab")).map((tab) => (tab.textContent ?? "").trim());
  assert.ok(tabs.some((tab) => tab.startsWith("ویس‌ها")), "the voices tab is there");
  assert.ok(!tabs.some((tab) => tab.startsWith("کلاس")), "no class tab");
  assert.ok(!fs.existsSync("src/renderer/components/class"), "no class components");
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.48: the voices tab edits, cuts, reviews and plays the teacher boxes", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = doc.querySelector(".project-card");
  assert.ok(card, "a demo song is listed");
  const openButton = Array.from(card!.querySelectorAll("button")).find((button) => /بازکردن|باز کردن|Open/i.test(button.textContent ?? ""));
  (openButton as unknown as HTMLElement).click();
  await wait(200);
  const tab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("ویس‌ها"));
  assert.ok(tab, "song projects get the voices tab");
  (tab as unknown as HTMLElement).click();
  await wait(250);

  // Edit view: the outline lists the teacher and every box; selecting a box opens its editor.
  assert.ok(doc.querySelector(".voices-tab .ve-outline"), "the voices outline renders");
  const items = doc.querySelectorAll(".ve-outline .ve-item");
  assert.ok(items.length >= 4, "the teacher and at least three demo boxes are listed");
  (items[1] as unknown as HTMLElement).click();
  await wait(120);
  assert.ok(doc.querySelector(".voices-tab .ce-editor"), "a box editor opens");

  const view = (label: string): HTMLElement => {
    const button = Array.from(doc.querySelectorAll(".voices-tab .ct-view")).find((element) => (element.textContent ?? "").includes(label));
    assert.ok(button, `voices view ${label}`);
    return button as unknown as HTMLElement;
  };
  for (const label of ["صدا", "بررسی"]) {
    view(label).click();
    await wait(150);
  }
  view("شبیه‌ساز").click();
  await wait(200);
  assert.ok(doc.querySelector(".vs-head"), "the simulator shows the teacher header");
  assert.ok(doc.querySelectorAll(".vs-box-head").length >= 3, "every box is drawn");
  const got = doc.querySelector(".vs-got") as unknown as HTMLElement;
  assert.ok(got, "the open box offers «متوجه شدم» from the start");
  got.click();
  await wait(150);
  assert.ok(doc.querySelector(".vs-checks"), "the box's checks open after «متوجه شدم»");
  assert.ok((doc.querySelector(".vs-check-count")?.textContent ?? "").includes("سؤال 1"), "the first check is shown");
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.49: every voice box can be recorded in the Studio, besides upload and drag & drop", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = doc.querySelector(".project-card");
  const openButton = Array.from(card!.querySelectorAll("button")).find((button) => /بازکردن|باز کردن|Open/i.test(button.textContent ?? ""));
  (openButton as unknown as HTMLElement).click();
  await wait(200);
  const tab = Array.from(doc.querySelectorAll(".tab")).find((element) => (element.textContent ?? "").includes("ویس‌ها"));
  (tab as unknown as HTMLElement).click();
  await wait(250);
  const audioView = Array.from(doc.querySelectorAll(".voices-tab .ct-view")).find((element) => (element.textContent ?? "").includes("صدا"));
  (audioView as unknown as HTMLElement).click();
  await wait(200);

  const rows = Array.from(doc.querySelectorAll(".va-list .va-row"));
  assert.ok(rows.length >= 3, "every box has a row");
  assert.equal(doc.querySelectorAll(".va-list .va-drop.dropzone-audio").length, rows.length, "every box row is a drop target");
  for (const row of rows) {
    const labels = Array.from(row.querySelectorAll("button")).map((button) => button.textContent ?? "");
    assert.ok(labels.some((label) => /^(ضبط|ضبط دوباره)$/.test(label.trim())), `record button in ${row.textContent}`);
    assert.ok(labels.some((label) => /بارگذاری|جایگزینی/.test(label)), "upload stays");
  }
  assert.ok(
    Array.from(doc.querySelectorAll(".voices-audio button")).some((button) => /ضبط یکجا|ضبط دوباره یکجا/.test(button.textContent ?? "")),
    "the single recording can be recorded too",
  );

  // jsdom has no microphone: the recorder opens and says so instead of failing.
  const record = Array.from(rows[0].querySelectorAll("button")).find((button) => /^(ضبط|ضبط دوباره)$/.test((button.textContent ?? "").trim()));
  (record as unknown as HTMLElement).click();
  await wait(150);
  assert.ok(doc.querySelector(".modal .vr"), "the recorder opens");
  assert.ok(doc.querySelector(".modal .vr-prompter"), "the box script is shown while recording");
  assert.match(doc.querySelector(".modal .callout")?.textContent ?? "", /در دسترس نیست|جایگزین می‌شود/);
  const start = Array.from(doc.querySelectorAll(".modal button")).find((button) => (button.textContent ?? "").includes("شروع ضبط")) as unknown as HTMLButtonElement;
  assert.ok(start?.disabled, "recording cannot start without a microphone");
  (doc.querySelector(".modal-close") as unknown as HTMLElement).click();
  await wait(100);
  assert.equal(doc.querySelector(".modal .vr"), null, "the recorder closes");
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.50: ReeView lists the film, syncs it on the timeline, edits, previews and gates the cut", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const nav = Array.from(doc.querySelectorAll(".nav-item")).find((element) => (element.textContent ?? "").includes("ReeView"));
  assert.ok(nav, "the sidebar has the ReeView section");
  (nav as unknown as HTMLElement).click();
  await wait(200);
  const film = doc.querySelector(".rv-film");
  assert.ok(film, "the demo film is listed");
  assert.match(film!.textContent ?? "", /0\/5/, "no clips yet");
  (film as unknown as HTMLElement).click();
  await wait(250);

  // Steps and the film drop zone.
  assert.equal(doc.querySelectorAll(".rv-steps .rv-step").length, 5, "five steps: JSON, film, sync, cut, pack");
  assert.ok(doc.querySelector(".rv-video-zone.dropzone-video"), "the film can be dropped");

  // Timeline: the overview has every card, the lane draws the card range and its sentences.
  assert.equal(doc.querySelectorAll(".rv-overview .rv-ov-card").length, 5);
  assert.ok(doc.querySelector(".rv-lane .rv-range"), "the card range is drawn");
  const bars = doc.querySelectorAll(".rv-lane .rv-line-bar");
  assert.ok(bars.length >= 2, "every sentence has a bar");
  const startField = doc.querySelector(".rv-bounds .rv-time") as unknown as HTMLInputElement;
  const before = startField.value;
  const plus = Array.from(doc.querySelectorAll(".rv-nudges .rv-nudge")).find((button) => (button.textContent ?? "") === "+1s") as unknown as HTMLElement;
  plus.click();
  await wait(80);
  assert.notEqual((doc.querySelector(".rv-bounds .rv-time") as unknown as HTMLInputElement).value, before, "+1 s moves the card");
  // 1.0.53: every card starts confirmed; a nudge is saved at once and pins the card as an anchor.
  await wait(100);
  const badges = (): string[] => Array.from(doc.querySelectorAll(".rv-sync .badge")).map((item) => item.textContent ?? "");
  assert.match(badges()[0], /همهٔ کارت‌ها تأییدشده/, "cards are confirmed by default");
  assert.match(badges()[1], /^1 کارت دستی/, "the moved card becomes an anchor without a confirm click");
  const transport = (label: string): HTMLElement =>
    Array.from(doc.querySelectorAll(".rv-transport button")).find((button) => (button.textContent ?? "").includes(label)) as unknown as HTMLElement;
  transport("نیاز به اصلاح دارد").click();
  await wait(150);
  assert.match(badges()[0], /^1 کارت نیاز به اصلاح/, "a marked card needs a fix");
  assert.match(doc.querySelector(".rv-steps")?.textContent ?? "", /1 کارت نیاز به اصلاح/, "the sync step shows the open card");
  transport("زمان این کارت درست است").click();
  await wait(150);
  assert.match(badges()[0], /همهٔ کارت‌ها تأییدشده/, "clearing the mark confirms the card again");
  // Undo / redo of the mark from the header.
  const history = (key: string): HTMLButtonElement =>
    Array.from(doc.querySelectorAll(".rv-head-tools button")).find((button) => (button.getAttribute("title") ?? "").includes(key)) as unknown as HTMLButtonElement;
  assert.equal(history("Ctrl+Z").disabled, false, "undo is on after an edit");
  history("Ctrl+Z").click();
  await wait(200);
  assert.match(badges()[0], /^1 کارت نیاز به اصلاح/, "undo puts the mark back");
  history("Ctrl+Shift+Z").click();
  await wait(200);
  assert.match(badges()[0], /همهٔ کارت‌ها تأییدشده/, "redo clears it again");
  const fit = Array.from(doc.querySelectorAll(".rv-sync button")).find((button) => (button.textContent ?? "").includes("محاسبه از کارت")) as unknown as HTMLElement;
  fit.click();
  await wait(50);
  assert.equal((doc.querySelector(".rv-sync .rv-num") as unknown as HTMLInputElement).value, "1.000", "one anchor fits a 1 s offset");

  const tab = (label: string): void => {
    const element = Array.from(doc.querySelectorAll(".tab")).find((item) => (item.textContent ?? "").includes(label));
    assert.ok(element, `tab ${label}`);
    (element as unknown as HTMLElement).click();
  };

  // Content: every part of a card opens; the word-by-word editor is there.
  tab("محتوا");
  await wait(150);
  assert.ok(doc.querySelector(".rv-editor .rv-tokens"), "sentences show their word-by-word tokens");
  for (const label of ["واژگان", "گرامر", "جمله‌ها و اصطلاحات", "نکته‌ها", "تمرین"]) {
    const sub = Array.from(doc.querySelectorAll(".rv-edit-body .tab")).find((item) => (item.textContent ?? "").includes(label));
    assert.ok(sub, `content part ${label}`);
    (sub as unknown as HTMLElement).click();
    await wait(60);
    assert.ok(doc.querySelector(".rv-edit-body .rv-items"), `${label} lists its items`);
  }

  // Preview: the phone shows the sentences; without a film or clip they cannot play.
  tab("پیش‌نمایش");
  await wait(150);
  assert.ok(doc.querySelectorAll(".rv-phone .rv-sim-line").length >= 2, "the phone lists the sentences");
  assert.ok((doc.querySelector(".rv-phone .rv-sim-line") as unknown as HTMLButtonElement).disabled, "no sound source yet");
  // The tabs of the Android scene page (1.0.74): grammar, sentences & expressions and notes are separate tabs.
  for (const label of ["کلمه‌به‌کلمه", "واژگان", "گرامر", "جمله‌ها و اصطلاحات", "نکته‌ها", "تمرین"]) {
    const sub = Array.from(doc.querySelectorAll(".rv-sim-tabs button")).find((item) => (item.textContent ?? "") === label);
    assert.ok(sub, `phone tab ${label}`);
    (sub as unknown as HTMLElement).click();
    await wait(40);
  }
  assert.ok(doc.querySelector(".rv-phone .rv-q"), "practice renders the questions");
  assert.equal(doc.querySelector(".rv-phone .rvp-video"), null, "practice hides the video like the app");
  const back = doc.querySelector(".rv-phone .rvp-topbar .rvp-icon") as unknown as HTMLElement;
  back.click();
  await wait(60);
  assert.equal(doc.querySelectorAll(".rv-phone .rvp-scene").length, 5, "the film page lists every scene");

  // Cut and pack: blocked until a readable film is linked.
  tab("برش و بسته");
  await wait(150);
  const cut = Array.from(doc.querySelectorAll(".rv-cut button")).find((button) => /برش \d+ کارت/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(cut?.disabled, "the one-click cut waits for the film");
  const pack = Array.from(doc.querySelectorAll(".rv-cut button")).find((button) => (button.textContent ?? "").includes("ساخت بسته")) as unknown as HTMLButtonElement;
  assert.ok(pack?.disabled, "the pack waits for the clips");
  tab("بررسی");
  await wait(100);
  assert.ok(doc.querySelector(".rv-checks .rv-issues"), "the checks list the warnings");
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.54: ReeView reels — share-card templates, words one by one, palettes, undo and one reel per card", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  (Array.from(doc.querySelectorAll(".nav-item")).find((element) => (element.textContent ?? "").includes("ReeView")) as unknown as HTMLElement).click();
  await wait(200);
  (doc.querySelector(".rv-film") as unknown as HTMLElement).click();
  await wait(250);
  const reelsTab = Array.from(doc.querySelectorAll(".tab")).find((item) => (item.textContent ?? "").includes("ریلز و شبکه‌های اجتماعی")) as unknown as HTMLElement;
  assert.ok(reelsTab, "the project has a reels tab");
  reelsTab.click();
  await wait(300);
  assert.ok(doc.querySelector(".rv-reels[data-native-undo]"), "the reels studio mounts and keeps Ctrl+Z for itself");
  const canvas = doc.querySelector("canvas.rv-reels-canvas") as unknown as HTMLCanvasElement;
  assert.ok(canvas, "the preview canvas is there");
  assert.equal(canvas.width, 540, "9:16 preview, 540 px wide");
  assert.equal(doc.querySelectorAll(".rv-reel-template").length, 5, "five templates");
  assert.equal(doc.querySelectorAll(".rv-reel-format").length, 4, "four sizes");
  assert.equal(doc.querySelectorAll(".rv-palette").length, 7, "the seven share-card palettes");
  assert.equal(doc.querySelectorAll(".rv-reel-font").length, 15, "fifteen fonts for the sentence");
  assert.ok(doc.querySelectorAll(".rv-reel-words .rv-reel-word").length >= 3, "the words of the part are listed with their meaning");
  assert.match(doc.querySelector(".rv-reel-template.is-on")?.textContent ?? "", /پوستر/, "the poster (share card) is the default");
  const render = Array.from(doc.querySelectorAll(".rv-reels .reels-export button")).find((button) => (button.textContent ?? "").includes("MP4")) as unknown as HTMLButtonElement;
  assert.ok(render.disabled, "no clip and no film: the MP4 waits");
  assert.match(doc.querySelector(".rv-reels .reels-issues")?.textContent ?? "", /کلیپ|فیلم/, "the reason is listed");

  // Template, then undo / redo from the toolbar.
  (Array.from(doc.querySelectorAll(".rv-reel-template")).find((element) => /سینمایی/.test(element.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(80);
  assert.match(doc.querySelector(".rv-reel-template.is-on")?.textContent ?? "", /سینمایی/);
  const tool = (key: string): HTMLButtonElement =>
    Array.from(doc.querySelectorAll(".rv-reels .reels-toolbar button")).find((button) => (button.getAttribute("title") ?? "").includes(key)) as unknown as HTMLButtonElement;
  tool("Ctrl+Z").click();
  await wait(80);
  assert.match(doc.querySelector(".rv-reel-template.is-on")?.textContent ?? "", /پوستر/, "undo brings the poster back");
  tool("Ctrl+Shift+Z").click();
  await wait(80);
  assert.match(doc.querySelector(".rv-reel-template.is-on")?.textContent ?? "", /سینمایی/, "redo");

  // Palette and size.
  (Array.from(doc.querySelectorAll(".rv-palette")).find((element) => /نعنایی/.test(element.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(60);
  assert.equal(doc.querySelector(".rv-palette.is-on")?.getAttribute("title"), "نعنایی");
  (Array.from(doc.querySelectorAll(".rv-reel-format")).find((element) => /افقی/.test(element.textContent ?? "")) as unknown as HTMLElement).click();
  await wait(80);
  assert.equal((doc.querySelector("canvas.rv-reels-canvas") as unknown as HTMLCanvasElement).width, 960, "16:9 preview");

  // One reel per card with the same design.
  (Array.from(doc.querySelectorAll(".rv-reels .reels-toolbar button")).find((button) => (button.textContent ?? "").includes("برای همهٔ کارت‌ها")) as unknown as HTMLElement).click();
  await wait(80);
  assert.equal(doc.querySelectorAll(".rv-reels .reels-picker option").length, 5, "one reel for each of the five cards");
  await wait(700);
  assert.deepEqual(errors, [], errors.join("; "));
});

test("1.0.73: songs, ReeTalk dialogues and ReeView films can be deleted, with a clear confirmation", async () => {
  const { window, errors } = await boot("http://localhost/");
  const doc = window.document;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const titles = (): string[] => Array.from(doc.querySelectorAll(".project-card h3")).map((element) => (element.textContent ?? "").trim());
  const buttonIn = (root: ParentNode, pattern: RegExp): HTMLElement | undefined =>
    Array.from(root.querySelectorAll("button")).find((button) => pattern.test((button.textContent ?? "").trim())) as unknown as HTMLElement | undefined;

  const deleteCard = async (index: number): Promise<{ title: string; modal: string }> => {
    const card = doc.querySelectorAll(".project-card")[index];
    assert.ok(card, `a project card at ${index}`);
    const title = (card.querySelector("h3")?.textContent ?? "").trim();
    const remove = buttonIn(card, /^حذف$/);
    assert.ok(remove, "every project card has a delete button");
    remove!.click();
    await wait(60);
    const modal = doc.querySelector(".modal");
    assert.ok(modal, "deleting asks first");
    const text = modal!.textContent ?? "";
    assert.ok(modal!.querySelector(".toggle input[type=checkbox]"), "the package folder is a separate choice");
    assert.equal((modal!.querySelector(".toggle input[type=checkbox]") as unknown as HTMLInputElement).checked, false, "packs stay by default");
    buttonIn(modal!, /^حذف پروژه$/)!.click();
    await wait(150);
    assert.equal(doc.querySelector(".modal"), null, "the dialog closes");
    return { title, modal: text };
  };

  // A song: cancel first, then delete.
  const firstCard = doc.querySelectorAll(".project-card")[0];
  buttonIn(firstCard, /^حذف$/)!.click();
  await wait(60);
  assert.match(doc.querySelector(".modal h2")?.textContent ?? "", /^حذف /);
  buttonIn(doc.querySelector(".modal")!, /^انصراف$/)!.click();
  await wait(60);
  assert.equal(doc.querySelector(".modal"), null, "cancel keeps everything");
  const before = titles();
  const song = await deleteCard(0);
  assert.match(song.modal, /این کار برنمی‌گردد/);
  assert.match(song.modal, /catalog\.json/, "the dialog names what the package folder holds");
  assert.ok(!titles().includes(song.title), `"${song.title}" is gone from the library`);
  assert.equal(titles().length >= before.length - 1, true);

  // A ReeTalk dialogue from its own section.
  const group = Array.from(doc.querySelectorAll(".nav-group")).find((element) => (element.querySelector(".nav-group-title")?.textContent ?? "").includes("ری‌تاک"));
  const english = Array.from(group!.querySelectorAll(".nav-sub-item")).find((element) => (element.textContent ?? "").includes("انگلیسی")) as unknown as HTMLElement;
  english.click();
  await wait(150);
  const talk = await deleteCard(0);
  assert.match(talk.modal, /ری‌تاک/);
  assert.ok(!titles().includes(talk.title));

  // A ReeView film.
  (Array.from(doc.querySelectorAll(".nav-item")).find((element) => (element.textContent ?? "").includes("ReeView")) as unknown as HTMLElement).click();
  await wait(200);
  assert.equal(doc.querySelectorAll(".rv-film").length, 1);
  (doc.querySelector(".rv-film .rv-danger") as unknown as HTMLElement).click();
  await wait(60);
  assert.match(doc.querySelector(".modal h2")?.textContent ?? "", /فیلم ری‌ویو/);
  assert.match(doc.querySelector(".modal")?.textContent ?? "", /کلیپ‌های بریده‌شده/);
  assert.ok(doc.querySelector(".rv-steps") === null, "the delete button does not open the film");
  buttonIn(doc.querySelector(".modal")!, /^حذف پروژه$/)!.click();
  await wait(200);
  assert.equal(doc.querySelectorAll(".rv-film").length, 0, "the film is gone");
  assert.deepEqual(errors, [], errors.join("; "));
});
