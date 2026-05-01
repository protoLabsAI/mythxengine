import type { TransitionVariant } from "../config/theme-config.js";

/**
 * CSS keyframes for retro pixel transitions
 * All animations use steps() timing for authentic retro feel
 */

/**
 * Scanline transition - horizontal lines sweep across
 */
export const scanlineKeyframes = `
@keyframes scanline-in {
  0% {
    clip-path: polygon(0 0, 100% 0, 100% 0%, 0 0%);
  }
  25% {
    clip-path: polygon(0 0, 100% 0, 100% 25%, 0 25%);
  }
  50% {
    clip-path: polygon(0 0, 100% 0, 100% 50%, 0 50%);
  }
  75% {
    clip-path: polygon(0 0, 100% 0, 100% 75%, 0 75%);
  }
  100% {
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
  }
}

@keyframes scanline-out {
  0% {
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
  }
  25% {
    clip-path: polygon(0 25%, 100% 25%, 100% 100%, 0 100%);
  }
  50% {
    clip-path: polygon(0 50%, 100% 50%, 100% 100%, 0 100%);
  }
  75% {
    clip-path: polygon(0 75%, 100% 75%, 100% 100%, 0 100%);
  }
  100% {
    clip-path: polygon(0 100%, 100% 100%, 100% 100%, 0 100%);
  }
}
`;

/**
 * Flash transition - quick white flash
 */
export const flashKeyframes = `
@keyframes flash-in {
  0% {
    opacity: 0;
    filter: brightness(3);
  }
  50% {
    opacity: 1;
    filter: brightness(2);
  }
  100% {
    opacity: 1;
    filter: brightness(1);
  }
}

@keyframes flash-out {
  0% {
    opacity: 1;
    filter: brightness(1);
  }
  50% {
    opacity: 1;
    filter: brightness(2);
  }
  100% {
    opacity: 0;
    filter: brightness(3);
  }
}
`;

/**
 * Wipe left transition - content slides in from right
 */
export const wipeLeftKeyframes = `
@keyframes wipe-left-in {
  0% {
    clip-path: polygon(100% 0, 100% 0, 100% 100%, 100% 100%);
  }
  25% {
    clip-path: polygon(75% 0, 100% 0, 100% 100%, 75% 100%);
  }
  50% {
    clip-path: polygon(50% 0, 100% 0, 100% 100%, 50% 100%);
  }
  75% {
    clip-path: polygon(25% 0, 100% 0, 100% 100%, 25% 100%);
  }
  100% {
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
  }
}

@keyframes wipe-left-out {
  0% {
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%);
  }
  25% {
    clip-path: polygon(0 0, 75% 0, 75% 100%, 0 100%);
  }
  50% {
    clip-path: polygon(0 0, 50% 0, 50% 100%, 0 100%);
  }
  75% {
    clip-path: polygon(0 0, 25% 0, 25% 100%, 0 100%);
  }
  100% {
    clip-path: polygon(0 0, 0 0, 0 100%, 0 100%);
  }
}
`;

/**
 * Pixelate transition - content breaks into pixels
 */
export const pixelateKeyframes = `
@keyframes pixelate-in {
  0% {
    opacity: 0;
    filter: blur(8px);
    transform: scale(1.1);
  }
  25% {
    opacity: 0.3;
    filter: blur(6px);
    transform: scale(1.075);
  }
  50% {
    opacity: 0.6;
    filter: blur(4px);
    transform: scale(1.05);
  }
  75% {
    opacity: 0.8;
    filter: blur(2px);
    transform: scale(1.025);
  }
  100% {
    opacity: 1;
    filter: blur(0);
    transform: scale(1);
  }
}

@keyframes pixelate-out {
  0% {
    opacity: 1;
    filter: blur(0);
    transform: scale(1);
  }
  25% {
    opacity: 0.8;
    filter: blur(2px);
    transform: scale(1.025);
  }
  50% {
    opacity: 0.6;
    filter: blur(4px);
    transform: scale(1.05);
  }
  75% {
    opacity: 0.3;
    filter: blur(6px);
    transform: scale(1.075);
  }
  100% {
    opacity: 0;
    filter: blur(8px);
    transform: scale(1.1);
  }
}
`;

/**
 * Glitch transition - screen tears and color shifts
 */
export const glitchKeyframes = `
@keyframes glitch-in {
  0% {
    opacity: 0;
    transform: translate(0);
    filter: hue-rotate(0deg);
  }
  20% {
    opacity: 0.4;
    transform: translate(-4px, 2px);
    filter: hue-rotate(90deg);
  }
  40% {
    opacity: 0.6;
    transform: translate(4px, -2px);
    filter: hue-rotate(180deg);
  }
  60% {
    opacity: 0.8;
    transform: translate(-2px, -2px);
    filter: hue-rotate(270deg);
  }
  80% {
    opacity: 0.9;
    transform: translate(2px, 2px);
    filter: hue-rotate(360deg);
  }
  100% {
    opacity: 1;
    transform: translate(0);
    filter: hue-rotate(0deg);
  }
}

@keyframes glitch-out {
  0% {
    opacity: 1;
    transform: translate(0);
    filter: hue-rotate(0deg);
  }
  20% {
    opacity: 0.8;
    transform: translate(2px, -2px);
    filter: hue-rotate(90deg);
  }
  40% {
    opacity: 0.6;
    transform: translate(-4px, 2px);
    filter: hue-rotate(180deg);
  }
  60% {
    opacity: 0.4;
    transform: translate(4px, 2px);
    filter: hue-rotate(270deg);
  }
  80% {
    opacity: 0.2;
    transform: translate(-2px, -2px);
    filter: hue-rotate(360deg);
  }
  100% {
    opacity: 0;
    transform: translate(0);
    filter: hue-rotate(0deg);
  }
}
`;

/**
 * Get all transition keyframes CSS
 */
export function getAllTransitionKeyframes(): string {
  return [
    scanlineKeyframes,
    flashKeyframes,
    wipeLeftKeyframes,
    pixelateKeyframes,
    glitchKeyframes,
  ].join("\n");
}

/**
 * Get transition CSS class configuration
 */
export function getTransitionConfig(variant: TransitionVariant): {
  inAnimation: string;
  outAnimation: string;
  duration: string;
  timingFunction: string;
} {
  const configs: Record<
    TransitionVariant,
    {
      inAnimation: string;
      outAnimation: string;
      duration: string;
      timingFunction: string;
    }
  > = {
    none: {
      inAnimation: "none",
      outAnimation: "none",
      duration: "0ms",
      timingFunction: "linear",
    },
    scanline: {
      inAnimation: "scanline-in",
      outAnimation: "scanline-out",
      duration: "200ms",
      timingFunction: "steps(4, end)",
    },
    flash: {
      inAnimation: "flash-in",
      outAnimation: "flash-out",
      duration: "150ms",
      timingFunction: "steps(2, end)",
    },
    "wipe-left": {
      inAnimation: "wipe-left-in",
      outAnimation: "wipe-left-out",
      duration: "200ms",
      timingFunction: "steps(4, end)",
    },
    pixelate: {
      inAnimation: "pixelate-in",
      outAnimation: "pixelate-out",
      duration: "300ms",
      timingFunction: "steps(4, end)",
    },
    glitch: {
      inAnimation: "glitch-in",
      outAnimation: "glitch-out",
      duration: "200ms",
      timingFunction: "steps(5, end)",
    },
  };

  return configs[variant];
}

/**
 * Generate transition utility classes CSS
 */
export function generateTransitionUtilitiesCSS(): string {
  return `
/* Pixel Transition Utilities */
.transition-pixel-none {
  animation: none;
}

.transition-pixel-scanline-in {
  animation: scanline-in 200ms steps(4, end) forwards;
}

.transition-pixel-scanline-out {
  animation: scanline-out 200ms steps(4, end) forwards;
}

.transition-pixel-flash-in {
  animation: flash-in 150ms steps(2, end) forwards;
}

.transition-pixel-flash-out {
  animation: flash-out 150ms steps(2, end) forwards;
}

.transition-pixel-wipe-in {
  animation: wipe-left-in 200ms steps(4, end) forwards;
}

.transition-pixel-wipe-out {
  animation: wipe-left-out 200ms steps(4, end) forwards;
}

.transition-pixel-pixelate-in {
  animation: pixelate-in 300ms steps(4, end) forwards;
}

.transition-pixel-pixelate-out {
  animation: pixelate-out 300ms steps(4, end) forwards;
}

.transition-pixel-glitch-in {
  animation: glitch-in 200ms steps(5, end) forwards;
}

.transition-pixel-glitch-out {
  animation: glitch-out 200ms steps(5, end) forwards;
}
`;
}

/**
 * Generate complete transitions stylesheet
 */
export function generateTransitionsStylesheet(): string {
  return `/* Pixel Transitions - Retro Animation System */
/* Auto-generated by @mythxengine/mythx-theme */

${getAllTransitionKeyframes()}

${generateTransitionUtilitiesCSS()}
`;
}
