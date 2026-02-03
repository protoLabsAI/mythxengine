/**
 * Hook for imperative pixel-perfect animations
 * Provides control over animations with automatic pixel snapping
 */

import { useCallback, useRef } from "react";
import { useAnimation } from "framer-motion";
import type { TargetAndTransition } from "framer-motion";

type AnimationControls = ReturnType<typeof useAnimation>;
import { z } from "zod";
import { snapAnimationTarget, createPixelTransition, type PixelAnimationState } from "../core/pixel-utils.js";
import { type PixelDuration, type PixelSteps, getStepCount, pixelDurations } from "../core/pixel-easing.js";
import { useReducedMotion } from "./useReducedMotion.js";

/**
 * Zod schema for validating UsePixelAnimationOptions
 */
const PixelAnimationOptionsSchema = z.object({
  /** Number of animation steps or preset name */
  steps: z.union([
    z.number().int().positive(),
    z.enum(["instant", "retro2", "retro4", "retro8"]),
  ]).optional(),
  /** Default duration for animations */
  duration: z.union([
    z.number().nonnegative(),
    z.enum(["instant", "fast", "normal", "slow", "verySlow"]),
  ]).optional(),
  /** Whether to snap position values to integers */
  pixelSnap: z.boolean().optional(),
}).strict();

/**
 * Options for usePixelAnimation hook
 */
export interface UsePixelAnimationOptions {
  /** Number of animation steps or preset name */
  steps?: number | PixelSteps;
  /** Default duration for animations */
  duration?: PixelDuration | number;
  /** Whether to snap position values to integers */
  pixelSnap?: boolean;
}

/**
 * Extended animation controls with pixel-specific methods
 */
export interface PixelAnimationControls extends AnimationControls {
  /** Animate with pixel snapping and step timing */
  animatePixel: (
    target: PixelAnimationState,
    options?: {
      duration?: PixelDuration | number;
      steps?: number | PixelSteps;
    }
  ) => Promise<void>;
  /** Set values immediately without animation */
  setPixel: (target: PixelAnimationState) => void;
  /** Check if animations are reduced */
  isReducedMotion: boolean;
}

/**
 * Hook for imperative pixel-perfect animation control
 *
 * @example
 * ```tsx
 * function AnimatedItem() {
 *   const controls = usePixelAnimation({ steps: 4 });
 *
 *   const handleClick = async () => {
 *     await controls.animatePixel({ y: -16, opacity: 1 });
 *     await controls.animatePixel({ y: -32, opacity: 0 });
 *   };
 *
 *   return (
 *     <motion.div animate={controls} onClick={handleClick}>
 *       Click to animate
 *     </motion.div>
 *   );
 * }
 * ```
 */
export function usePixelAnimation(
  options: UsePixelAnimationOptions = {}
): PixelAnimationControls {
  // Validate options at hook entry point
  const validatedOptions = PixelAnimationOptionsSchema.parse(options);

  const {
    steps: defaultSteps = 4,
    duration: defaultDuration = "normal",
    pixelSnap = true,
  } = validatedOptions;

  const controls = useAnimation();
  const shouldReduceMotion = useReducedMotion();
  const controlsRef = useRef(controls);
  controlsRef.current = controls;

  // Calculate default step count
  const defaultStepCount = typeof defaultSteps === "number"
    ? defaultSteps
    : getStepCount(defaultSteps);

  // Calculate default duration
  const defaultDurationValue = typeof defaultDuration === "number"
    ? defaultDuration
    : pixelDurations[defaultDuration];

  /**
   * Animate with pixel constraints
   */
  const animatePixel = useCallback(
    async (
      target: PixelAnimationState,
      animOptions?: {
        duration?: PixelDuration | number;
        steps?: number | PixelSteps;
      }
    ): Promise<void> => {
      // Skip animation if reduced motion is preferred
      if (shouldReduceMotion) {
        const snappedTarget = pixelSnap ? snapAnimationTarget(target) : target;
        controlsRef.current.set(snappedTarget as TargetAndTransition);
        return;
      }

      // Calculate steps and duration
      const steps = animOptions?.steps
        ? (typeof animOptions.steps === "number" ? animOptions.steps : getStepCount(animOptions.steps))
        : defaultStepCount;

      const duration = animOptions?.duration
        ? (typeof animOptions.duration === "number" ? animOptions.duration : pixelDurations[animOptions.duration])
        : defaultDurationValue;

      // Snap target values if enabled
      const snappedTarget = pixelSnap ? snapAnimationTarget(target) : target;

      // Create transition
      const transition = createPixelTransition(steps, duration);

      // Run animation
      await controlsRef.current.start({
        ...snappedTarget,
        transition,
      } as TargetAndTransition);
    },
    [shouldReduceMotion, pixelSnap, defaultStepCount, defaultDurationValue]
  );

  /**
   * Set values immediately without animation
   */
  const setPixel = useCallback(
    (target: PixelAnimationState): void => {
      const snappedTarget = pixelSnap ? snapAnimationTarget(target) : target;
      controlsRef.current.set(snappedTarget as TargetAndTransition);
    },
    [pixelSnap]
  );

  // Create new object with pixel methods instead of mutating controls
  const pixelControls: PixelAnimationControls = {
    ...controls,
    animatePixel,
    setPixel,
    isReducedMotion: shouldReduceMotion,
  };

  return pixelControls;
}
