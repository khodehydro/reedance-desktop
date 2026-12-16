/**
 * Brand splash (1.0.67): the window is created hidden and shown on "ready-to-show", so the splash must not count
 * its time or play its entrance before it is on screen. public/boot-splash.js starts it on visibility; App.tsx
 * keeps it up SPLASH_MIN_VISIBLE_MS from that moment; the operator build names its edition.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { JSDOM } from "jsdom";

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "src/renderer/index.html"), "utf8");
const script = fs.readFileSync(path.join(root, "src/renderer/public/boot-splash.js"), "utf8");

test("the splash markup: mascot, letter-by-letter name, edition, loader, and the visibility script before the app", () => {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const splash = doc.getElementById("boot-splash");
  assert.ok(splash);
  assert.ok(splash!.querySelector("img.boot-mascot[src='./splash-mascot.png']"));
  assert.equal(splash!.querySelectorAll(".boot-ring").length, 3);
  assert.equal(
    Array.from(splash!.querySelectorAll(".boot-word span"))
      .map((span) => span.textContent)
      .join(""),
    "Reedance",
  );
  assert.ok(html.includes('<div class="boot-edition" aria-hidden="true">Studio</div>'), "vite.config.ts swaps this exact label for the operator");
  assert.equal(splash!.querySelectorAll(".boot-eq i").length, 5);
  const scripts = Array.from(doc.querySelectorAll("script")).map((element) => element.getAttribute("src"));
  assert.deepEqual(scripts, ["./boot-splash.js", "./main.tsx"], "the classic splash script runs before the app module");
  assert.ok(!/gradient/i.test(html));
  assert.match(html, /#boot-splash:not\(\.is-running\) \* \{\s*animation-play-state: paused !important;/, "nothing moves before the window is seen");
  assert.ok(fs.existsSync(path.join(root, "src/renderer/public/fonts/estedad-black-brand.woff2")));
  assert.match(html, /url\("\.\/fonts\/estedad-black-brand\.woff2"\)/);
});

test("boot-splash.js starts the splash only when the window becomes visible and records that moment", () => {
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  const { window } = dom;
  let state = "hidden";
  Object.defineProperty(window.document, "visibilityState", { configurable: true, get: () => state });
  const splash = window.document.getElementById("boot-splash")!;
  let shownEvents = 0;
  splash.addEventListener("reedance-splash-shown", () => (shownEvents += 1));
  window.eval(script);
  assert.equal(splash.getAttribute("data-armed"), "1");
  assert.ok(!splash.classList.contains("is-running"), "a hidden window does not start the splash");
  assert.equal(splash.getAttribute("data-shown-at"), null);
  state = "visible";
  window.document.dispatchEvent(new window.Event("visibilitychange"));
  assert.ok(splash.classList.contains("is-running"));
  assert.ok(Number.isFinite(Number(splash.getAttribute("data-shown-at"))));
  assert.equal(shownEvents, 1);
  window.document.dispatchEvent(new window.Event("visibilitychange"));
  assert.equal(shownEvents, 1, "started once");
});

test("App keeps the splash up long enough after it is seen, and the operator build names its edition", () => {
  const app = fs.readFileSync(path.join(root, "src/renderer/App.tsx"), "utf8");
  const min = Number(/const SPLASH_MIN_VISIBLE_MS = (\d+);/.exec(app)?.[1]);
  assert.ok(min >= 1800 && min <= 3000, String(min));
  assert.match(app, /getAttribute\("data-shown-at"\)/);
  const vite = fs.readFileSync(path.join(root, "vite.config.ts"), "utf8");
  assert.match(vite, /">Studio<", ">Operator<"/);
});
