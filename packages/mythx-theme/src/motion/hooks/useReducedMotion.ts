/**
 * Hook to detect user's reduced motion preference
 * Respects prefers-reduced-motion media query for accessibility
 */

import { useState, useEffect } from "react";

/**
 * Check if `window.matchMedia` is callable in the current environment.
 *
 * `typeof window !== "undefined"` alone is not enough — jsdom-based test
 * environments expose `window` but often omit `matchMedia` unless the
 * test setup explicitly polyfills it. Guarding on the method itself
 * keeps the hook safe in SSR, Node script contexts, and bare jsdom.
 */
function getReducedMotionQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)");
}

/**
 * Hook that returns true if the user prefers reduced motion
 *
 * @example
 * ```tsx
 * function AnimatedComponent() {
 *   const shouldReduceMotion = useReducedMotion();
 *
 *   return (
 *     <motion.div
 *       animate={shouldReduceMotion ? {} : { y: -10 }}
 *     >
 *       Content
 *     </motion.div>
 *   );
 * }
 * ```
 */
export function useReducedMotion(): boolean {
  const [shouldReduceMotion, setShouldReduceMotion] = useState(() => {
    const query = getReducedMotionQuery();
    return query?.matches ?? false;
  });

  useEffect(() => {
    const query = getReducedMotionQuery();
    if (!query) return;

    // Set initial value
    setShouldReduceMotion(query.matches);

    // Listen for changes
    const handleChange = (event: MediaQueryListEvent) => {
      setShouldReduceMotion(event.matches);
    };

    // Modern browsers
    if (query.addEventListener) {
      query.addEventListener("change", handleChange);
      return () => query.removeEventListener("change", handleChange);
    }

    // Fallback for older browsers
    query.addListener(handleChange);
    return () => query.removeListener(handleChange);
  }, []);

  return shouldReduceMotion;
}

/**
 * Get reduced motion preference synchronously (for non-React contexts)
 * Use with caution - won't update if preference changes
 */
export function getReducedMotionPreference(): boolean {
  const query = getReducedMotionQuery();
  return query?.matches ?? false;
}
