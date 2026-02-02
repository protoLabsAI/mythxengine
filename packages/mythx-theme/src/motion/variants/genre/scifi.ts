/**
 * Sci-Fi/Neon Terminal animation variants
 * Hologram flickers, terminal scans, power effects
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../../core/pixel-easing.js";

/**
 * Hologram flicker effect
 */
export const hologramVariants: Variants = {
  stable: {
    opacity: 0.9,
    filter: "hue-rotate(0deg)",
  },
  flicker: {
    opacity: [0.9, 0.6, 0.9, 0.3, 0.9],
    filter: [
      "hue-rotate(0deg)",
      "hue-rotate(10deg)",
      "hue-rotate(-5deg)",
      "hue-rotate(15deg)",
      "hue-rotate(0deg)",
    ],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
      repeat: Infinity,
      repeatDelay: 2,
    },
  },
  glitch: {
    opacity: [1, 0, 1, 0.5, 1],
    x: [0, -5, 5, -3, 0],
    filter: [
      "hue-rotate(0deg)",
      "hue-rotate(90deg)",
      "hue-rotate(-90deg)",
      "hue-rotate(45deg)",
      "hue-rotate(0deg)",
    ],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Terminal scan line effect
 */
export const terminalScanVariants: Variants = {
  idle: {
    y: "-100%",
    opacity: 0,
  },
  scan: {
    y: ["0%", "100%"],
    opacity: [0, 0.8, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
    },
  },
};

/**
 * Power up boot sequence
 */
export const powerUpVariants: Variants = {
  off: {
    opacity: 0,
    filter: "brightness(0)",
    scale: 0.95,
  },
  booting: {
    opacity: [0, 0.3, 0, 0.6, 0.3, 1],
    filter: [
      "brightness(0)",
      "brightness(0.5)",
      "brightness(0.2)",
      "brightness(0.8)",
      "brightness(0.5)",
      "brightness(1)",
    ],
    scale: 1,
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro4,
    },
  },
  on: {
    opacity: 1,
    filter: "brightness(1)",
    scale: 1,
  },
};

/**
 * Data stream animation - scrolling text effect
 */
export const dataStreamVariants: Variants = {
  idle: {
    y: 0,
    opacity: 1,
  },
  stream: (index: number) => ({
    y: [0, -20, -40],
    opacity: [0, 1, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
      repeat: Infinity,
      delay: index * 0.1,
    },
  }),
};

/**
 * Neon glow pulse
 */
export const neonPulseVariants: Variants = {
  dim: {
    boxShadow: "0 0 4px currentColor",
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
 * Circuit trace animation
 */
export const circuitTraceVariants: Variants = {
  idle: {
    pathLength: 0,
    opacity: 0.3,
  },
  trace: {
    pathLength: 1,
    opacity: 1,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
    },
  },
};

/**
 * Radar sweep effect
 */
export const radarSweepVariants: Variants = {
  idle: {
    rotate: 0,
    opacity: 0.5,
  },
  sweep: {
    rotate: 360,
    opacity: [0.5, 1, 0.5],
    transition: {
      duration: pixelDurations.verySlow,
      ease: "linear",
      repeat: Infinity,
    },
  },
};

/**
 * Shield/barrier effect
 */
export const energyShieldVariants: Variants = {
  idle: {
    opacity: 0.3,
    scale: 1,
  },
  active: {
    opacity: [0.3, 0.8, 0.3],
    scale: [1, 1.02, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  hit: {
    opacity: [0.3, 1, 0.3],
    scale: [1, 1.1, 1],
    filter: ["brightness(1)", "brightness(2)", "brightness(1)"],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Sci-Fi variant presets
 */
export const scifiVariantPresets = {
  hologram: hologramVariants,
  terminalScan: terminalScanVariants,
  powerUp: powerUpVariants,
  dataStream: dataStreamVariants,
  neonPulse: neonPulseVariants,
  circuitTrace: circuitTraceVariants,
  radarSweep: radarSweepVariants,
  energyShield: energyShieldVariants,
} as const;

export type SciFiVariantPreset = keyof typeof scifiVariantPresets;
