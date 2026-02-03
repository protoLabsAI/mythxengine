"use client";

import { cn } from "@/lib/utils";

export type ScreenEffect = "scanlines" | "vignette" | "crt" | "none";

export interface ScreenFrameProps {
  /** Child content */
  children: React.ReactNode;
  /** Visual effect overlay */
  effect?: ScreenEffect;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ScreenFrame - Base frame with optional retro visual effects
 *
 * Wraps content with optional CRT/scanline/vignette effects for
 * authentic 16-bit RPG atmosphere.
 *
 * @example
 * ```tsx
 * <ScreenFrame effect="scanlines">
 *   <SplitLayout ... />
 * </ScreenFrame>
 * ```
 */
export function ScreenFrame({
  children,
  effect = "none",
  className,
}: ScreenFrameProps) {
  return (
    <div
      className={cn(
        "h-full w-full bg-[var(--background)]",
        effect === "scanlines" && "effect-scanlines",
        effect === "vignette" && "effect-vignette",
        effect === "crt" && "effect-crt",
        className
      )}
    >
      {children}
    </div>
  );
}

export default ScreenFrame;
