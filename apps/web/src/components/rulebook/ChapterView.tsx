"use client";

import Link from "next/link";
import type { Chapter } from "@mythxengine/rulebook";
import { entryHref } from "./href";

/**
 * ChapterView — the `/rulebook/[chapterId]` middle landing page.
 *
 * Lists every section + entry in the chapter. Each entry shows its
 * one-line summary so a reader can scan the chapter at-a-glance and
 * jump straight to the relevant rule.
 */

export interface ChapterViewProps {
  chapter: Chapter;
}

export function ChapterView({ chapter }: ChapterViewProps) {
  const entryCount = chapter.sections.reduce((sum, s) => sum + s.entries.length, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="space-y-2 border-b-2 border-(--foreground-muted)/20 pb-4">
        <div className="font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--foreground-muted)">
          Chapter {chapter.number}
        </div>
        <h1 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground)">
          {chapter.title}
        </h1>
        {chapter.summary && (
          <p className="font-pixel text-[length:var(--typo-body)] leading-relaxed text-(--foreground)/80">
            {chapter.summary}
          </p>
        )}
      </header>

      {entryCount === 0 ? (
        <p className="font-pixel text-[length:var(--typo-body)] italic text-(--foreground-muted)">
          This chapter's content is still being authored. The structure is in place; entries will
          land here as the rulebook is filled in.
        </p>
      ) : (
        <div className="space-y-6">
          {chapter.sections.map((section) => (
            <section key={section.id} className="space-y-2">
              {section.title !== chapter.title && (
                <h2 className="font-pixel text-[length:var(--typo-subhead)] uppercase tracking-wider text-(--accent)">
                  {section.title}
                </h2>
              )}
              {section.summary && (
                <p className="font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
                  {section.summary}
                </p>
              )}
              <ul className="space-y-1.5">
                {section.entries.map((entry) => (
                  <li key={entry.id}>
                    <Link
                      href={entryHref(chapter.id, entry.id)}
                      className="block border-l-2 border-(--foreground-muted)/30 bg-(--surface)/40 px-3 py-2 transition-none hover:border-(--accent) hover:bg-(--accent)/5"
                    >
                      <div className="font-pixel text-[length:var(--typo-body)] text-(--foreground)">
                        {entry.title}
                      </div>
                      <div className="mt-0.5 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
                        {entry.summary}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
