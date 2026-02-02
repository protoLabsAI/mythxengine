/**
 * Hook for spring-based pixel animations
 * Provides snappy, retro-feeling spring motion with pixel constraints
 */

import { useCallback } from "react";
import { useSpring, type SpringOptions, type MotionValue } from "framer-motion";
import { snapToPixel } from "../core/pixel-utils.js";
import { useReducedMotion } from "./useReducedMotion.js";

/**
 * Pixel spring presets - high stiffness for snappy motion
 */
export const pixelSpringPresets = {
  /** Very snappy, almost instant */
  instant: { stiffness: 1000, damping: 50 },
  /** Quick, responsive feel */
  snappy: { stiffness: 500, damping: 30 },
  /** Standard spring */
  normal: { stiffness: 300, damping: 25 },
  /** Slower, more deliberate */
  slow: { stiffness: 150, damping: 20 },
  /** Bouncy finish */
  bouncy: { stiffness: 400, damping: 15 },
} as const;

export type PixelSpringPreset = keyof typeof pixelSpringPresets;

/**
 * Options for usePixelSpring hook
 */
export interface UsePixelSpringOptions {
  /** Initial value */
  initial?: number;
  /** Spring preset or custom options */
  spring?: PixelSpringPreset | SpringOptions;
  /** Whether to snap to integer values */
  pixelSnap?: boolean;
}

/**
 * Return type for usePixelSpring
 */
export interface UsePixelSpringReturn {
  /** The motion value */
  value: MotionValue<number>;
  /** Set the spring target */
  set: (target: number) => void;
  /** Get current value (snapped if enabled) */
  get: () => number;
  /** Whether reduced motion is active */
  isReducedMotion: boolean;
}

/**
 * Hook for spring-based pixel animations
 *
 * @example
 * ```tsx
 * function BouncyElement() {
 *   const { value, set } = usePixelSpring({
 *     initial: 0,
 *     spring: "bouncy",
 *   });
 *
 *   return (
 *     <motion.div
 *       style={{ y: value }}
 *       onHoverStart={() => set(-8)}
 *       onHoverEnd={() => set(0)}
 *     >
 *       Hover me
 *     </motion.div>
 *   );
 * }
 * ```
 */
export function usePixelSpring(
  options: UsePixelSpringOptions = {}
): UsePixelSpringReturn {
  const {
    initial = 0,
    spring: springOption = "snappy",
    pixelSnap = true,
  } = options;

  const shouldReduceMotion = useReducedMotion();

  // Get spring config
  const springConfig: SpringOptions = typeof springOption === "string"
    ? pixelSpringPresets[springOption]
    : springOption;

  // Create spring with reduced motion override
  const motionValue = useSpring(initial, {
    ...springConfig,
    // If reduced motion, use very high stiffness for instant movement
    ...(shouldReduceMotion && { stiffness: 10000, damping: 1000 }),
  });

  /**
   * Set spring target value
   */
  const set = useCallback(
    (target: number) => {
      const snappedTarget = pixelSnap ? snapToPixel(target) : target;
      motionValue.set(snappedTarget);
    },
    [motionValue, pixelSnap]
  );

  /**
   * Get current value
   */
  const get = useCallback((): number => {
    const current = motionValue.get();
    return pixelSnap ? snapToPixel(current) : current;
  }, [motionValue, pixelSnap]);

  return {
    value: motionValue,
    set,
    get,
    isReducedMotion: shouldReduceMotion,
  };
}
