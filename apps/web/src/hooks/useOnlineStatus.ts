"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Hook returning a boolean tracking navigator.onLine state.
 * Returns true when online or in SSR context (navigator undefined).
 * Returns false when navigator.onLine is false.
 */
export function useOnlineStatus(): boolean {
  // Always initialize to true to match SSR output and avoid hydration mismatch.
  // The actual navigator.onLine value is synced in the useEffect below.
  const [isOnline, setIsOnline] = useState(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    // Re-read navigator.onLine inside effect to catch race conditions
    try {
      if (typeof navigator !== "undefined") {
        const currentOnline = navigator.onLine;
        if (currentOnline !== isOnline) {
          setIsOnline(currentOnline);
        }
      }
    } catch {
      // navigator access failed, keep current state
    }

    const handler = () => {
      if (mountedRef.current) {
        try {
          setIsOnline(navigator.onLine);
        } catch {
          // navigator access failed
        }
      }
    };

    window.addEventListener("online", handler);
    window.addEventListener("offline", handler);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("online", handler);
      window.removeEventListener("offline", handler);
    };
  }, []);

  return isOnline;
}
