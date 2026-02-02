/**
 * Cursor and icon animation variants
 * Blink, bob, pulse, and spin effects for UI indicators
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Classic cursor blink - opacity toggle
 */
export const blinkVariants: Variants = {
  visible: {
    opacity: 1,
  },
  blink: {
    opacity: [1, 0, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro2,
      repeat: Infinity,
    },
  },
  fastBlink: {
    opacity: [1, 0, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro2,
      repeat: Infinity,
    },
  },
};

/**
 * Bobbing motion - up and down float
 */
export const bobVariants: Variants = {
  still: {
    y: 0,
  },
  bob: {
    y: [0, -4, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  bounce: {
    y: [0, -8, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Pulse scale effect
 */
export const pulseVariants: Variants = {
  still: {
    scale: 1,
  },
  pulse: {
    scale: [1, 1.1, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  strongPulse: {
    scale: [1, 1.2, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Spin rotation
 */
export const spinVariants: Variants = {
  still: {
    rotate: 0,
  },
  spin: {
    rotate: 360,
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
  fastSpin: {
    rotate: 360,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
};

/**
 * Arrow pointer bounce - for menu selection
 */
export const arrowVariants: Variants = {
  idle: {
    x: 0,
  },
  point: {
    x: [0, 4, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  selected: {
    x: 8,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Loading dots animation
 */
export const loadingDotVariants: Variants = {
  idle: {
    opacity: 0.3,
  },
  loading: (index: number) => ({
    opacity: [0.3, 1, 0.3],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
      delay: index * 0.15,
    },
  }),
};

/**
 * Attention indicator - combines pulse and glow
 */
export const attentionVariants: Variants = {
  idle: {
    scale: 1,
    boxShadow: "0 0 0 rgba(255, 200, 0, 0)",
  },
  attention: {
    scale: [1, 1.15, 1],
    boxShadow: [
      "0 0 0 rgba(255, 200, 0, 0)",
      "0 0 12px rgba(255, 200, 0, 0.8)",
      "0 0 0 rgba(255, 200, 0, 0)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Wiggle shake - for errors or warnings
 */
export const wiggleVariants: Variants = {
  still: {
    x: 0,
    rotate: 0,
  },
  wiggle: {
    x: [-2, 2, -2, 2, 0],
    rotate: [-5, 5, -5, 5, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Cursor variant presets map
 */
export const cursorVariantPresets = {
  blink: blinkVariants,
  bob: bobVariants,
  pulse: pulseVariants,
  spin: spinVariants,
  arrow: arrowVariants,
  loadingDot: loadingDotVariants,
  attention: attentionVariants,
  wiggle: wiggleVariants,
} as const;

export type CursorVariantPreset = keyof typeof cursorVariantPresets;
