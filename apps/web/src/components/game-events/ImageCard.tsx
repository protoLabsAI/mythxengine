"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";

/**
 * Props for ImageCard component
 */
export interface ImageCardProps {
  /** Image URL */
  imageUrl: string;
  /** Caption text */
  caption?: string;
  /** Image type for styling */
  imageType: "scene" | "portrait" | "item";
  /** Entity name (location, NPC, or item name) */
  entityName?: string;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

const TYPE_LABELS: Record<string, string> = {
  scene: "Scene",
  portrait: "Portrait",
  item: "Item",
};

/**
 * ImageCard - Displayed when image generation completes
 *
 * Shows generated scene images, NPC portraits, or item art inline in chat.
 */
export function ImageCard({
  imageUrl,
  caption,
  imageType,
  entityName,
  status = "complete",
  className,
}: ImageCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[var(--accent)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-sm font-pixel text-[var(--foreground-muted)]">
            Generating {imageType}...
          </span>
        </div>
      </PixelMotion>
    );
  }

  const isPortrait = imageType === "portrait";
  const isItem = imageType === "item";

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 rounded-none border-2 bg-[var(--surface)] overflow-hidden",
        "border-[var(--accent)]/40",
        className
      )}
    >
      {/* Image */}
      <div
        className={cn(
          "relative overflow-hidden",
          isPortrait && "max-w-[200px] mx-auto",
          isItem && "max-w-[160px] mx-auto p-2",
          !isPortrait && !isItem && "w-full"
        )}
      >
        <img
          src={imageUrl}
          alt={caption || entityName || `Generated ${imageType}`}
          className={cn(
            "w-full h-auto",
            (isPortrait || isItem) && "aspect-square object-cover"
          )}
          style={{ imageRendering: "pixelated" }}
        />
      </div>

      {/* Caption */}
      {(entityName || caption) && (
        <div className="p-2 flex items-center justify-between">
          {entityName && (
            <span className="text-sm font-pixel text-[var(--accent)]">
              {entityName}
            </span>
          )}
          {caption && !entityName && (
            <span className="text-xs text-[var(--foreground-secondary)] italic">
              {caption}
            </span>
          )}
          <span className="text-xs font-pixel text-[var(--foreground-muted)]">
            {TYPE_LABELS[imageType] ?? imageType}
          </span>
        </div>
      )}
      {entityName && caption && (
        <div className="px-2 pb-2">
          <span className="text-xs text-[var(--foreground-secondary)] italic">
            {caption}
          </span>
        </div>
      )}
    </PixelMotion>
  );
}
