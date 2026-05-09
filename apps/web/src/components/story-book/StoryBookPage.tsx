"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "@/components/world-browser/SourcebookPage";

/**
 * One page in the play-session story book.
 *
 * Composes on top of `SourcebookPage` so the visual language matches
 * the world-pack sourcebook surface — parchment-tinted background,
 * gold pixel border, drop caps, image slots. The header adds the
 * page-number + chapter-style scene title that's specific to the
 * play-session use case (a session-as-book vs a world-as-book).
 *
 * Caller composes the body content using `SourcebookPage.DropCap`,
 * `SourcebookPage.ImageSlot`, raw prose, or any of the existing
 * game-event cards (TestOutcomeCard, ImageCard, etc.).
 */
export interface StoryBookPageProps {
  /** 1-indexed page number shown in the header. */
  pageNumber: number;
  /** Total page count, when known — renders as "Page 7 of 12". */
  totalPages?: number;
  /** Chapter-style scene title shown beneath the page number. */
  sceneTitle?: string;
  /** Where the scene takes place — small tagline under the title. */
  locationName?: string;
  /** Hero scene image rendered above the body. Optional. */
  heroImageUrl?: string;
  /** Caption / atmosphere line under the hero image. Optional. */
  heroCaption?: string;
  /** Page body content. */
  children: React.ReactNode;
  /** Render in two-column book layout (mirrors the world sourcebook). */
  twoColumn?: boolean;
  className?: string;
}

export function StoryBookPage({
  pageNumber,
  totalPages,
  sceneTitle,
  locationName,
  heroImageUrl,
  heroCaption,
  children,
  twoColumn = false,
  className,
}: StoryBookPageProps) {
  const pageLabel = totalPages ? `Page ${pageNumber} of ${totalPages}` : `Page ${pageNumber}`;

  return (
    <SourcebookPage twoColumn={twoColumn} className={cn("relative", className)}>
      {/* Header — page number + scene title bar. Sits above the
          column flow so two-column mode doesn't break it across
          columns. */}
      <header
        className={cn(
          "mb-4 pb-3 border-b-2 border-(--accent)/40",
          // Detach from the column flow when twoColumn is on
          twoColumn && "[column-span:all]"
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-(--accent)/70">
            {pageLabel}
          </p>
          {locationName && (
            <p className="font-pixel text-[length:var(--typo-secondary)] uppercase tracking-wider text-(--foreground-muted) italic">
              {locationName}
            </p>
          )}
        </div>
        {sceneTitle && (
          <h2 className="mt-1 font-pixel text-[length:var(--typo-heading)] text-(--foreground) leading-tight">
            {sceneTitle}
          </h2>
        )}
      </header>

      {heroImageUrl && (
        <SourcebookPage.ImageSlot
          src={heroImageUrl}
          alt={sceneTitle ?? "Scene"}
          position="full"
          caption={heroCaption}
        />
      )}

      {children}
    </SourcebookPage>
  );
}

export default StoryBookPage;
