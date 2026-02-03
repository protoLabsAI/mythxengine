"use client";

import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { MediaContent } from "./types";

export interface MediaStageProps {
  /** Media content */
  content: MediaContent;
  /** Additional CSS classes */
  className?: string;
}

/**
 * MediaStage - Full-screen art display
 *
 * Displays images or videos with pixelated rendering for retro effect.
 * Optional caption displayed below.
 *
 * @example
 * ```tsx
 * <MediaStage
 *   content={{
 *     url: "/scenes/dragon-lair.png",
 *     mediaType: "image",
 *     caption: "The dragon's lair stretches before you..."
 *   }}
 * />
 * ```
 */
export function MediaStage({ content, className }: MediaStageProps) {
  const { url, mediaType, caption } = content;

  return (
    <div className={cn("flex-1 flex flex-col items-center justify-center p-4", className)}>
      <PixelMotion
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        steps={4}
        duration="normal"
        className="w-full max-w-4xl"
      >
        <PixelWindow variant="simple" className="overflow-hidden">
          {/* Media content */}
          <div className="relative aspect-video bg-black flex items-center justify-center -m-4">
            {mediaType === "image" ? (
              <img
                src={url}
                alt={caption ?? "Scene"}
                className="max-w-full max-h-full object-contain"
                style={{ imageRendering: "pixelated" }}
              />
            ) : (
              <video
                src={url}
                controls
                className="max-w-full max-h-full"
                style={{ imageRendering: "pixelated" }}
              />
            )}

            {/* Fallback for empty URL */}
            {!url && (
              <div className="flex items-center justify-center text-center p-8">
                <span
                  className="font-pixel text-xs"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  No media to display
                </span>
              </div>
            )}
          </div>
        </PixelWindow>

        {/* Caption */}
        {caption && (
          <PixelMotion
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            steps={4}
            duration="fast"
            className="mt-4 text-center"
          >
            <p
              className="font-pixel text-[10px]"
              style={{ color: "var(--foreground-muted)" }}
            >
              {caption}
            </p>
          </PixelMotion>
        )}
      </PixelMotion>
    </div>
  );
}

export default MediaStage;
