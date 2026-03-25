"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";

interface ArchetypePortraitProps {
  worldId: string;
  archetypeId: string;
  archetypeName: string;
  imageUrl?: string;
  className?: string;
}

/**
 * ArchetypePortrait — displays archetype portrait with generate/regen overlay.
 *
 * - No image: shows placeholder with "Generate" button
 * - Has image: shows image, hover reveals "Regen" overlay
 * - While generating: shows spinner
 */
export function ArchetypePortrait({
  worldId,
  archetypeId,
  archetypeName,
  imageUrl: initialImageUrl,
  className,
}: ArchetypePortraitProps) {
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isGenerating) return;

      setIsGenerating(true);
      setError(null);

      try {
        const res = await fetch(`/api/worlds/${worldId}/archetypes/${archetypeId}/image`, {
          method: "POST",
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({ error: "Failed" }));
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        const { imageUrl: newUrl } = await res.json();
        setImageUrl(newUrl + `?t=${Date.now()}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed");
      } finally {
        setIsGenerating(false);
      }
    },
    [worldId, archetypeId, isGenerating]
  );

  return (
    <div
      className={cn(
        "relative group w-16 h-16 flex-shrink-0",
        "border-2 border-[var(--foreground-muted)]/20 bg-[var(--surface-elevated)]",
        "overflow-hidden",
        className
      )}
    >
      {imageUrl ? (
        <>
          <img
            src={imageUrl}
            alt={archetypeName}
            className="w-full h-full object-cover"
            style={{ imageRendering: "pixelated" }}
          />
          {/* Hover overlay — regen */}
          {!isGenerating && (
            <div
              role="button"
              tabIndex={0}
              onClick={handleGenerate}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleGenerate(e as unknown as React.MouseEvent);
              }}
              className={cn(
                "absolute inset-0 flex items-center justify-center",
                "bg-[var(--background)]/80 opacity-0 group-hover:opacity-100",
                "transition-opacity duration-100 cursor-pointer"
              )}
            >
              <span className="font-pixel text-[7px] uppercase text-[var(--accent)]">Regen</span>
            </div>
          )}
        </>
      ) : (
        /* No image — generate button */
        <div
          role="button"
          tabIndex={0}
          onClick={handleGenerate}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleGenerate(e as unknown as React.MouseEvent);
          }}
          className="w-full h-full flex items-center justify-center cursor-pointer hover:bg-[var(--foreground-muted)]/10"
        >
          <span className="font-pixel text-[7px] uppercase text-[var(--foreground-muted)]">
            {isGenerating ? "" : "Gen"}
          </span>
        </div>
      )}

      {/* Generating spinner overlay */}
      {isGenerating && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--background)]/80">
          <div className="w-4 h-4 border-2 border-[var(--primary)] border-t-transparent animate-pixel-spin" />
        </div>
      )}

      {/* Error indicator */}
      {error && !isGenerating && (
        <div className="absolute bottom-0 left-0 right-0 bg-[var(--error)]/90 px-1" title={error}>
          <span className="font-pixel text-[6px] text-white uppercase">err</span>
        </div>
      )}
    </div>
  );
}
