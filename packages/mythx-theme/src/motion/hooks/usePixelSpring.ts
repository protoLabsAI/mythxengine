/**
 * Hook for spring-based pixel animations
 * Provides snappy, retro-feeling spring motion with pixel constraints
 */

import { useCallback } from "react";
import { useSpring, useTransform, type SpringOptions, type MotionValue } from "framer-motion";
import { z } from "zod";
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
 * Zod schema for SpringOptions-like objects
 */
const SpringOptionsSchema = z.object({
  stiffness: z.number().positive().optional(),
  damping: z.number().nonnegative().optional(),
  mass: z.number().positive().optional(),
  velocity: z.number().optional(),
  restSpeed: z.number().nonnegative().optional(),
  restDelta: z.number().nonnegative().optional(),
}).passthrough(); // Allow additional framer-motion SpringOptions

/**
 * Zod schema for validating UsePixelSpringOptions
 */
const PixelSpringOptionsSchema = z.object({
  /** Initial value */
  initial: z.number().optional(),
  /** Spring preset or custom options */
  spring: z.union([
    z.enum(["instant", "snappy", "normal", "slow", "bouncy"]),
    SpringOptionsSchema,
  ]).optional(),
  /** Whether to snap to integer values */
  pixelSnap: z.boolean().optional(),
}).strict();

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
  // Validate options at hook entry point
  const validatedOptions = PixelSpringOptionsSchema.parse(options);

  const {
    initial = 0,
    spring: springOption = "snappy",
    pixelSnap = true,
  } = validatedOptions;

  const shouldReduceMotion = useReducedMotion();

  // Get spring config
  const springConfig: SpringOptions = typeof springOption === "string"
    ? pixelSpringPresets[springOption]
    : springOption;

  // Create spring with reduced motion override
  const springValue = useSpring(initial, {
    ...springConfig,
    // If reduced motion, use very high stiffness for instant movement
    ...(shouldReduceMotion && { stiffness: 10000, damping: 1000 }),
  });

  // Apply pixel snapping to the continuous spring stream
  const snappedValue = useTransform(springValue, (v) =>
    pixelSnap ? snapToPixel(v) : v
  );

  // Choose the value to expose based on pixelSnap setting
  const motionValue = pixelSnap ? snappedValue : springValue;

  /**
   * Set spring target value
   */
  const set = useCallback(
    (target: number) => {
      const snappedTarget = pixelSnap ? snapToPixel(target) : target;
      springValue.set(snappedTarget);
    },
    [springValue, pixelSnap]
  );

  /**
   * Get current value (from the snapped stream if pixelSnap is enabled)
   */
  const get = useCallback((): number => {
    return motionValue.get();
  }, [motionValue]);

  return {
    value: motionValue,
    set,
    get,
    isReducedMotion: shouldReduceMotion,
  };
}
