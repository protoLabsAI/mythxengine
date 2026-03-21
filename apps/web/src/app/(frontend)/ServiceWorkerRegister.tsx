"use client";

import { useEffect } from "react";

/**
 * ServiceWorkerRegister — registers the compiled service worker (public/sw.js).
 *
 * The SW is compiled by scripts/build-sw.mjs as a post-build step, so this
 * component performs manual registration instead of relying on @serwist/next's
 * automatic injection (which causes RSC module-ID instability in Next.js 15).
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      typeof caches !== "undefined"
    ) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then((registration) => {
          if (process.env.NODE_ENV === "development") {
            console.log("[SW] Registered with scope:", registration.scope);
          }
        })
        .catch((err) => {
          if (process.env.NODE_ENV === "development") {
            console.warn("[SW] Registration failed:", err);
          }
        });
    }
  }, []);

  return null;
}
