/**
 * Status bar animation variants
 * Health bars, progress fills, and segment animations
 */

import type { Variants, Transition } from "framer-motion";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Status bar transition - slower for dramatic effect
 */
const barTransition: Transition = {
  duration: pixelDurations.slow,
  ease: pixelEasing.retro8,
};

/**
 * Fill animation variants - scaleX based
 */
export const fillVariants: Variants = {
  empty: {
    scaleX: 0,
    originX: 0,
  },
  fill: (percent: number) => ({
    scaleX: percent / 100,
    originX: 0,
    transition: barTransition,
  }),
};

/**
 * Segment-based bar variants - for discrete health pips
 */
export const segmentVariants: Variants = {
  empty: {
    opacity: 0.2,
    scale: 0.8,
  },
  filled: {
    opacity: 1,
    scale: 1,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  depleting: {
    opacity: [1, 0.5, 0.2],
    scale: [1, 1.1, 0.8],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Damage flash variants - when taking hits
 */
export const damageVariants: Variants = {
  normal: {
    filter: "brightness(1)",
  },
  damage: {
    filter: ["brightness(1)", "brightness(2)", "brightness(0.8)", "brightness(1)"],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  critical: {
    filter: [
      "brightness(1) hue-rotate(0deg)",
      "brightness(2) hue-rotate(180deg)",
      "brightness(1) hue-rotate(0deg)",
    ],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Pulse animation for low health warning
 */
export const lowHealthVariants: Variants = {
  normal: {
    opacity: 1,
  },
  warning: {
    opacity: [1, 0.5, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  critical: {
    opacity: [1, 0.3, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro2,
      repeat: Infinity,
    },
  },
};

/**
 * XP/progress bar with shine effect
 */
export const progressVariants: Variants = {
  empty: {
    scaleX: 0,
    originX: 0,
  },
  progress: (percent: number) => ({
    scaleX: percent / 100,
    originX: 0,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
    },
  }),
  complete: {
    scaleX: 1,
    filter: ["brightness(1)", "brightness(1.3)", "brightness(1)"],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Countdown bar - shrinking over time
 */
export const countdownVariants: Variants = {
  full: {
    scaleX: 1,
    originX: 0,
  },
  counting: (duration: number) => ({
    scaleX: 0,
    originX: 0,
    transition: {
      duration,
      ease: "linear",
    },
  }),
  expired: {
    opacity: [1, 0, 1, 0],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Mana/energy regeneration effect
 */
export const regenVariants: Variants = {
  normal: {
    boxShadow: "inset 0 0 0 rgba(100, 200, 255, 0)",
  },
  regenerating: {
    boxShadow: [
      "inset 0 0 0 rgba(100, 200, 255, 0)",
      "inset 0 0 8px rgba(100, 200, 255, 0.5)",
      "inset 0 0 0 rgba(100, 200, 255, 0)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Status bar variant presets map
 */
export const statusBarVariantPresets = {
  fill: fillVariants,
  segment: segmentVariants,
  damage: damageVariants,
  lowHealth: lowHealthVariants,
  progress: progressVariants,
  countdown: countdownVariants,
  regen: regenVariants,
} as const;

export type StatusBarVariantPreset = keyof typeof statusBarVariantPresets;
