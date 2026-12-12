import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/estedad/400.css";
import "@fontsource/estedad/500.css";
import "@fontsource/estedad/600.css";
import "@fontsource/estedad/700.css";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/700.css";
// Reels fonts (1.0.45): drawn on the reel canvas, bundled so rendering stays offline.
import "@fontsource/lalezar/400.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/800.css";
import "@fontsource/playfair-display/400.css";
import "@fontsource/playfair-display/700.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/timeline.css";
import "./styles/preview.css";
import "./styles/simsync.css";
import "./styles/reels.css";
import "./styles/class.css";
import "./styles/voices.css";
import "./styles/reeview.css";
import App from "./App";

const container = document.getElementById("root");
if (!container) throw new Error("renderer root element is missing");

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Hand over from the static boot splash to the React splash once the first
// paint has happened, so the window never flashes empty content.
requestAnimationFrame(() => {
  window.setTimeout(() => {
    const splash = document.getElementById("boot-splash");
    if (!splash) return;
    splash.style.opacity = "0";
    window.setTimeout(() => splash.remove(), 420);
  }, 120);
});
