"use client";

/**
 * Typewriter reveal for frame narration/dialogue. Click-to-skip via the
 * returned `skip`; honors prefers-reduced-motion by revealing instantly.
 */

import React from "react";
import { useReducedMotion } from "@mythxengine/glyphkit/motion";

export function useTypewriter(text: string, charsPerTick = 3, enabled = true) {
  const reduced = useReducedMotion();
  const [count, setCount] = React.useState(enabled && !reduced ? 0 : text.length);

  React.useEffect(() => {
    if (!enabled || reduced) {
      setCount(text.length);
      return;
    }
    setCount(0);
    const id = setInterval(() => {
      setCount((c) => {
        if (c >= text.length) {
          clearInterval(id);
          return c;
        }
        return c + charsPerTick;
      });
    }, 24);
    return () => clearInterval(id);
  }, [text, charsPerTick, enabled, reduced]);

  const done = count >= text.length;
  return {
    visible: text.slice(0, count),
    done,
    skip: React.useCallback(() => setCount(text.length), [text.length]),
  };
}
