/**
 * Hook to detect user's reduced motion preference
 * Respects prefers-reduced-motion media query for accessibility
 */

import { useState, useEffect } from "react";

/**
 * Check if we're in a browser environment
 */
const isBrowser = typeof window !== "undefined";

/**
 * Get the reduced motion media query
 */
function getReducedMotionQuery(): MediaQueryList | null {
  if (!isBrowser) return null;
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
