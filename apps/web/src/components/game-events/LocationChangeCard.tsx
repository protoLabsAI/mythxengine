"use client";

import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Props for LocationChangeCard component
 */
export interface LocationChangeCardProps {
  /** Display name of the new location */
  locationName: string;
  /** Optional: previous location name (renders as "from X → Y") */
  previousLocationName?: string;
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
  status = "complete",
  className,
}: LocationChangeCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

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
        "my-2 p-4 rounded-none border-2 bg-(--surface) border-(--primary)/50",
        className
      )}
    >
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
    </PixelMotion>
  );
}
