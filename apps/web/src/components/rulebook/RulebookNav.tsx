"use client";

import Link from "next/link";
import { Icon } from "@mythxengine/mythx-theme";
import type { Chapter, Rulebook } from "@mythxengine/rulebook";
import { cn } from "@/lib/utils";
import { chapterHref, entryHref } from "./href";

/**
 * RulebookNav — left-rail table of contents.
 *
 * Renders the full chapter tree; the entry of the current page (if
 * any) is highlighted, and its parent chapter is rendered expanded.
 * All other chapters render collapsed (title + count) so the rail
 * stays scannable on long rulebooks.
 *
 * Server-component-friendly: no state. The "open" chapter is always
 * the one matching `currentChapterId`.
 */

export interface RulebookNavProps {
  rulebook: Rulebook;
  /** Currently active chapter id, if on a chapter or entry page. */
  currentChapterId?: string;
  /** Currently active entry id, if on an entry page. */
  currentEntryId?: string;
  className?: string;
}

export function RulebookNav({
  rulebook,
  currentChapterId,
  currentEntryId,
  className,
}: RulebookNavProps) {
  return (
    <nav
      aria-label="Rulebook navigation"
      className={cn(
        "h-full overflow-y-auto border-r-2 border-(--foreground-muted)/20 bg-(--surface)/40 p-3",
        className
      )}
    >
      <ol className="space-y-1 font-pixel text-[length:var(--typo-body)]">
        {rulebook.chapters.map((chapter) => (
          <ChapterNode
            key={chapter.id}
            chapter={chapter}
            isOpen={chapter.id === currentChapterId}
            currentEntryId={currentEntryId}
          />
        ))}
      </ol>
    </nav>
  );
}

function ChapterNode({
  chapter,
  isOpen,
  currentEntryId,
}: {
  chapter: Chapter;
  isOpen: boolean;
  currentEntryId?: string;
}) {
  const totalEntries = chapter.sections.reduce((sum, section) => sum + section.entries.length, 0);

  return (
    <li>
      <Link
        href={chapterHref(chapter.id)}
        className={cn(
          "flex items-center justify-between gap-2 px-2 py-1.5 transition-none",
          "hover:bg-(--accent)/10 focus:outline-none focus:ring-1 focus:ring-(--accent)/50",
          isOpen ? "bg-(--accent)/5 text-(--foreground)" : "text-(--foreground-muted)"
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon name={isOpen ? "ui-chevron-down" : "ui-chevron-right"} size="xs" aria-hidden />
          <span className="truncate">
            <span className="text-(--accent)">{chapter.number}.</span> {chapter.title}
          </span>
        </span>
        <span className="flex-shrink-0 text-[length:var(--typo-caption)] text-(--foreground-muted)">
          {totalEntries}
        </span>
      </Link>

      {isOpen && totalEntries > 0 && (
        <ol className="ml-4 mt-1 space-y-0.5 border-l border-(--foreground-muted)/20 pl-2">
          {chapter.sections.map((section) => (
            <li key={section.id} className="space-y-0.5">
              {section.title !== chapter.title && (
                <div className="px-2 py-1 text-[length:var(--typo-caption)] uppercase tracking-wider text-(--foreground-muted)/70">
                  {section.title}
                </div>
              )}
              {section.entries.map((entry) => (
                <Link
                  key={entry.id}
                  href={entryHref(chapter.id, entry.id)}
                  className={cn(
                    "block truncate px-2 py-1 transition-none",
                    "hover:bg-(--accent)/10 focus:outline-none focus:ring-1 focus:ring-(--accent)/50",
                    entry.id === currentEntryId
                      ? "border-l-2 border-(--accent) bg-(--accent)/15 pl-1.5 text-(--accent)"
                      : "text-(--foreground)/80"
                  )}
                  aria-current={entry.id === currentEntryId ? "page" : undefined}
                >
                  {entry.title}
                </Link>
              ))}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
