/**
 * Dialog/Modal animation variants
 * Slide, scale, and fade entry/exit effects
 */

import type { Variants, Transition } from "framer-motion";
import { pixelEasing, pixelDurations } from "../core/pixel-easing.js";

/**
 * Default dialog transition
 */
const dialogTransition: Transition = {
  duration: pixelDurations.normal,
  ease: pixelEasing.retro4,
};

/**
 * Slide from top variants
 */
export const slideTopVariants: Variants = {
  hidden: {
    y: -100,
    opacity: 0,
  },
  visible: {
    y: 0,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    y: -100,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Slide from bottom variants
 */
export const slideBottomVariants: Variants = {
  hidden: {
    y: 100,
    opacity: 0,
  },
  visible: {
    y: 0,
    opacity: 1,
    transition: dialogTransition,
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
 * Slide from left variants
 */
export const slideLeftVariants: Variants = {
  hidden: {
    x: -200,
    opacity: 0,
  },
  visible: {
    x: 0,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    x: -200,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Slide from right variants
 */
export const slideRightVariants: Variants = {
  hidden: {
    x: 200,
    opacity: 0,
  },
  visible: {
    x: 0,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    x: 200,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Scale from center variants - classic modal popup
 */
export const scaleVariants: Variants = {
  hidden: {
    scale: 0,
    opacity: 0,
  },
  visible: {
    scale: 1,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    scale: 0,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Scale Y variants - unfold effect
 */
export const scaleYVariants: Variants = {
  hidden: {
    scaleY: 0,
    opacity: 0,
    originY: 0, // Scale from top
  },
  visible: {
    scaleY: 1,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    scaleY: 0,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Fade only variants - subtle appearance
 */
export const fadeVariants: Variants = {
  hidden: {
    opacity: 0,
  },
  visible: {
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Overlay/backdrop variants
 */
export const overlayVariants: Variants = {
  hidden: {
    opacity: 0,
  },
  visible: {
    opacity: 1,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
  exit: {
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Alert/notification variants - slide + bounce
 *
 * Animates `y` only. It used to bake `x: "-50%"` into the poses to
 * re-create `left: 50%` translate centering, but that clobbered any
 * surface centered by CSS (double-translated Dialog under
 * GlyphMotionProvider, #617). Surfaces now center with inset + auto
 * margins (see Dialog / PixelAlert), so `transform` stays free for
 * motion and no preset may carry positional percentages.
 */
export const alertVariants: Variants = {
  hidden: {
    y: -50,
    opacity: 0,
  },
  visible: {
    y: 0,
    opacity: 1,
    transition: dialogTransition,
  },
  exit: {
    y: -50,
    opacity: 0,
    transition: {
      duration: pixelDurations.fast,
      ease: pixelEasing.retro2,
    },
  },
};

/**
 * Dialog variant presets map
 */
export const dialogVariantPresets = {
  slideTop: slideTopVariants,
  slideBottom: slideBottomVariants,
  slideLeft: slideLeftVariants,
  slideRight: slideRightVariants,
  scale: scaleVariants,
  scaleY: scaleYVariants,
  fade: fadeVariants,
  overlay: overlayVariants,
  alert: alertVariants,
} as const;

export type DialogVariantPreset = keyof typeof dialogVariantPresets;
