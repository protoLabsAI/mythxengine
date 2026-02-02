/**
 * Hook for imperative pixel-perfect animations
 * Provides control over animations with automatic pixel snapping
 */

import { useCallback, useRef } from "react";
import { useAnimation, type AnimationControls, type TargetAndTransition } from "framer-motion";
import { snapAnimationTarget, createPixelTransition, type PixelAnimationState } from "../core/pixel-utils.js";
import { type PixelDuration, type PixelSteps, getStepCount, pixelDurations } from "../core/pixel-easing.js";
import { useReducedMotion } from "./useReducedMotion.js";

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
  const {
    steps: defaultSteps = 4,
    duration: defaultDuration = "normal",
    pixelSnap = true,
  } = options;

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

  // Extend controls with pixel methods
  const pixelControls = controls as PixelAnimationControls;
  pixelControls.animatePixel = animatePixel;
  pixelControls.setPixel = setPixel;
  pixelControls.isReducedMotion = shouldReduceMotion;

  return pixelControls;
}
