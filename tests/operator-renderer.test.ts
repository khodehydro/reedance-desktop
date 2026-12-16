import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { build, type Metafile } from "esbuild";
import { JSDOM } from "jsdom";
import { OPERATOR_FORBIDDEN_INPUTS, operatorStubsEsbuild } from "../scripts/edition.mjs";

/**
 * Reedance Operator renderer (1.0.55): the operator edition is bundled the way
 * the operator build does it (edition define + studio-only modules swapped for
 * their stubs) and mounted in jsdom against the mock bridge. Songs only: no
 * ReeView, ReeTalk, reels, statistics or .rdpack export, and the song
 * ends in «خروجی بستهٔ کار».
 */
const repo = path.join(__dirname, "..");

let bundled: Promise<{ code: string; metafile: Metafile }> | null = null;

function bundle(): Promise<{ code: string; metafile: Metafile }> {
  bundled ??= build({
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
      sourcefile: "operator-entry.tsx",
      loader: "tsx",
    },
    absWorkingDir: repo,
    bundle: true,
    write: false,
    metafile: true,
    format: "iife",
    globalName: "ReedanceApp",
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    loader: { ".css": "empty", ".png": "dataurl", ".woff2": "empty", ".woff": "empty" },
    define: { "process.env.NODE_ENV": '"production"', __REEDANCE_EDITION__: '"operator"' },
    alias: { "@shared": path.join(repo, "src/shared") },
    plugins: [operatorStubsEsbuild()],
    logLevel: "silent",
  }).then((result) => ({ code: result.outputFiles[0].text, metafile: result.metafile }));
  return bundled;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function boot() {
  const { code } = await bundle();
  const dom = new JSDOM(`<!doctype html><html lang="fa" dir="rtl"><head></head><body><div id="root"></div></body></html>`, {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: "http://localhost/",
  });
  const { window } = dom;
  const win = window as unknown as Record<string, unknown>;
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  win.structuredClone = (value: unknown) => structuredClone(value);
  (window as unknown as { URL: typeof URL }).URL.createObjectURL = () => "blob:mock";
  (window as unknown as { URL: typeof URL }).URL.revokeObjectURL = () => undefined;
  (window.HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () =>
    new Proxy({}, { get: (_target, prop) => (prop === "measureText" ? () => ({ width: 12 }) : () => undefined), set: () => true });
  (window.HTMLMediaElement.prototype as unknown as { play: () => Promise<void> }).play = () => Promise.resolve();
  (window.HTMLMediaElement.prototype as unknown as { pause: () => void }).pause = () => undefined;
  const errors: string[] = [];
  window.addEventListener("error", (event: ErrorEvent) => errors.push(String(event.message)));
  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => errors.push(String(event.reason)));
  window.eval(`${code}\n;window.__mountReedance = ReedanceApp.mount;`);
  (window as unknown as { __mountReedance: (el: Element) => void }).__mountReedance(window.document.getElementById("root")!);
  await pause(300);
  return { window, errors };
}

test("1.0.55: the operator renderer bundle holds none of the studio-only modules", async () => {
  const { metafile, code } = await bundle();
  const inputs = Object.keys(metafile.inputs);
  // The browser-preview mock (and what only it imports) is in this test bundle only: the operator's Vite build swaps it too.
  const allowedHere = (input: string) => /^(src\/renderer\/dev\/|contracts\/fixtures\/|tests\/fixtures\/|src\/shared\/reeviewReels\.ts$)/.test(input);
  const leaked = inputs.filter((input) => !allowedHere(input) && OPERATOR_FORBIDDEN_INPUTS.some((pattern) => pattern.test(input)));
  assert.deepEqual(leaked, []);
  assert.ok(inputs.includes("src/renderer/operator/ReeviewHome.stub.tsx"), "the ReeView page is the stub");
  assert.ok(inputs.includes("src/renderer/components/voices/VoicesTab.tsx"), "the voices tab is the real one");
  assert.ok(!inputs.some((input) => input.startsWith("src/renderer/reels/")), "no reels renderer");
  assert.ok(code.includes("Reedance Operator"));
});

test("1.0.55: Reedance Operator — songs only, no studio pages, and the song ends in a work package", async () => {
  const { window, errors } = await boot();
  const doc = window.document;
  const text = () => doc.body.textContent ?? "";
  assert.deepEqual(errors, []);
  assert.ok(text().includes("Song Operator"), "the sidebar names the operator app");
  const nav = () => Array.from(doc.querySelectorAll(".nav-item")).map((item) => item.textContent ?? "");
  assert.ok(!nav().some((label) => /ReeView/.test(label)), "no ReeView in the sidebar");
  assert.ok(!nav().some((label) => /آمار/.test(label)), "no statistics in the sidebar");
  assert.ok(nav().some((label) => /بستهٔ کار/.test(label)), "the work package entry is in the sidebar");
  assert.ok(!doc.querySelector(".nav-group-title") || !Array.from(doc.querySelectorAll(".nav-group-title")).some((item) => /ری‌تاک/.test(item.textContent ?? "")), "no ReeTalk group");

  // Library: no export history, no quick export, no package folder; a button opens work packages.
  assert.ok(!text().includes("آخرین خروجی‌ها"));
  assert.ok(!text().includes("نسخه‌های صادرشده"));
  assert.ok(!Array.from(doc.querySelectorAll(".project-card button")).some((button) => /خروجی سریع|^پوشه$/.test((button.textContent ?? "").trim())));
  assert.ok(Array.from(doc.querySelectorAll(".page-actions button")).some((button) => /باز کردن بستهٔ کار/.test(button.textContent ?? "")));
  assert.ok(Array.from(doc.querySelectorAll(".project-card")).length > 0, "song cards are listed");
  assert.ok(!Array.from(doc.querySelectorAll(".project-card")).some((card) => /ری‌تاک|ReeTalk/.test(card.textContent ?? "")), "ReeTalk projects are not listed");

  // Settings: the operator name, no output folder or pack publishing switches; Gemini keys stay.
  (Array.from(doc.querySelectorAll(".nav-item")).find((item) => /تنظیمات/.test(item.textContent ?? "")) as unknown as HTMLElement).click();
  await pause(150);
  assert.ok(text().includes("نام اپراتور"));
  assert.ok(!text().includes("پوشهٔ خروجی‌ها"));
  assert.ok(!text().includes("انتشار ویس‌ها در بسته"));
  assert.ok(text().includes("Gemini TTS") && text().includes("تست همهٔ کلیدها"), "each operator enters their own Gemini keys");
  assert.ok(text().includes("Reedance Operator"));

  // A song: the voices tab and the simulator, but no reels or export tab (and no class: it is gone).
  (Array.from(doc.querySelectorAll(".nav-item")).find((item) => /داشبورد/.test(item.textContent ?? "")) as unknown as HTMLElement).click();
  await pause(150);
  const card = doc.querySelector(".project-card")!;
  (Array.from(card.querySelectorAll("button")).find((button) => /باز کردن|بازکردن|Open/.test(button.textContent ?? "")) as unknown as HTMLElement).click();
  await pause(250);
  const tabs = Array.from(doc.querySelectorAll(".tab")).map((tab) => (tab.textContent ?? "").trim());
  for (const name of ["تایم‌لاین", "متن و واژه", "داستان", "آموزش", "آزمون", "ویس‌ها", "شبیه‌ساز اندروید"]) {
    assert.ok(tabs.some((tab) => tab.startsWith(name)), `the ${name} tab is there`);
  }
  for (const name of ["کلاس", "ریلز", "خروجی"]) assert.ok(!tabs.some((tab) => tab.startsWith(name)), `no ${name} tab`);
  const headButtons = () => Array.from(doc.querySelectorAll(".project-head-actions button"));
  assert.ok(!headButtons().some((button) => /بازبینی و خروجی/.test(button.textContent ?? "")), "no review & export");
  const workButton = headButtons().find((button) => /خروجی بستهٔ کار/.test(button.textContent ?? ""));
  assert.ok(workButton, "the project ends in «خروجی بستهٔ کار»");

  // The export asks for the operator's name once, then builds the package.
  (workButton as unknown as HTMLElement).click();
  await pause(150);
  const modal = () => doc.querySelector(".modal")!;
  assert.ok(/خروجی بستهٔ کار/.test(modal().textContent ?? ""));
  const nameInput = modal().querySelector("input") as unknown as HTMLInputElement;
  assert.ok(nameInput, "with no name in Settings the dialog asks for it");
  const saveButton = () => Array.from(modal().querySelectorAll("button")).find((button) => /ذخیرهٔ بستهٔ کار/.test(button.textContent ?? "")) as unknown as HTMLButtonElement;
  assert.ok(saveButton().disabled, "no package without a name");
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(nameInput, "Sara");
  nameInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await pause(50);
  const note = modal().querySelector("textarea") as unknown as HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(note, "Chorus checked");
  note.dispatchEvent(new window.Event("input", { bubbles: true }));
  await pause(50);
  saveButton().click();
  await pause(250);
  const done = modal().textContent ?? "";
  assert.ok(/بستهٔ کار آماده است/.test(done), done.slice(0, 300));
  assert.ok(/Sara/.test(done), "the operator name is in the package");
  assert.ok(/فقط برای Reedance Studio/.test(done), "the operator is told only the studio opens it");
  assert.ok(/امضا/.test(done), "and that it is signed with their key (1.0.57)");
  assert.deepEqual(errors, []);
});
