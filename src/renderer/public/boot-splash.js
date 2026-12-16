/*
 * Brand splash (index.html, 1.0.67): start its motion only when the window is really on screen.
 *
 * The Electron window is created hidden and shown on "ready-to-show", so the page runs for a while before anyone
 * can see it. This classic script runs right after the splash markup (before the app bundle): it arms the splash
 * and, once the document is visible, adds `is-running` and stores the moment in data-shown-at. App.tsx keeps the
 * splash up for a minimum time counted from that moment (SPLASH_MIN_VISIBLE_MS), so the splash is always seen.
 */
(function () {
  var splash = document.getElementById("boot-splash");
  if (!splash) return;
  splash.setAttribute("data-armed", "1");
  function start() {
    if (splash.hasAttribute("data-shown-at")) return;
    splash.setAttribute("data-shown-at", String(performance.now()));
    splash.classList.add("is-running");
    splash.dispatchEvent(new Event("reedance-splash-shown"));
  }
  if (document.visibilityState === "visible") {
    start();
    return;
  }
  document.addEventListener("visibilitychange", function onVisible() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", onVisible);
    start();
  });
})();
