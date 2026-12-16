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
// Reels fonts (1.0.68): caption, poster, retro and hand-written faces.
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/800.css";
import "@fontsource/anton/400.css";
import "@fontsource/bebas-neue/400.css";
import "@fontsource/permanent-marker/400.css";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/pacifico/400.css";
import "@fontsource/luckiest-guy/400.css";
import "@fontsource/press-start-2p/400.css";
import "@fontsource/noto-nastaliq-urdu/arabic-400.css";
import "@fontsource/noto-nastaliq-urdu/arabic-700.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/timeline.css";
import "./styles/preview.css";
import "./styles/simsync.css";
import "./styles/reels.css";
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
