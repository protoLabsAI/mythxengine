"use client";

import Link from "next/link";
import { Icon } from "@mythxengine/mythx-theme";
import type { RulebookIndex } from "@mythxengine/rulebook";
import { quickStartEntries } from "@mythxengine/rulebook";
import { chapterHref, entryHref } from "./href";

/**
 * RulebookHome — the `/rulebook` landing page.
 *
 * Shows the rulebook title, a short orientation, the quick-start
 * entry list (the 5–8 entries marked `surfaceInQuickStart: true`),
 * and the full chapter index. The detailed table-of-contents lives in
 * the side rail (RulebookNav); this center panel is the "open the
 * book" experience.
 */

export interface RulebookHomeProps {
  index: RulebookIndex;
}

export function RulebookHome({ index }: RulebookHomeProps) {
  const quickStart = quickStartEntries(index);
  const { rulebook } = index;

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-6">
      <header className="space-y-2 border-b-2 border-(--foreground-muted)/20 pb-4">
        <h1 className="font-pixel text-[length:var(--typo-heading)] text-(--primary)">
          {rulebook.title}
        </h1>
        <p className="font-pixel text-[length:var(--typo-body)] text-(--foreground)/80">
          The mechanics of MythxEngine, structured the way the engine implements them. Rules drift
          between book and code is a bug — every entry here cites its source file.
        </p>
        <div className="font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
          v{rulebook.version}
        </div>
      </header>

      {quickStart.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-pixel text-[length:var(--typo-subhead)] uppercase tracking-wider text-(--accent)">
            <Icon
              name="ui-zap"
              size="xs"
              aria-hidden
              className="mr-2 inline-flex align-middle text-(--accent)"
            />
            Quick start
          </h2>
          <p className="font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
            The essentials a new player needs first session.
          </p>
          <ol className="space-y-1.5">
            {quickStart.map(({ chapter, entry }) => (
              <li key={entry.id}>
                <Link
                  href={entryHref(chapter.id, entry.id)}
                  className="block border-l-2 border-(--accent)/40 bg-(--surface)/40 px-3 py-2 font-pixel text-[length:var(--typo-body)] transition-none hover:border-(--accent) hover:bg-(--accent)/5"
                >
                  <span className="text-(--foreground)">{entry.title}</span>
                  <span className="ml-2 text-[length:var(--typo-caption)] text-(--foreground-muted)">
                    {chapter.number}. {chapter.title}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-pixel text-[length:var(--typo-subhead)] uppercase tracking-wider text-(--accent)">
          Chapters
        </h2>
        <ol className="space-y-1.5">
          {rulebook.chapters.map((chapter) => {
            const entryCount = chapter.sections.reduce((sum, s) => sum + s.entries.length, 0);
            return (
              <li key={chapter.id}>
                <Link
                  href={chapterHref(chapter.id)}
                  className="flex items-center justify-between gap-3 border-2 border-(--foreground-muted)/30 bg-(--surface)/40 px-3 py-2 font-pixel text-[length:var(--typo-body)] transition-none hover:border-(--accent)/60 hover:bg-(--accent)/5"
                >
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="text-(--accent)">{chapter.number}.</span>
                    <span className="truncate text-(--foreground)">{chapter.title}</span>
                  </span>
                  <span className="flex-shrink-0 text-[length:var(--typo-caption)] text-(--foreground-muted)">
                    {entryCount > 0 ? `${entryCount} entries` : "(in progress)"}
                  </span>
                </Link>
                {chapter.summary && (
                  <p className="mt-1 px-3 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
                    {chapter.summary}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
