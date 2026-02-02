/**
 * Pixel-perfect easing functions for Framer Motion
 * Matches CSS steps(N, end) timing for authentic retro feel
 */

import type { Easing } from "framer-motion";
import { z } from "zod";

/**
 * Schema for validating pixel steps parameter
 */
const PixelStepsSchema = z.number().int().positive({
  message: "pixelSteps requires a positive integer, received invalid value",
});

/**
 * Creates a step-based easing function that mimics CSS steps(N, end)
 * Returns an array of [time, value] pairs that Framer Motion can use
 * @throws {ZodError} if steps is not a positive integer
 */
export function pixelSteps(steps: number): Easing {
  // Validate input at package boundary
  PixelStepsSchema.parse(steps);

  // Framer Motion accepts easing as a cubic-bezier array or named string
  // For true stepping, we use the "anticipate" workaround with custom keyframes
  // However, for better control, we return a function that snaps values
  return (progress: number): number => {
    // Snap progress to discrete steps
    return Math.floor(progress * steps) / steps;
  };
}

/**
 * Configuration for pixel easing presets
 * Single source of truth for step counts and easing functions
 */
export const pixelEasingConfig = {
  /** NES-style, very choppy (2 frames) */
  retro2: { steps: 2, easing: pixelSteps(2) },
  /** SNES-style, classic (4 frames) */
  retro4: { steps: 4, easing: pixelSteps(4) },
  /** Smoother but still pixelated (8 frames) */
  retro8: { steps: 8, easing: pixelSteps(8) },
  /** Single frame snap */
  instant: { steps: 1, easing: pixelSteps(1) },
} as const;

/**
 * Pre-built step easing functions
 * Derived from pixelEasingConfig for backwards compatibility
 */
export const pixelEasing = {
  retro2: pixelEasingConfig.retro2.easing,
  retro4: pixelEasingConfig.retro4.easing,
  retro8: pixelEasingConfig.retro8.easing,
  instant: pixelEasingConfig.instant.easing,
} as const;

/**
 * Duration presets in seconds (Framer Motion uses seconds)
 */
export const pixelDurations = {
  /** No animation */
  instant: 0,
  /** 100ms - button press, quick feedback */
  fast: 0.1,
  /** 200ms - standard transition */
  normal: 0.2,
  /** 400ms - bar fill, deliberate motion */
  slow: 0.4,
  /** 800ms - dramatic effect */
  verySlow: 0.8,
} as const;

/**
 * Duration preset names
 */
export type PixelDuration = keyof typeof pixelDurations;

/**
 * Step preset names
 */
export type PixelSteps = keyof typeof pixelEasing;

/**
 * Get numeric step count from preset name
 */
export function getStepCount(preset: PixelSteps): number {
  return pixelEasingConfig[preset].steps;
}

/**
 * CSS timing function string for use in inline styles
 */
export function getCSSSteps(steps: number): string {
  return `steps(${steps}, end)`;
}
