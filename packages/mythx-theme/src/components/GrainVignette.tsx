/**
 * GrainVignette — film-grain + vignette wash overlay. Texture is
 * first-class in the retro-pulp grimdark look (deadband-grim /
 * cassette-retro presets).
 *
 * Ported from the DEADBAND viewer
 * (`mythxengine-tcg/viewer/packages/cards/src/GrainVignette.tsx`),
 * generalized to read the active theme: the vignette tints with
 * `--background-primary` instead of a hardcoded palette.
 *
 * Mount ONCE at the app / frame root. Sits above everything as a
 * pointer-events-none sibling; the grain composites soft-light at low
 * opacity so glyphs stay legible.
 */

"use client";

/** Inline SVG fractal-noise tile used for the film grain. */
const GRAIN_TEXTURE_URI =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%25' height='100%25' filter='url(%23n)'/></svg>\")";

export interface GrainVignetteProps {
  /** Grain opacity, 0–1. Default 0.06. */
  grain?: number;
  /** Vignette strength at the edges, 0–1. Default 0.55. */
  vignette?: number;
  /**
   * `fixed` covers the viewport (app root); `absolute` covers the nearest
   * positioned ancestor (per-frame overlays). Default `fixed`.
   */
  position?: "fixed" | "absolute";
  /** Stacking order. Default 9999. */
  zIndex?: number;
  /** Additional classes on the overlay root. */
  className?: string;
}

/**
 * GrainVignette — theme-aware film-grain + vignette overlay.
 *
 * @example
 * <GrainVignette />                            // app-wide wash
 * <GrainVignette position="absolute" />        // scoped to a frame
 * <GrainVignette grain={0.1} vignette={0.7} /> // heavier grimdark treatment
 */
export function GrainVignette({
  grain = 0.06,
  vignette = 0.55,
  position = "fixed",
  zIndex = 9999,
  className,
}: GrainVignetteProps) {
  const vignettePct = Math.round(Math.min(Math.max(vignette, 0), 1) * 100);
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{ position, inset: 0, pointerEvents: "none", zIndex }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at center, transparent 42%, color-mix(in srgb, var(--background-primary, #14110f) ${vignettePct}%, transparent) 100%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: grain,
          mixBlendMode: "soft-light",
          backgroundImage: GRAIN_TEXTURE_URI,
          backgroundSize: "120px 120px",
        }}
      />
    </div>
  );
}
