/**
 * Utility functions for pixel-perfect animations
 * Ensures all values snap to integers for crisp rendering
 */

import type { Transition } from "framer-motion";
import { z } from "zod";
import { pixelEasing, pixelDurations, type PixelDuration, type PixelSteps } from "./pixel-easing.js";

/**
 * Schema for validating PixelSteps parameter (preset name or number)
 */
const PixelStepsParamSchema = z.union([
  z.enum(["instant", "retro2", "retro4", "retro8"]),
  z.number().int().positive(),
]);

/**
 * Schema for validating PixelDuration parameter (preset name or number)
 */
const PixelDurationParamSchema = z.union([
  z.enum(["instant", "fast", "normal", "slow", "verySlow"]),
  z.number().nonnegative(),
]);

/**
 * Snap a numeric value to the nearest integer
 */
export function snapToPixel(value: number): number {
  return Math.round(value);
}

/**
 * Snap an object's numeric properties to integers
 */
export function snapObjectToPixels<T extends Record<string, unknown>>(obj: T): T {
  const result = { ...obj };
  for (const key in result) {
    const value = result[key];
    if (typeof value === "number") {
      (result as Record<string, unknown>)[key] = snapToPixel(value);
    }
  }
  return result;
}

/**
 * Properties that should be snapped to pixel values
 */
const PIXEL_PROPERTIES = new Set([
  "x",
  "y",
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "height",
  "translateX",
  "translateY",
]);

/**
 * Properties that should NOT be snapped (stay as floats)
 * Used internally to determine which animation properties to preserve as decimals.
 */
const FLOAT_PROPERTIES = new Set([
  "opacity",
  "scale",
  "scaleX",
  "scaleY",
  "rotate",
  "rotateX",
  "rotateY",
  "rotateZ",
]);

/**
 * Snap animation target values to pixels where appropriate.
 * Float properties (opacity, scale, rotate) are preserved as decimals.
 */
export function snapAnimationTarget<T extends Record<string, unknown>>(target: T): T {
  const result = { ...target };
  for (const key in result) {
    const value = result[key];
    // Snap if numeric, is a pixel property, and NOT a float property
    if (typeof value === "number" && PIXEL_PROPERTIES.has(key) && !FLOAT_PROPERTIES.has(key)) {
      (result as Record<string, unknown>)[key] = snapToPixel(value);
    }
  }
  return result;
}

/**
 * Map a numeric step count to the nearest supported preset key.
 * Supported presets: instant (1), retro2 (2), retro4 (4), retro8 (8)
 */
function mapStepsToPreset(steps: number): PixelSteps {
  if (steps <= 1) return "instant";
  if (steps <= 2) return "retro2";
  if (steps <= 4) return "retro4";
  return "retro8";
}

/**
 * Create a pixel-perfect transition configuration.
 *
 * Supported step presets: `instant` (1 step), `retro2` (2 steps),
 * `retro4` (4 steps), `retro8` (8 steps). Numeric values are mapped
 * to the nearest supported preset.
 *
 * @throws {ZodError} if parameters are invalid
 */
export function createPixelTransition(
  stepsOrPreset: number | PixelSteps = 4,
  durationOrPreset: number | PixelDuration = "normal"
): Transition {
  // Validate inputs at package boundary
  const validatedSteps = PixelStepsParamSchema.parse(stepsOrPreset);
  const validatedDuration = PixelDurationParamSchema.parse(durationOrPreset);

  // Map numeric steps to nearest preset, or use preset name directly
  const presetKey: PixelSteps = typeof validatedSteps === "number"
    ? mapStepsToPreset(validatedSteps)
    : validatedSteps;

  const duration = typeof validatedDuration === "number"
    ? validatedDuration
    : pixelDurations[validatedDuration];

  return {
    duration,
    ease: pixelEasing[presetKey],
  };
}

/**
 * Create a spring transition with pixel constraints
 * Note: Springs don't support step easing, so we use tight parameters
 * for snappy, retro-feeling motion
 */
export function createPixelSpring(options?: {
  stiffness?: number;
  damping?: number;
  mass?: number;
}): Transition {
  return {
    type: "spring",
    stiffness: options?.stiffness ?? 500,
    damping: options?.damping ?? 30,
    mass: options?.mass ?? 1,
    // High stiffness + damping creates snappy motion
  };
}

/**
 * Default pixel transition preset
 */
export const defaultPixelTransition = createPixelTransition(4, "normal");

/**
 * Animation state type for pixel animations
 */
export interface PixelAnimationState {
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotate?: number;
  opacity?: number;
  filter?: string;
  boxShadow?: string;
  [key: string]: number | string | undefined;
}

/**
 * Merge pixel transitions, preferring the second argument's values
 */
export function mergeTransitions(
  base: Transition,
  override?: Partial<Transition>
): Transition {
  if (!override) return base;
  return { ...base, ...override };
}
