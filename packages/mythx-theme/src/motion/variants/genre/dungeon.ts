/**
 * Dungeon/Deep Dungeon animation variants
 * Torch flicker, stone rumble, loot effects
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../../core/pixel-easing.js";

/**
 * Torch flame glow effect
 */
export const torchGlowVariants: Variants = {
  off: {
    opacity: 0,
    filter: "brightness(0)",
  },
  lit: {
    opacity: [0.8, 1, 0.9, 1, 0.85],
    filter: [
      "brightness(1) contrast(1)",
      "brightness(1.1) contrast(1.05)",
      "brightness(0.95) contrast(1)",
      "brightness(1.05) contrast(1.02)",
      "brightness(1) contrast(1)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  dying: {
    opacity: [0.5, 0.3, 0.4, 0.2, 0],
    filter: "brightness(0.5)",
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Stone rumble/earthquake effect
 */
export const stoneRumbleVariants: Variants = {
  stable: {
    x: 0,
    y: 0,
  },
  rumble: {
    x: [-1, 1, -2, 2, -1, 1, 0],
    y: [-1, 1, -1, 1, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  quake: {
    x: [-2, 4, -4, 4, -2, 2, -1, 1, 0],
    y: [-2, 2, -4, 2, -2, 1, 0],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Loot/item drop bounce
 */
export const lootDropVariants: Variants = {
  falling: {
    y: -50,
    opacity: 0,
    scale: 0.5,
  },
  dropped: {
    y: [0, -10, 0, -5, 0],
    opacity: 1,
    scale: [1.2, 1, 1.1, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
  collected: {
    y: -30,
    opacity: 0,
    scale: 0.5,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Door/gate slide animation
 */
export const doorSlideVariants: Variants = {
  closed: {
    y: 0,
  },
  opening: {
    y: -100,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
    },
  },
  open: {
    y: "-100%",
  },
  slamming: {
    y: ["-100%", 0, -5, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Trap trigger effect
 */
export const trapTriggerVariants: Variants = {
  armed: {
    scale: 1,
    filter: "brightness(1)",
  },
  triggered: {
    scale: [1, 1.2, 0.9, 1],
    filter: ["brightness(1)", "brightness(2)", "brightness(1)"],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  disarmed: {
    scale: 0.9,
    opacity: 0.5,
    filter: "grayscale(1)",
  },
};

/**
 * Treasure chest glow
 */
export const treasureGlowVariants: Variants = {
  dormant: {
    boxShadow: "0 0 0 rgba(255, 215, 0, 0)",
  },
  glowing: {
    boxShadow: [
      "0 0 4px rgba(255, 215, 0, 0.3)",
      "0 0 12px rgba(255, 215, 0, 0.6)",
      "0 0 4px rgba(255, 215, 0, 0.3)",
    ],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
    },
  },
  opened: {
    boxShadow: "0 0 20px rgba(255, 215, 0, 1)",
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Monster spawn effect
 */
export const monsterSpawnVariants: Variants = {
  hidden: {
    scale: 0,
    opacity: 0,
    rotate: 0,
  },
  spawning: {
    scale: [0, 1.2, 1],
    opacity: [0, 1, 1],
    rotate: [0, 10, -5, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
  defeated: {
    scale: [1, 1.1, 0],
    opacity: [1, 0.5, 0],
    y: [0, -10, 20],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Water/liquid drip from ceiling
 */
export const ceilingDripVariants: Variants = {
  forming: {
    scaleY: [0, 0.5, 1],
    opacity: [0, 0.5, 1],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
  falling: {
    y: [0, 100],
    opacity: [1, 0],
    scaleY: [1, 2],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Dungeon variant presets
 */
export const dungeonVariantPresets = {
  torchGlow: torchGlowVariants,
  stoneRumble: stoneRumbleVariants,
  lootDrop: lootDropVariants,
  doorSlide: doorSlideVariants,
  trapTrigger: trapTriggerVariants,
  treasureGlow: treasureGlowVariants,
  monsterSpawn: monsterSpawnVariants,
  ceilingDrip: ceilingDripVariants,
} as const;

export type DungeonVariantPreset = keyof typeof dungeonVariantPresets;
