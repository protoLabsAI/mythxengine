"use client";

import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { WelcomeContent } from "./types";

export interface WelcomeStageProps {
  /** Optional welcome content */
  content?: WelcomeContent;
  /** Additional CSS classes */
  className?: string;
}

/**
 * WelcomeStage - Title screen / "Begin Adventure" prompt
 *
 * Classic RPG title screen archetype with centered ornate window
 * and animated continue indicator.
 *
 * @example
 * ```tsx
 * <WelcomeStage content={{ title: "THE CRYSTAL CAVES" }} />
 * ```
 */
export function WelcomeStage({ content, className }: WelcomeStageProps) {
  const title = content?.title ?? "YOUR ADVENTURE AWAITS";
  const subtitle = content?.subtitle ?? "Type a message below to begin...";

  return (
    <div className={cn("flex-1 flex items-center justify-center p-8", className)}>
      <PixelMotion
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        steps={4}
        duration="normal"
      >
        <PixelWindow variant="ornate" className="max-w-md">
          <div className="text-center space-y-4">
            {/* Title */}
            <h1
              className="font-pixel text-sm uppercase tracking-wider"
              style={{ color: "var(--accent)" }}
            >
              {title}
            </h1>

            {/* Subtitle */}
            <p
              className="font-pixel text-[10px]"
              style={{ color: "var(--foreground-muted)" }}
            >
              {subtitle}
            </p>

            {/* Animated indicator */}
            <PixelMotion
              animate={{ y: [0, 4, 0] }}
              transition={{
                duration: 0.6,
                repeat: Infinity,
                ease: "linear",
              }}
              className="mt-4 flex justify-center"
            >
              <span
                className="font-pixel text-xs"
                style={{ color: "var(--foreground-muted)" }}
              >
                ▼
              </span>
            </PixelMotion>
          </div>
        </PixelWindow>
      </PixelMotion>
    </div>
  );
}

export default WelcomeStage;
