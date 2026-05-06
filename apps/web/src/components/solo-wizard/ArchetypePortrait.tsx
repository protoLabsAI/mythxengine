"use client";

import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

interface ArchetypePortraitProps {
  archetypeName: string;
  imageUrl?: string;
  className?: string;
}

/**
 * ArchetypePortrait — solo-wizard archetype thumb (display-only).
 *
 * Renders the archetype's portrait, or a passive placeholder when none
 * is set. Image generation / upload from this surface was removed:
 * portraits ship with the world pack and are managed in the world
 * editor, not during character selection. The component is now a thin
 * presentational wrapper — no modal, no click handler, no edit affordance.
 */
export function ArchetypePortrait({ archetypeName, imageUrl, className }: ArchetypePortraitProps) {
  return (
    <div
      aria-hidden={!imageUrl}
      className={cn(
        "relative w-16 h-16 flex-shrink-0",
        "border-2 border-(--foreground-muted)/20 bg-(--surface-elevated)",
        "overflow-hidden",
        className
      )}
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt={archetypeName}
          className="w-full h-full object-cover"
          style={{ imageRendering: "pixelated" }}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <Icon name="ui-user" size="sm" className="text-(--foreground-muted)/40" />
        </div>
      )}
    </div>
  );
}
