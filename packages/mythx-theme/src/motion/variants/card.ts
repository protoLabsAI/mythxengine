/**
 * Card animation variants
 * Selection, hover, and fan spread effects
 */

import type { Variants, Transition } from "framer-motion";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Default card transition
 */
const cardTransition: Transition = {
  duration: pixelDurations.normal,
  ease: pixelEasing.retro4,
};

/**
 * Default card variants - subtle hover lift
 */
export const cardVariants: Variants = {
  initial: {
    y: 0,
    scale: 1,
  },
  hover: {
    y: -2,
    scale: 1.02,
    transition: cardTransition,
  },
  tap: {
    y: 0,
    scale: 0.98,
    transition: { duration: pixelDurations.fast, ease: pixelEasing.retro2 },
  },
};

/**
 * Selectable card variants - with selection glow
 */
export const selectableCardVariants: Variants = {
  initial: {
    y: 0,
    scale: 1,
    boxShadow: "none",
  },
  hover: {
    y: -2,
    scale: 1.02,
    transition: cardTransition,
  },
  selected: {
    y: -4,
    scale: 1.02,
    boxShadow: "0 0 0 2px var(--color-accent, currentColor)",
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  tap: {
    scale: 0.98,
    transition: { duration: 0 },
  },
};

/**
 * Fan spread card variants - for card hand display
 * Use with staggerChildren on parent
 */
export const fanCardVariants: Variants = {
  initial: {
    y: 100,
    rotate: 0,
    opacity: 0,
  },
  enter: (index: number) => ({
    y: 0,
    rotate: (index - 2) * 5, // Spread from -10 to +10 degrees
    opacity: 1,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
      delay: index * 0.05,
    },
  }),
  hover: {
    y: -20,
    scale: 1.05,
    zIndex: 10,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro4,
    },
  },
  exit: {
    y: 100,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Flip card variants - for reveal effects
 */
export const flipCardVariants: Variants = {
  faceDown: {
    rotateY: 180,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  faceUp: {
    rotateY: 0,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Stack card variants - for deck pile
 */
export const stackCardVariants: Variants = {
  inStack: (index: number) => ({
    y: index * -2,
    x: index * -1,
    rotate: index * 0.5,
    transition: cardTransition,
  }),
  drawn: {
    y: -50,
    x: 100,
    rotate: 15,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Grid card variants - for inventory/collection
 */
export const gridCardVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.8,
  },
  visible: (index: number) => ({
    opacity: 1,
    scale: 1,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
      delay: index * 0.02,
    },
  }),
  hover: {
    scale: 1.05,
    zIndex: 10,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Card variant presets map
 */
export const cardVariantPresets = {
  default: cardVariants,
  selectable: selectableCardVariants,
  fan: fanCardVariants,
  flip: flipCardVariants,
  stack: stackCardVariants,
  grid: gridCardVariants,
} as const;

export type CardVariantPreset = keyof typeof cardVariantPresets;
