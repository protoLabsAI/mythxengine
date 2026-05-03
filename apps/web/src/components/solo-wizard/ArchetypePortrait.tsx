"use client";

import { useState, useCallback } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { EntityImageEditModal } from "@/components/world-browser/EntityImageEditModal";

interface ArchetypePortraitProps {
  worldId: string;
  archetypeId: string;
  archetypeName: string;
  imageUrl?: string;
  className?: string;
}

/**
 * ArchetypePortrait — solo-wizard archetype thumb with click-to-edit.
 *
 * Renders the archetype's portrait (or a placeholder when missing).
 * Clicking the thumb opens the shared `EntityImageEditModal` so the
 * user can preview a regen / upload before approving — same staged-
 * preview UX the world editor uses, so the previous portrait stays
 * visible until the user accepts the new one.
 *
 * Holds a local copy of `imageUrl` so the thumb can update in place
 * after a successful promote without the parent (ArchetypeSelectionStep)
 * needing to re-fetch the world pack mid-wizard.
 */
export function ArchetypePortrait({
  worldId,
  archetypeId,
  archetypeName,
  imageUrl: initialImageUrl,
  className,
}: ArchetypePortraitProps) {
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [modalOpen, setModalOpen] = useState(false);

  const handleClick = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setModalOpen(true);
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      setModalOpen(true);
    }
  }, []);

  const handleCommit = useCallback(
    (promoted?: { imageUrl: string; mediaId: string; role: string }) => {
      // Promote returned the canonical URL with a cache-buster
      // appended — adopt it directly so the thumb refreshes without
      // a roundtrip.
      if (promoted?.imageUrl) {
        setImageUrl(promoted.imageUrl);
      }
    },
    []
  );

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        aria-label={`Edit portrait — ${archetypeName}`}
        className={cn(
          "relative group w-16 h-16 flex-shrink-0",
          "border-2 border-(--foreground-muted)/20 bg-(--surface-elevated)",
          "overflow-hidden cursor-pointer",
          "hover:border-(--primary) focus-visible:outline-none focus-visible:border-(--primary)",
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
            {/* Hover/focus overlay — same Edit affordance the
                SourcebookPage.ImageSlot uses, so the gesture is
                consistent across the editor and the wizard. */}
            <div
              className={cn(
                "absolute inset-0 flex items-center justify-center",
                "bg-(--background)/75 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                "transition-opacity duration-100 pointer-events-none"
              )}
            >
              <span className="font-pixel text-[7px] uppercase tracking-wider text-(--primary)">
                Edit
              </span>
            </div>
          </>
        ) : (
          /* No image — placeholder with "Add" hint */
          <div className="w-full h-full flex flex-col items-center justify-center gap-1">
            <Icon name="ui-plus" size="xs" className="text-(--foreground-muted)/60" />
            <span className="font-pixel text-[7px] uppercase text-(--foreground-muted)/70">
              Add
            </span>
          </div>
        )}
      </div>

      {/* Shared edit modal — same staged-preview UX as the world editor.
          Only mounted while open so the file input + listeners don't
          stay subscribed across the whole archetype list. */}
      {modalOpen && (
        <EntityImageEditModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          worldId={worldId}
          entityType="archetypes"
          entityId={archetypeId}
          entityName={archetypeName}
          currentImageUrl={imageUrl}
          onCommit={handleCommit}
        />
      )}
    </>
  );
}
