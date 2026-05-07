/**
 * Typography System
 *
 * Centralized font sizing with 3 user-adjustable scales (sm, md, lg).
 * Uses CSS custom properties so all components scale automatically.
 *
 * CSS vars use --typo-* prefix (not --font-*) to avoid collision
 * with Tailwind's --font-body font-family variable.
 *
 * Usage in components:
 *   className="text-[var(--typo-label)]"     // 8px default (labels, stamps)
 *   className="text-[var(--typo-body)]"       // 10px default (body text)
 *
 * Or use the typo.* classes from lib/styles.ts:
 *   className={typo.label}      // font-pixel + label size + uppercase
 *   className={typo.body}       // body size (no font-pixel)
 */

export type FontScale = "sm" | "md" | "lg";

export type TypographyToken = "label" | "secondary" | "body" | "heading" | "title";

/**
 * Base sizes in px for each semantic token at each scale.
 *
 * Bumped 2026-05-07 (audit feedback round 2): the original scale ran
 * from 8–15px which read as "too small everywhere" — secondary text
 * at 9px especially was unreadable in inline cards (action option
 * descriptions, condition chips, badge text). Each tier now starts
 * higher and the gap between tiers is wider so the picker actually
 * feels like it's doing something.
 *
 *   sm  → "compact" (10–14px). Small but still readable.
 *   md  → "default" (11–16px). Tailwind text-sm = 14px lives here.
 *   lg  → "comfortable" (13–18px). Tailwind text-base = 16px lives here.
 */
export const FONT_SCALES: Record<FontScale, Record<TypographyToken, number>> = {
  sm: {
    label: 10,
    secondary: 10,
    body: 12,
    heading: 11,
    title: 14,
  },
  md: {
    label: 11,
    secondary: 11,
    body: 14,
    heading: 13,
    title: 16,
  },
  lg: {
    label: 13,
    secondary: 13,
    body: 16,
    heading: 14,
    title: 18,
  },
};

export const DEFAULT_FONT_SCALE: FontScale = "md";

export const STORAGE_KEY = "mythx-font-scale";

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
  if (typeof document === "undefined") return;
  const sizes = FONT_SCALES[scale];
  const root = document.documentElement;
  for (const [token, px] of Object.entries(sizes)) {
    root.style.setProperty(`--typo-${token}`, `${px}px`);
  }
  root.dataset.fontScale = scale;
}

/**
 * CSS custom property references for use in className strings.
 * These resolve to the current scale's px values at runtime.
 */
export const font = {
  /** Labels, stamps, badges (8px at md) */
  label: "var(--typo-label)",
  /** Secondary text, captions (9px at md) */
  secondary: "var(--typo-secondary)",
  /** Body text, default (10px at md) */
  body: "var(--typo-body)",
  /** Section headings (12px at md) */
  heading: "var(--typo-heading)",
  /** Page titles (14px at md) */
  title: "var(--typo-title)",
} as const;
