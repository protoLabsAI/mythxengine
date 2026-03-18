/**
 * Desktop Renderer Entry Point
 *
 * Mounts the React SPA into the DOM.
 * Imports globals.css from the web app for Tailwind + theme.
 */

import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

// Import shared styles from the web app
import "@/app/globals.css";

const container = document.getElementById("app");
if (!container) {
  throw new Error("Root element #app not found");
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
