/**
 * Paranoia/Alpha Complex animation variants
 * Friend Computer eye, violation alerts, surveillance effects
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../../core/pixel-easing.js";

/**
 * Friend Computer eye effect - watching pulse
 */
export const computerEyeVariants: Variants = {
  idle: {
    scale: 1,
    boxShadow: "0 0 8px rgba(255, 0, 0, 0.5)",
  },
  watching: {
    scale: [1, 1.05, 1],
    boxShadow: [
      "0 0 8px rgba(255, 0, 0, 0.5)",
      "0 0 16px rgba(255, 0, 0, 0.8)",
      "0 0 8px rgba(255, 0, 0, 0.5)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  alert: {
    scale: [1, 1.2, 1],
    boxShadow: [
      "0 0 8px rgba(255, 0, 0, 0.5)",
      "0 0 32px rgba(255, 0, 0, 1)",
      "0 0 8px rgba(255, 0, 0, 0.5)",
    ],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
      repeat: 3,
    },
  },
};

/**
 * Treason violation shake effect
 */
export const violationShakeVariants: Variants = {
  stable: {
    x: 0,
  },
  violation: {
    x: [-4, 4, -4, 4, -2, 2, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  severe: {
    x: [-8, 8, -8, 8, -4, 4, -2, 2, 0],
    filter: [
      "brightness(1)",
      "brightness(1.5) hue-rotate(180deg)",
      "brightness(1)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Clearance level glow - color based on clearance
 */
export const clearanceGlowVariants: Variants = {
  idle: {
    boxShadow: "0 0 0 currentColor",
  },
  infrared: {
    boxShadow: "0 0 8px #1a1a1a",
  },
  red: {
    boxShadow: "0 0 8px #ff0000",
  },
  orange: {
    boxShadow: "0 0 8px #ff8800",
  },
  yellow: {
    boxShadow: "0 0 8px #ffff00",
  },
  green: {
    boxShadow: "0 0 8px #00ff00",
  },
  blue: {
    boxShadow: "0 0 8px #0088ff",
  },
  indigo: {
    boxShadow: "0 0 8px #4400ff",
  },
  violet: {
    boxShadow: "0 0 8px #8800ff",
  },
  ultraviolet: {
    boxShadow: [
      "0 0 8px #ffffff",
      "0 0 16px #ffffff",
      "0 0 8px #ffffff",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Form submission effect
 */
export const formSubmitVariants: Variants = {
  filling: {
    y: 0,
    opacity: 1,
  },
  submitting: {
    y: -10,
    opacity: [1, 0.5, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  submitted: {
    y: -50,
    opacity: 0,
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  rejected: {
    x: [-4, 4, -4, 4, 0],
    filter: ["brightness(1)", "brightness(0.5) hue-rotate(180deg)", "brightness(1)"],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Surveillance camera pan
 */
export const surveillanceVariants: Variants = {
  idle: {
    rotate: 0,
  },
  scanning: {
    rotate: [-20, 20, -20],
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
  locked: {
    rotate: 0,
    scale: [1, 1.05, 1],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Clone termination effect
 */
export const terminationVariants: Variants = {
  alive: {
    opacity: 1,
    filter: "grayscale(0) brightness(1)",
    scale: 1,
  },
  terminating: {
    opacity: [1, 0.5, 0],
    filter: [
      "grayscale(0) brightness(1)",
      "grayscale(0.5) brightness(1.5)",
      "grayscale(1) brightness(0.5)",
    ],
    scale: [1, 1.1, 0.9],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Happiness indicator
 */
export const happinessVariants: Variants = {
  mandatory: {
    scale: 1,
    filter: "brightness(1)",
  },
  enforced: {
    scale: [1, 1.1, 1],
    filter: ["brightness(1)", "brightness(1.3)", "brightness(1)"],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
};

/**
 * Paranoia variant presets
 */
export const paranoiaVariantPresets = {
  computerEye: computerEyeVariants,
  violationShake: violationShakeVariants,
  clearanceGlow: clearanceGlowVariants,
  formSubmit: formSubmitVariants,
  surveillance: surveillanceVariants,
  termination: terminationVariants,
  happiness: happinessVariants,
} as const;

export type ParanoiaVariantPreset = keyof typeof paranoiaVariantPresets;
