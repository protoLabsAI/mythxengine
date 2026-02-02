/**
 * Fantasy/Kingdom Quest animation variants
 * Chest openings, item sparkles, magic effects
 */

import type { Variants } from "framer-motion";
import { pixelEasing, pixelDurations } from "../../core/pixel-easing.js";

/**
 * Treasure chest open animation.
 *
 * **Note**: The rotateX transforms require a CSS `perspective` on a parent element
 * for the 3D effect to be visible. Without perspective, the rotateX animations
 * will appear flattened.
 *
 * @example
 * ```tsx
 * <div style={{ perspective: "1000px" }}>
 *   <motion.div variants={chestOpenVariants} animate="opening">
 *     <ChestLid />
 *   </motion.div>
 * </div>
 * ```
 *
 * Optionally add `transform-style: preserve-3d` for nested 3D transforms.
 */
export const chestOpenVariants: Variants = {
  closed: {
    scaleY: 1,
    rotateX: 0,
    originY: 1, // Pivot from bottom
  },
  opening: {
    scaleY: [1, 1.05, 1],
    rotateX: [0, -45, -90],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
  open: {
    rotateX: -90,
  },
};

/**
 * Item sparkle effect
 */
export const sparkleVariants: Variants = {
  idle: {
    opacity: 0,
    scale: 0,
  },
  sparkle: {
    opacity: [0, 1, 1, 0],
    scale: [0, 1, 1.2, 0],
    rotate: [0, 180, 360],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
      repeatDelay: 1,
    },
  },
};

/**
 * Magic cast effect - burst and fade
 */
export const magicCastVariants: Variants = {
  idle: {
    scale: 0,
    opacity: 0,
    rotate: 0,
  },
  cast: {
    scale: [0, 1.5, 2],
    opacity: [0, 1, 0],
    rotate: [0, 180, 360],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Scroll unfurl animation
 */
export const scrollVariants: Variants = {
  rolled: {
    scaleY: 0,
    originY: 0,
    opacity: 0,
  },
  unfurling: {
    scaleY: 1,
    opacity: 1,
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro8,
    },
  },
  read: {
    scaleY: 1,
    opacity: 1,
  },
};

/**
 * Sword swing animation
 */
export const swordSwingVariants: Variants = {
  idle: {
    rotate: -45,
    x: 0,
    y: 0,
  },
  swing: {
    rotate: [-45, 45, -45],
    x: [0, 10, 0],
    y: [0, -5, 0],
    transition: {
      duration: pixelDurations.normal,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Shield block effect
 */
export const shieldBlockVariants: Variants = {
  idle: {
    scale: 1,
    filter: "brightness(1)",
  },
  block: {
    scale: [1, 1.1, 1],
    filter: ["brightness(1)", "brightness(1.5)", "brightness(1)"],
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Potion bubble animation
 */
export const potionBubbleVariants: Variants = {
  idle: {
    y: 0,
    opacity: 0,
    scale: 0,
  },
  bubble: (delay: number) => ({
    y: [0, -20],
    opacity: [0, 1, 0],
    scale: [0, 1, 0.5],
    transition: {
      duration: pixelDurations.slow,
      ease: pixelEasing.retro4,
      repeat: Infinity,
      delay,
    },
  }),
};

/**
 * Level up effect
 */
export const levelUpVariants: Variants = {
  idle: {
    y: 0,
    opacity: 0,
    scale: 1,
  },
  levelUp: {
    y: [0, -30],
    opacity: [0, 1, 1, 0],
    scale: [0.5, 1.2, 1.2, 0.8],
    transition: {
      duration: pixelDurations.verySlow,
      ease: pixelEasing.retro4,
    },
  },
};

/**
 * Fantasy variant presets
 */
export const fantasyVariantPresets = {
  chestOpen: chestOpenVariants,
  sparkle: sparkleVariants,
  magicCast: magicCastVariants,
  scroll: scrollVariants,
  swordSwing: swordSwingVariants,
  shieldBlock: shieldBlockVariants,
  potionBubble: potionBubbleVariants,
  levelUp: levelUpVariants,
} as const;

export type FantasyVariantPreset = keyof typeof fantasyVariantPresets;
