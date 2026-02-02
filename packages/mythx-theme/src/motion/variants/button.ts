/**
 * Button animation variants
 * Retro-style press and hover effects
 */

import type { Variants, Transition } from "framer-motion";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Default button transition
 */
const buttonTransition: Transition = {
  duration: pixelDurations.fast,
  ease: pixelEasing.retro2,
};

/**
 * Default button variants - classic press effect
 */
export const buttonVariants: Variants = {
  initial: {
    y: 0,
    scale: 1,
  },
  hover: {
    y: -1,
    transition: buttonTransition,
  },
  tap: {
    y: 2,
    transition: { duration: 0 }, // Instant press
  },
  disabled: {
    opacity: 0.5,
    y: 0,
  },
};

/**
 * Pixel button variants - exaggerated retro effect
 */
export const pixelButtonVariants: Variants = {
  initial: {
    y: 0,
    filter: "brightness(1)",
  },
  hover: {
    y: -2,
    filter: "brightness(1.1)",
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro4,
    },
  },
  tap: {
    y: 4,
    filter: "brightness(0.9)",
    transition: { duration: 0 },
  },
  disabled: {
    opacity: 0.5,
    filter: "grayscale(1)",
  },
};

/**
 * Neon button variants - glow pulse effect
 */
export const neonButtonVariants: Variants = {
  initial: {
    y: 0,
    boxShadow: "0 0 4px currentColor",
  },
  hover: {
    y: -1,
    boxShadow: "0 0 8px currentColor, 0 0 16px currentColor",
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  tap: {
    y: 2,
    boxShadow: "0 0 2px currentColor",
    transition: { duration: 0 },
  },
  pulse: {
    boxShadow: [
      "0 0 4px currentColor",
      "0 0 12px currentColor, 0 0 24px currentColor",
      "0 0 4px currentColor",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Ghost button variants - subtle fade effect
 */
export const ghostButtonVariants: Variants = {
  initial: {
    opacity: 0.8,
    y: 0,
  },
  hover: {
    opacity: 1,
    y: -1,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  tap: {
    opacity: 0.9,
    y: 1,
    transition: { duration: 0 },
  },
};

/**
 * Icon button variants - scale effect
 */
export const iconButtonVariants: Variants = {
  initial: {
    scale: 1,
    rotate: 0,
  },
  hover: {
    scale: 1.1,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  tap: {
    scale: 0.95,
    transition: { duration: 0 },
  },
};

/**
 * Button variant presets map
 */
export const buttonVariantPresets = {
  default: buttonVariants,
  pixel: pixelButtonVariants,
  neon: neonButtonVariants,
  ghost: ghostButtonVariants,
  icon: iconButtonVariants,
} as const;

export type ButtonVariantPreset = keyof typeof buttonVariantPresets;
