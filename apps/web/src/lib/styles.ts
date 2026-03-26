/**
 * Shared style constants for pixel-perfect UI
 *
 * These constants ensure consistent styling across all components
 * and should be used instead of inline definitions.
 *
 * Note: We use `bg-[var(--surface)]` syntax (Tailwind arbitrary values) which
 * works in both Tailwind v3 and v4. Some files may use the v4 shorthand
 * `bg-(--surface)` but both produce identical CSS output.
 */

/**
 * Pixel-perfect surface styling with border
 * Use for cards, panels, and containers
 */
export const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Tailwind v4 shorthand variant (for newer components)
 * Use when other styles in the component use v4 shorthand
 */
export const pixelSurfaceV4 = "bg-(--surface) border-2 border-(--foreground-muted)/30";

/**
 * Elevated surface styling (for modals, popovers)
 */
export const pixelSurfaceElevated =
  "bg-[var(--surface-elevated)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Interactive surface styling (for buttons, clickable cards)
 */
export const pixelSurfaceInteractive =
  "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 transition-colors";

/**
 * Size variants for icons and avatars
 */
export const sizeVariants = {
  sm: "w-12 h-12",
  md: "w-16 h-16",
  lg: "w-20 h-20",
} as const;

/**
 * Base skeleton animation classes
 */
export const skeletonBase = "animate-pixel-pulse bg-[var(--foreground-muted)]/20";

/**
 * Common gap utilities with pixel-grid alignment
 */
export const pixelGap = {
  xs: "gap-1",
  sm: "gap-2",
  md: "gap-4",
  lg: "gap-6",
} as const;

/**
 * Common padding utilities with pixel-grid alignment
 */
export const pixelPadding = {
  xs: "p-1",
  sm: "p-2",
  md: "p-3",
  lg: "p-4",
} as const;

/**
 * Typography classes using CSS custom property scale.
 * These automatically adjust when the user changes font scale (sm/md/lg).
 *
 * Usage: className={typo.label}
 */
export const typo = {
  /** Labels, stamps, badges — font-pixel, uppercase */
  label: "font-pixel text-[length:var(--typo-label)] uppercase",
  /** Secondary text, captions — font-pixel */
  secondary: "font-pixel text-[length:var(--typo-secondary)]",
  /** Body text — default font */
  body: "text-[length:var(--typo-body)]",
  /** Body text — font-pixel */
  bodyPixel: "font-pixel text-[length:var(--typo-body)]",
  /** Section headings — font-pixel, uppercase */
  heading: "font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider",
  /** Page titles — font-pixel */
  title: "font-pixel text-[length:var(--typo-title)]",
} as const;
