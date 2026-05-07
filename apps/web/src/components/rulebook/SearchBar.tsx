"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useDebounce } from "@uidotdev/usehooks";
import { Icon } from "@mythxengine/mythx-theme";
import type { Rulebook } from "@mythxengine/rulebook";
import { buildRulebookIndex, searchRulebook } from "@mythxengine/rulebook";
import { cn } from "@/lib/utils";
import { entryHref } from "./href";
import { useRulebookFilter } from "./RulebookFilterContext";

/**
 * SearchBar — full-text search across the rulebook.
 *
 * Lives in the AppBar actions slot. Typing into the input opens a
 * results popover beneath; clicking a result navigates to that entry.
 * Search honors the current audience filter so a Player-mode reader
 * doesn't get GM-only hits unless they switch view.
 *
 *  - Debounced 150ms so typing fast doesn't churn the index.
 *  - ⌘/Ctrl-K focuses the input from anywhere on the page.
 *  - Esc clears the query and blurs the input.
 *  - Pointer-down outside the bar closes the popover (without losing
 *    the typed query — re-focusing reopens it).
 */

export interface SearchBarProps {
  rulebook: Rulebook;
  className?: string;
}

const RESULT_LIMIT = 8;

export function SearchBar({ rulebook, className }: SearchBarProps) {
  const { audience } = useRulebookFilter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const debouncedQuery = useDebounce(query, 150);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const index = useMemo(() => buildRulebookIndex(rulebook), [rulebook]);

  const results = useMemo(() => {
    const trimmed = debouncedQuery.trim();
    if (trimmed.length < 2) return [];
    return searchRulebook(index, trimmed, { audience, limit: RESULT_LIMIT });
  }, [index, debouncedQuery, audience]);

  // ⌘/Ctrl-K to focus the input from anywhere.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Pointer-down outside the bar closes the popover. Click handler on
  // the document is the standard pattern; pointerdown beats click for
  // closing-before-link-navigation.
  useEffect(() => {
    if (!open) return;
    const handler = (e: PointerEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [open]);

  // Gate on `query` (not the debounced version) so Escape-to-clear hides
  // the popover immediately rather than waiting out the debounce window.
  const showResults = open && query.trim().length >= 2;

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div
        className={cn(
          "flex items-stretch border-2 border-(--foreground-muted)/40 bg-(--surface)/40",
          open && "border-(--accent)/60"
        )}
      >
        <div className="flex items-center px-2 text-(--foreground-muted)">
          <Icon name="ui-search" size="xs" aria-hidden />
        </div>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              if (query.length > 0) {
                setQuery("");
              } else {
                setOpen(false);
                inputRef.current?.blur();
              }
            }
          }}
          placeholder="Search rulebook…"
          aria-label="Search rulebook"
          role="combobox"
          aria-expanded={showResults}
          aria-controls={showResults ? listboxId : undefined}
          aria-haspopup="listbox"
          aria-autocomplete="list"
          className={cn(
            "w-48 bg-transparent px-1 py-1 outline-none",
            "font-pixel text-[length:var(--typo-caption)] text-(--foreground)",
            "placeholder:text-(--foreground-muted)",
            "focus:w-64",
            "transition-[width] duration-150"
          )}
        />
        <kbd
          className="hidden items-center px-2 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted) sm:flex"
          aria-hidden
        >
          ⌘K
        </kbd>
      </div>

      {showResults && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Search results"
          className="absolute right-0 top-full z-50 mt-1 w-80 max-w-[80vw] border-2 border-(--accent)/40 bg-(--surface) shadow-lg"
        >
          {results.length === 0 ? (
            <div className="px-3 py-2 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
              No matches for <span className="text-(--foreground)">"{debouncedQuery.trim()}"</span>
              {audience !== "both" && (
                <>
                  {" "}
                  in <span className="text-(--accent)">{audience}</span> view
                </>
              )}
              .
            </div>
          ) : (
            <ul className="max-h-96 overflow-y-auto py-1">
              {results.map(({ location, matchedIn }) => (
                <li key={location.entry.id} role="option" aria-selected={false}>
                  <Link
                    href={entryHref(location.chapter.id, location.entry.id)}
                    onClick={() => {
                      setOpen(false);
                    }}
                    className="block border-l-2 border-transparent px-3 py-1.5 transition-none hover:border-(--accent) hover:bg-(--accent)/10 focus:border-(--accent) focus:bg-(--accent)/10 focus:outline-none"
                  >
                    <div className="flex items-baseline justify-between gap-2 font-pixel text-[length:var(--typo-body)]">
                      <span className="truncate text-(--foreground)">{location.entry.title}</span>
                      <span className="flex-shrink-0 text-[length:var(--typo-caption)] text-(--foreground-muted)">
                        {location.chapter.number}. {location.chapter.title}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
                      {location.entry.summary}
                    </div>
                    {matchedIn.length > 0 && (
                      <div className="mt-0.5 flex gap-1 font-pixel text-[length:var(--typo-caption)] text-(--accent)">
                        {matchedIn.map((field) => (
                          <span key={field}>·{field}</span>
                        ))}
                      </div>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
