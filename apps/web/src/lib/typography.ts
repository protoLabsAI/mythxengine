/**
 * Typography System
 *
 * Centralized font sizing with 3 user-adjustable scales (sm, md, lg).
 * Uses CSS custom properties so all components scale automatically.
 *
 * Usage in components:
 *   className="text-[var(--font-label)]"     // 8px default (labels, stamps)
 *   className="text-[var(--font-secondary)]"  // 9px default (secondary text)
 *   className="text-[var(--font-body)]"       // 10px default (body text)
 *   className="text-[var(--font-heading)]"    // 12px default (headings)
 *   className="text-[var(--font-title)]"      // 14px default (page titles)
 *
 * Or use the Tailwind classes:
 *   className="typo-label"      // font-pixel + label size + uppercase
 *   className="typo-secondary"  // font-pixel + secondary size
 *   className="typo-body"       // body size (no font-pixel)
 *   className="typo-heading"    // font-pixel + heading size + uppercase
 */

export type FontScale = "sm" | "md" | "lg";

/** Base sizes in px for each semantic token at each scale */
export const FONT_SCALES: Record<FontScale, Record<string, number>> = {
  sm: {
    label: 7,
    secondary: 8,
    body: 9,
    heading: 10,
    title: 12,
  },
  md: {
    label: 8,
    secondary: 9,
    body: 10,
    heading: 12,
    title: 14,
  },
  lg: {
    label: 10,
    secondary: 11,
    body: 12,
    heading: 14,
    title: 16,
  },
};

export const DEFAULT_FONT_SCALE: FontScale = "md";

const STORAGE_KEY = "mythx-font-scale";

/** Read the user's preferred font scale from localStorage */
export function getFontScale(): FontScale {
  if (typeof window === "undefined") return DEFAULT_FONT_SCALE;
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "sm" || stored === "md" || stored === "lg") return stored;
  return DEFAULT_FONT_SCALE;
}

/** Save the user's preferred font scale */
export function setFontScale(scale: FontScale): void {
  localStorage.setItem(STORAGE_KEY, scale);
  applyFontScale(scale);
}

/** Apply font scale as CSS custom properties on :root */
export function applyFontScale(scale: FontScale): void {
  const sizes = FONT_SCALES[scale];
  const root = document.documentElement;
  for (const [token, px] of Object.entries(sizes)) {
    root.style.setProperty(`--font-${token}`, `${px}px`);
  }
  root.dataset.fontScale = scale;
}

/**
 * CSS custom property references for use in className strings.
 * These resolve to the current scale's px values at runtime.
 */
export const font = {
  /** Labels, stamps, badges (8px at md) */
  label: "var(--font-label)",
  /** Secondary text, captions (9px at md) */
  secondary: "var(--font-secondary)",
  /** Body text, default (10px at md) */
  body: "var(--font-body)",
  /** Section headings (12px at md) */
  heading: "var(--font-heading)",
  /** Page titles (14px at md) */
  title: "var(--font-title)",
} as const;
