"use client";

import { cn } from "@/lib/utils";

export type ScreenEffect = "vignette" | "crt" | "none";

export interface ScreenFrameProps {
  /** Child content */
  children: React.ReactNode;
  /** Visual effect overlay (vignette or crt) */
  effect?: ScreenEffect;
  /** Enable scanlines overlay (independent of other effects) */
  scanlines?: boolean;
  /** Master toggle for all effects */
  effectsEnabled?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ScreenFrame - Base frame with optional retro visual effects
 *
 * Wraps content with optional CRT/scanline/vignette effects for
 * authentic 16-bit RPG atmosphere.
 *
 * Scanlines are independent and can be combined with vignette or CRT.
 *
 * @example
 * ```tsx
 * // Scanlines only
 * <ScreenFrame scanlines>
 *   <Content />
 * </ScreenFrame>
 *
 * // CRT with scanlines
 * <ScreenFrame effect="crt" scanlines>
 *   <Content />
 * </ScreenFrame>
 *
 * // Disable all effects
 * <ScreenFrame effectsEnabled={false}>
 *   <Content />
 * </ScreenFrame>
 * ```
 */
export function ScreenFrame({
  children,
  effect = "none",
  scanlines = false,
  effectsEnabled = true,
  className,
}: ScreenFrameProps) {
  const showScanlines = effectsEnabled && scanlines;
  const showEffect = effectsEnabled && effect !== "none";

  return (
    <div
      className={cn(
        "h-full w-full bg-[var(--background)]",
        showScanlines && "effect-scanlines",
        showEffect && effect === "vignette" && "effect-vignette",
        showEffect && effect === "crt" && "effect-crt",
        className
      )}
    >
      {children}
    </div>
  );
}

export default ScreenFrame;
