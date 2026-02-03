"use client";

import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { NarrativeContent } from "./types";

export interface NarrativeStageProps {
  /** Narrative content */
  content: NarrativeContent;
  /** Additional CSS classes */
  className?: string;
}

/**
 * NarrativeStage - Scene description display
 *
 * Classic RPG scene description archetype. Shows location name,
 * optional title, and narrative text in a PixelWindow.
 *
 * @example
 * ```tsx
 * <NarrativeStage
 *   content={{
 *     location: "Cave Entrance",
 *     title: "Into the Darkness",
 *     text: "The cave mouth yawns before you..."
 *   }}
 * />
 * ```
 */
export function NarrativeStage({ content, className }: NarrativeStageProps) {
  const { title, text, location } = content;

  return (
    <div className={cn("flex-1 flex items-center justify-center p-4", className)}>
      <PixelMotion
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        steps={4}
        duration="normal"
      >
        <PixelWindow
          title={location?.toUpperCase() ?? "SCENE"}
          variant="default"
          className="max-w-2xl w-full"
        >
          {/* Optional title */}
          {title && (
            <h2
              className="font-pixel text-xs mb-4"
              style={{ color: "var(--accent)" }}
            >
              {title}
            </h2>
          )}

          {/* Narrative text */}
          <p
            className="font-pixel text-[10px] leading-relaxed whitespace-pre-wrap"
            style={{
              color: "var(--foreground)",
              lineHeight: "2",
            }}
          >
            {text}
          </p>
        </PixelWindow>
      </PixelMotion>
    </div>
  );
}

export default NarrativeStage;
