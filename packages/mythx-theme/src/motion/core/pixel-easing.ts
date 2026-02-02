/**
 * Pixel-perfect easing functions for Framer Motion
 * Matches CSS steps(N, end) timing for authentic retro feel
 */

import type { Easing } from "framer-motion";

/**
 * Creates a step-based easing function that mimics CSS steps(N, end)
 * Returns an array of [time, value] pairs that Framer Motion can use
 */
export function pixelSteps(steps: number): Easing {
  // Framer Motion accepts easing as a cubic-bezier array or named string
  // For true stepping, we use the "anticipate" workaround with custom keyframes
  // However, for better control, we return a function that snaps values
  return (progress: number): number => {
    // Snap progress to discrete steps
    return Math.floor(progress * steps) / steps;
  };
}

/**
 * Pre-built step easing functions
 */
export const pixelEasing = {
  /** NES-style, very choppy (2 frames) */
  retro2: pixelSteps(2),
  /** SNES-style, classic (4 frames) */
  retro4: pixelSteps(4),
  /** Smoother but still pixelated (8 frames) */
  retro8: pixelSteps(8),
  /** Single frame snap */
  instant: pixelSteps(1),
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
  const counts: Record<PixelSteps, number> = {
    retro2: 2,
    retro4: 4,
    retro8: 8,
    instant: 1,
  };
  return counts[preset];
}

/**
 * CSS timing function string for use in inline styles
 */
export function getCSSSteps(steps: number): string {
  return `steps(${steps}, end)`;
}
