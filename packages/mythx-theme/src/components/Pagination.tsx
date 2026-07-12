/**
 * Pagination — page controls in a `nav` landmark.
 *
 * Page buttons with sibling/boundary ellipsis ranges, prev/next arrows,
 * and `aria-current="page"` on the active page. The `compact` variant
 * collapses to `PAGE X/Y` between prev/next for tight HUD rows.
 *
 * @example
 * <Pagination page={4} count={12} onPageChange={setPage} />
 * <Pagination page={4} count={12} onPageChange={setPage} compact />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export type PaginationEntry = number | "ellipsis";

/**
 * Compute the visible page range: `boundaryCount` pages at each edge,
 * `siblingCount` pages around the current page, `"ellipsis"` where pages
 * are elided. Exported for consumers building custom pagination surfaces.
 */
export function paginationRange(
  page: number,
  count: number,
  siblingCount = 1,
  boundaryCount = 1
): PaginationEntry[] {
  if (count <= 0) return [];

  const range = (start: number, end: number) =>
    Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);

  const totalVisible = boundaryCount * 2 + siblingCount * 2 + 3;
  if (count <= totalVisible) return range(1, count);

  const startPages = range(1, boundaryCount);
  const endPages = range(count - boundaryCount + 1, count);

  const siblingStart = Math.max(
    Math.min(page - siblingCount, count - boundaryCount - siblingCount * 2 - 1),
    boundaryCount + 2
  );
  const siblingEnd = Math.min(
    Math.max(page + siblingCount, boundaryCount + siblingCount * 2 + 2),
    count - boundaryCount - 1
  );

  return [
    ...startPages,
    ...(siblingStart > boundaryCount + 2 ? (["ellipsis"] as const) : [boundaryCount + 1]),
    ...range(siblingStart, siblingEnd),
    ...(siblingEnd < count - boundaryCount - 1 ? (["ellipsis"] as const) : [count - boundaryCount]),
    ...endPages,
  ];
}

export interface PaginationProps extends React.HTMLAttributes<HTMLElement> {
  /** Current page (1-based). */
  page: number;
  /** Total number of pages. */
  count: number;
  /** Called with the requested page. */
  onPageChange?: (page: number) => void;
  /** Pages shown on each side of the current page. Default 1. */
  siblingCount?: number;
  /** Pages pinned at each edge. Default 1. */
  boundaryCount?: number;
  /** Compact variant: `PAGE X/Y` between prev/next only. */
  compact?: boolean;
  /** Disable every control. */
  disabled?: boolean;
  /** Pixel-font controls. Default true (it's a retro pager). */
  pixelFont?: boolean;
}

const controlClass = [
  "inline-flex min-w-8 items-center justify-center px-2 py-1",
  "rounded-none border-pixel border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]",
  "bg-[var(--surface)] text-[var(--foreground)]",
  "text-[length:var(--typo-label,11px)]",
  "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
  "hover:border-[var(--primary)] hover:text-[var(--primary)]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
  "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)] disabled:hover:text-[var(--foreground)]",
].join(" ");

const currentClass = [
  "border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
  "text-[var(--primary)] font-bold",
].join(" ");

export function Pagination({
  page,
  count,
  onPageChange,
  siblingCount = 1,
  boundaryCount = 1,
  compact = false,
  disabled = false,
  pixelFont = true,
  className,
  ...props
}: PaginationProps) {
  const goTo = (next: number) => {
    if (disabled) return;
    const clamped = Math.max(1, Math.min(count, next));
    if (clamped !== page) onPageChange?.(clamped);
  };

  const prevNext = (direction: -1 | 1) => (
    <button
      type="button"
      aria-label={direction === -1 ? "Previous page" : "Next page"}
      disabled={disabled || (direction === -1 ? page <= 1 : page >= count)}
      onClick={() => goTo(page + direction)}
      className={controlClass}
    >
      <span aria-hidden>{direction === -1 ? "◂" : "▸"}</span>
    </button>
  );

  return (
    <nav aria-label="Pagination" className={cn(pixelFont && "font-pixel", className)} {...props}>
      <ul className="flex flex-wrap items-center gap-1">
        <li>{prevNext(-1)}</li>
        {compact ? (
          <li>
            <span
              aria-current="page"
              className="px-2 text-[length:var(--typo-label,11px)] text-[var(--foreground)] uppercase tracking-wider"
            >
              Page {page}/{count}
            </span>
          </li>
        ) : (
          paginationRange(page, count, siblingCount, boundaryCount).map((entry, i) => (
            <li key={i}>
              {entry === "ellipsis" ? (
                <span
                  aria-hidden
                  className="inline-flex min-w-8 select-none items-center justify-center px-1 text-[var(--foreground-muted)]"
                >
                  …
                </span>
              ) : (
                <button
                  type="button"
                  aria-label={`Go to page ${entry}`}
                  aria-current={entry === page ? "page" : undefined}
                  disabled={disabled}
                  onClick={() => goTo(entry)}
                  className={cn(controlClass, entry === page && currentClass)}
                >
                  {entry}
                </button>
              )}
            </li>
          ))
        )}
        <li>{prevNext(1)}</li>
      </ul>
    </nav>
  );
}
