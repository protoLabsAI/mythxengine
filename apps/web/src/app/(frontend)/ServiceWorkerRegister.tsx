"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
        if (process.env.NODE_ENV === "development") {
          console.error("[ServiceWorkerRegister] Registration failed:", err);
        }
      });
    }
  }, []);

  return null;
}
