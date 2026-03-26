"use client";

import { useState, useEffect, useCallback } from "react";
import {
  type FontScale,
  getFontScale,
  setFontScale as saveFontScale,
  applyFontScale,
} from "@/lib/typography";

/**
 * Hook to read and update the font scale preference.
 * Applies CSS custom properties on mount and on change.
 */
export function useFontScale() {
  const [scale, setScale] = useState<FontScale>("md");

  // Apply on mount
  useEffect(() => {
    const saved = getFontScale();
    setScale(saved);
    applyFontScale(saved);
  }, []);

  const updateScale = useCallback((newScale: FontScale) => {
    setScale(newScale);
    saveFontScale(newScale);
  }, []);

  return { scale, setScale: updateScale };
}
