/**
 * Horror/Shadow Realm animation variants
 * Blood drips, shadow creep, heartbeat effects
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../../core/pixel-easing.js";

/**
 * Blood drip effect
 */
export const bloodDripVariants: Variants = {
  idle: {
    y: 0,
    scaleY: 0,
    opacity: 0,
  },
  drip: (delay: number) => ({
    y: [0, 30, 50],
    scaleY: [0, 1, 1.5, 0.5],
    opacity: [0, 1, 1, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
      repeatDelay: 2,
      delay,
    },
  }),
};

/**
 * Shadow creep animation
 */
export const shadowCreepVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.8,
    filter: "blur(4px)",
  },
  creeping: {
    opacity: [0, 0.3, 0.5, 0.3],
    scale: [0.8, 1, 1.1, 1],
    filter: ["blur(4px)", "blur(2px)", "blur(0px)", "blur(2px)"],
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  revealed: {
    opacity: 0.8,
    scale: 1,
    filter: "blur(0px)",
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Heartbeat pulse
 */
export const heartbeatVariants: Variants = {
  calm: {
    scale: 1,
  },
  beating: {
    scale: [1, 1.1, 1, 1.05, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  racing: {
    scale: [1, 1.15, 1, 1.1, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro2,
      repeat: Infinity,
    },
  },
  stopped: {
    scale: 1,
    opacity: 0.5,
  },
};

/**
 * Flicker/strobe effect for lights
 */
export const flickerVariants: Variants = {
  steady: {
    opacity: 1,
  },
  flicker: {
    opacity: [1, 0.2, 1, 0.4, 1, 0.1, 1],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro2,
      repeat: Infinity,
      repeatDelay: 3,
    },
  },
  dying: {
    opacity: [0.5, 0.1, 0.3, 0, 0.2, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Creepy eye movement
 */
export const creepyEyeVariants: Variants = {
  closed: {
    scaleY: 0,
  },
  opening: {
    scaleY: [0, 0.5, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
  watching: {
    x: [-2, 2, -2],
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
  blink: {
    scaleY: [1, 0, 1],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Fog/mist drift
 */
export const mistVariants: Variants = {
  idle: {
    x: 0,
    opacity: 0.3,
  },
  drift: {
    x: [-20, 20, -20],
    opacity: [0.3, 0.5, 0.3],
    transition: {
      duration: pixelDurations.verySlow * 2,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
};

/**
 * Decay/corruption spread
 */
export const decayVariants: Variants = {
  clean: {
    filter: "grayscale(0) sepia(0)",
    opacity: 1,
  },
  corrupting: {
    filter: [
      "grayscale(0) sepia(0)",
      "grayscale(0.3) sepia(0.2)",
      "grayscale(0.6) sepia(0.4)",
    ],
    opacity: [1, 0.9, 0.8],
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro8,
    },
  },
  decayed: {
    filter: "grayscale(0.8) sepia(0.5)",
    opacity: 0.7,
  },
};

/**
 * Jump scare effect
 */
export const jumpScareVariants: Variants = {
  hidden: {
    scale: 0,
    opacity: 0,
    rotate: 0,
  },
  scare: {
    scale: [0, 1.5, 1],
    opacity: [0, 1, 1],
    rotate: [0, -10, 5, 0],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Horror variant presets
 */
export const horrorVariantPresets = {
  bloodDrip: bloodDripVariants,
  shadowCreep: shadowCreepVariants,
  heartbeat: heartbeatVariants,
  flicker: flickerVariants,
  creepyEye: creepyEyeVariants,
  mist: mistVariants,
  decay: decayVariants,
  jumpScare: jumpScareVariants,
} as const;

export type HorrorVariantPreset = keyof typeof horrorVariantPresets;
