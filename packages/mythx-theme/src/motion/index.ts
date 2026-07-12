/**
 * GlyphKit Motion - Framer Motion integration for pixel-perfect animations
 *
 * This module provides retro-style animations that match the GlyphKit design system.
 * All animations use step-based easing for authentic 16-bit feel.
 *
 * @example
 * ```tsx
 * import { PixelButton, PixelCard, usePixelAnimation } from '@mythxengine/glyphkit/motion';
 *
 * function GameUI() {
 *   return (
 *     <PixelButton variant="pixel" onClick={handleClick}>
 *       Press Start
 *     </PixelButton>
 *   );
 * }
 * ```
 *
 * @packageDocumentation
 */

// Motion provider — injects framer-motion into the motion-free core
export {
  GlyphMotionProvider,
  glyphMotionRuntime,
  type GlyphMotionProviderProps,
} from "./GlyphMotionProvider.js";

// Core utilities
export {
  pixelSteps,
  pixelEasing,
  pixelDurations,
  getStepCount,
  getCSSSteps,
  type PixelDuration,
  type PixelSteps,
} from "./core/pixel-easing.js";

export {
  snapToPixel,
  snapObjectToPixels,
  snapAnimationTarget,
  createPixelTransition,
  createPixelSpring,
  defaultPixelTransition,
  mergeTransitions,
  type PixelAnimationState,
} from "./core/pixel-utils.js";

export {
  PixelMotion,
  PixelMotionDiv,
  PixelMotionButton,
  PixelMotionSpan,
  PixelMotionSection,
  type PixelMotionProps,
  type PixelMotionComponent,
} from "./core/PixelMotion.js";

// Hooks
export { useReducedMotion, getReducedMotionPreference } from "./hooks/useReducedMotion.js";

export {
  usePixelAnimation,
  type UsePixelAnimationOptions,
  type PixelAnimationControls,
} from "./hooks/usePixelAnimation.js";

export {
  usePixelSpring,
  pixelSpringPresets,
  type PixelSpringPreset,
  type UsePixelSpringOptions,
  type UsePixelSpringReturn,
} from "./hooks/usePixelSpring.js";

// Animation variants
export * from "./variants/index.js";

// Components
export * from "./components/index.js";
