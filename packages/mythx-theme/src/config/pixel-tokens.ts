/**
 * Pixel-perfect design tokens for 16-bit TTRPG aesthetic
 */

/**
 * Grid unit base (8px for pixel-perfect spacing)
 */
export const GRID_UNIT = 8;

/**
 * Spacing scale based on grid unit
 */
export const spacing = {
  0: "0px",
  px: "1px",
  0.5: `${GRID_UNIT * 0.5}px`, // 4px
  1: `${GRID_UNIT}px`, // 8px
  1.5: `${GRID_UNIT * 1.5}px`, // 12px
  2: `${GRID_UNIT * 2}px`, // 16px
  2.5: `${GRID_UNIT * 2.5}px`, // 20px
  3: `${GRID_UNIT * 3}px`, // 24px
  4: `${GRID_UNIT * 4}px`, // 32px
  5: `${GRID_UNIT * 5}px`, // 40px
  6: `${GRID_UNIT * 6}px`, // 48px
  8: `${GRID_UNIT * 8}px`, // 64px
  10: `${GRID_UNIT * 10}px`, // 80px
  12: `${GRID_UNIT * 12}px`, // 96px
  16: `${GRID_UNIT * 16}px`, // 128px
} as const;

/**
 * Border widths (pixel-perfect)
 */
export const borderWidth = {
  thin: "1px",
  medium: "2px",
  thick: "4px",
  chunky: "8px",
} as const;

/**
 * Pixel shadows (no blur for crisp edges)
 */
export const pixelShadows = {
  // Inset shadow for pressed/recessed elements
  inset: "inset 2px 2px 0 rgba(0, 0, 0, 0.5), inset -1px -1px 0 rgba(255, 255, 255, 0.1)",

  // Raised shadow for buttons/cards
  raised: "2px 2px 0 rgba(0, 0, 0, 0.8), -1px -1px 0 rgba(255, 255, 255, 0.2)",

  // Glow effect for sci-fi elements (uses blur)
  glow: "0 0 8px currentColor, 0 0 16px currentColor",

  // Hard shadow (no transparency)
  hard: "4px 4px 0 #000000",

  // Soft glow for neon
  neonGlow: "0 0 4px currentColor, 0 0 8px currentColor, 0 0 16px currentColor",
} as const;

/**
 * Border styles for different genres
 */
export const borderStyles = {
  // Ornate fantasy borders (double border with accent)
  ornate: {
    border: "4px double",
    borderRadius: "0px",
  },

  // Tech/sci-fi borders (sharp with glow potential)
  tech: {
    border: "2px solid",
    borderRadius: "0px",
    boxShadow: "inset 0 0 4px rgba(0, 212, 255, 0.3)",
  },

  // Clinical paranoia borders (clean, stark)
  clinical: {
    border: "2px solid",
    borderRadius: "0px",
  },

  // Gothic horror borders (heavy, dark)
  gothic: {
    border: "4px solid",
    borderRadius: "0px",
  },

  // Stone dungeon borders (textured appearance)
  stone: {
    border: "4px solid",
    borderRadius: "0px",
    boxShadow: "inset 2px 2px 0 rgba(255, 255, 255, 0.1), inset -2px -2px 0 rgba(0, 0, 0, 0.3)",
  },

  // Simple borders (minimal)
  simple: {
    border: "2px solid",
    borderRadius: "0px",
  },
} as const;

/**
 * Font sizes (pixel-perfect, no decimals)
 */
export const fontSizes = {
  xs: "8px",
  sm: "12px",
  base: "16px",
  lg: "20px",
  xl: "24px",
  "2xl": "32px",
  "3xl": "40px",
  "4xl": "48px",
} as const;

/**
 * Line heights (multiples of grid unit)
 */
export const lineHeights = {
  tight: `${GRID_UNIT * 2}px`, // 16px
  normal: `${GRID_UNIT * 3}px`, // 24px
  relaxed: `${GRID_UNIT * 4}px`, // 32px
} as const;

/**
 * Z-index layers
 */
export const zIndex = {
  base: 0,
  raised: 10,
  dropdown: 100,
  sticky: 200,
  modal: 300,
  popover: 400,
  overlay: 500,
  toast: 600,
} as const;

/**
 * Timing functions for retro animations
 */
export const timingFunctions = {
  // 4-frame animation (classic SNES style)
  retro4: "steps(4, end)",
  // 2-frame animation (very choppy, NES style)
  retro2: "steps(2, end)",
  // 8-frame animation (smoother but still pixelated)
  retro8: "steps(8, end)",
  // Instant (for UI feedback)
  instant: "steps(1, end)",
} as const;

/**
 * Animation durations
 */
export const durations = {
  instant: "0ms",
  fast: "100ms",
  normal: "200ms",
  slow: "400ms",
  verySlow: "800ms",
} as const;
