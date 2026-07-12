/**
 * Breadcrumb — location trail in a `nav` landmark.
 *
 * APG breadcrumb pattern: `<nav aria-label="Breadcrumb">` wrapping an
 * ordered list; the current page carries `aria-current="page"`;
 * separators are presentational glyphs. When `maxItems` is set and
 * exceeded, the middle collapses into an `…` button that expands the
 * full trail on demand.
 *
 * @example
 * <Breadcrumb
 *   items={[
 *     { label: "Worlds", href: "/worlds" },
 *     { label: "Doomed Seas", href: "/worlds/doomed-seas" },
 *     { label: "The Blazing Sun" },
 *   ]}
 * />
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export interface BreadcrumbItem {
  label: React.ReactNode;
  /** Renders as a link. */
  href?: string;
  /** Renders as a button (ignored when `href` is set). */
  onClick?: () => void;
}

export interface BreadcrumbProps extends React.HTMLAttributes<HTMLElement> {
  items: BreadcrumbItem[];
  /** Separator glyph between items. Default `▸`. */
  separator?: React.ReactNode;
  /**
   * Collapse the middle into an `…` expander when there are more items
   * than this. Keeps the first item and the last `maxItems - 2` items
   * visible. Omit to never collapse.
   */
  maxItems?: number;
  /** Pixel-font trail. Default false. */
  pixelFont?: boolean;
}

const itemClass = [
  "text-[var(--foreground-muted)]",
  "hover:text-[var(--foreground)] hover:underline underline-offset-4",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
].join(" ");

export function Breadcrumb({
  items,
  separator = "▸",
  maxItems,
  pixelFont = false,
  className,
  ...props
}: BreadcrumbProps) {
  const [expanded, setExpanded] = React.useState(false);

  const collapsed = !expanded && maxItems !== undefined && maxItems >= 3 && items.length > maxItems;

  type Entry = { kind: "item"; item: BreadcrumbItem; isLast: boolean } | { kind: "ellipsis" };

  const entries: Entry[] = collapsed
    ? [
        { kind: "item", item: items[0], isLast: false },
        { kind: "ellipsis" },
        ...items
          .slice(items.length - (maxItems - 2))
          .map((item, i, tail): Entry => ({ kind: "item", item, isLast: i === tail.length - 1 })),
      ]
    : items.map((item, i): Entry => ({ kind: "item", item, isLast: i === items.length - 1 }));

  return (
    <nav aria-label="Breadcrumb" className={cn(pixelFont && "font-pixel", className)} {...props}>
      <ol className="flex flex-wrap items-center gap-2 text-[length:var(--typo-body,14px)]">
        {entries.map((entry, i) => (
          <li key={i} className="flex items-center gap-2">
            {i > 0 && (
              <span aria-hidden className="select-none text-[var(--foreground-muted)]">
                {separator}
              </span>
            )}
            {entry.kind === "ellipsis" ? (
              <button
                type="button"
                aria-label="Show all breadcrumbs"
                onClick={() => setExpanded(true)}
                className={cn("px-1", itemClass)}
              >
                …
              </button>
            ) : entry.isLast ? (
              <span aria-current="page" className="font-medium text-[var(--foreground)]">
                {entry.item.label}
              </span>
            ) : entry.item.href !== undefined ? (
              <a href={entry.item.href} className={itemClass} onClick={entry.item.onClick}>
                {entry.item.label}
              </a>
            ) : entry.item.onClick ? (
              <button type="button" onClick={entry.item.onClick} className={itemClass}>
                {entry.item.label}
              </button>
            ) : (
              <span className="text-[var(--foreground-muted)]">{entry.item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
