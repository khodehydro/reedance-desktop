import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/estedad/400.css";
import "@fontsource/estedad/500.css";
import "@fontsource/estedad/600.css";
import "@fontsource/estedad/700.css";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/700.css";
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
