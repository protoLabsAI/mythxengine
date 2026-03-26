"use client";

import { useState, useEffect, useCallback } from "react";
import { type FontScale, DEFAULT_FONT_SCALE, applyFontScale } from "@/lib/typography";

const STORAGE_KEY = "mythx-font-scale";

/**
 * Hook to read and update the font scale preference.
 * Persists to localStorage and applies CSS custom properties.
 */
export function useFontScale() {
  const [scale, setScaleState] = useState<FontScale>(DEFAULT_FONT_SCALE);

  // Read from localStorage on mount and apply
  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    const initial =
      stored === "sm" || stored === "md" || stored === "lg" ? stored : DEFAULT_FONT_SCALE;
    setScaleState(initial);
    applyFontScale(initial);

    // Listen for cross-tab changes
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        const val = e.newValue as FontScale;
        if (val === "sm" || val === "md" || val === "lg") {
          setScaleState(val);
          applyFontScale(val);
        }
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setScale = useCallback((newScale: FontScale) => {
    setScaleState(newScale);
    localStorage.setItem(STORAGE_KEY, newScale);
    applyFontScale(newScale);
  }, []);

  return { scale, setScale };
}
