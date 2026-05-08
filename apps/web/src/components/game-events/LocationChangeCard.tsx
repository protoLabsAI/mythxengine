"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { useLocationScene } from "@/hooks/useLocationScene";
import { cn } from "@/lib/utils";

/**
 * Props for LocationChangeCard component
 */
export interface LocationChangeCardProps {
  /** Display name of the new location */
  locationName: string;
  /** Optional: previous location name (renders as "from X → Y") */
  previousLocationName?: string;
  /**
   * World pack id + location id. When both are provided the card pulls
   * the pack-bundled scene image and renders it inline above the
   * location-name banner. Without these the card stays text-only —
   * same shape as before.
   */
  worldPackId?: string | null;
  locationId?: string | null;
  /** Render status */
  status?: "complete" | "executing" | "inProgress";
  className?: string;
}

/**
 * LocationChangeCard - Auto-rendered from set_party_location server tool output.
 *
 * Surfaces the scene transition as an inline narrative beat. Without
 * this card the agent had to write prose for every location change
 * (or the player wouldn't realize they'd moved). Now the card carries
 * the visual continuity and the agent's prose can focus on what's
 * happening in the new place.
 */
export function LocationChangeCard({
  locationName,
  previousLocationName,
  worldPackId,
  locationId,
  status = "complete",
  className,
}: LocationChangeCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  // Pack-bundled scene image lookup. The hook is a no-op when either
  // id is null, so callers without world-pack context get the
  // text-only card. We don't gate the card render on `loading` —
  // showing the location banner immediately and letting the image
  // pop in keeps the chat flowing.
  const { scene } = useLocationScene(worldPackId ?? null, locationId ?? null);
  const sceneImageUrl = scene.imageUrl;

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-(--accent) border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-[length:var(--typo-heading)] font-pixel text-(--foreground-muted)">
            Moving to a new location...
          </span>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "my-2 rounded-none border-2 bg-(--surface) border-(--primary)/50 overflow-hidden",
        className
      )}
    >
      {sceneImageUrl && (
        <div className="w-full bg-(--surface-elevated) border-b-2 border-(--primary)/30">
          <img
            src={sceneImageUrl}
            alt={locationName}
            className="w-full h-auto block"
            style={{ imageRendering: "pixelated", maxHeight: 240, objectFit: "cover" }}
          />
        </div>
      )}
      <div className="p-4">
        <div className="flex items-center gap-2">
          <Icon name="ui-arrow-right" size="xs" className="text-(--primary)" />
          <span className="text-[length:var(--typo-heading)] font-pixel uppercase tracking-wider text-(--primary)">
            Now at
          </span>
        </div>

        <div className="mt-2 flex items-baseline gap-3">
          {previousLocationName && (
            <>
              <span className="text-[length:var(--typo-body)] font-pixel text-(--foreground-muted) line-through">
                {previousLocationName}
              </span>
              <Icon name="ui-arrow-right" size="xs" className="text-(--foreground-muted)" />
            </>
          )}
          <span className="text-[length:var(--typo-heading)] font-pixel text-(--foreground)">
            {locationName}
          </span>
        </div>
      </div>
    </PixelMotion>
  );
}
