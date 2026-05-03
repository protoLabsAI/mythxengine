"use client";

/**
 * AppBar — shared breadcrumb + actions bar.
 *
 * Replaces the inline `<nav> + <Link> + <Icon>` patterns rolled in
 * WorldClient, GeneratePageClient, ImageGenClient, etc. A single
 * component so every route's top bar has the same height, spacing,
 * link style, and chevron separator.
 *
 * The bar is meant to live as the FIRST child of `AppShell`'s
 * content slot. It's `flex-shrink-0` so the route's main view fills
 * the remaining viewport without negotiating for height.
 *
 * @example
 * ```tsx
 * <AppShell>
 *   <AppBar
 *     breadcrumbs={[
 *       { label: "Home", href: "/" },
 *       { label: "Worlds", href: "/worlds" },
 *       { label: world.name },
 *     ]}
 *     actions={
 *       <PixelButton onClick={onStart}>Start Session</PixelButton>
 *     }
 *   />
 *   <WorldBrowser ... />
 * </AppShell>
 * ```
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

export interface BreadcrumbSegment {
  /** Segment display label. */
  label: string;
  /**
   * Optional href. The last segment usually omits this — it's the
   * current page and shouldn't link to itself. Earlier segments
   * become clickable links back to their levels.
   */
  href?: string;
}

export interface AppBarProps {
  /**
   * Breadcrumb chain rendered left-to-right with chevron separators.
   * The last segment is rendered as plain text (current page); all
   * earlier segments with an `href` become links. Pass `[]` to omit
   * the breadcrumb entirely.
   */
  breadcrumbs: BreadcrumbSegment[];
  /**
   * Right-side action slot — buttons, dropdowns, status indicators.
   * Multiple children are gap-spaced; pass a flex fragment if you
   * need custom spacing.
   */
  actions?: ReactNode;
  /** Additional classes on the bar element. */
  className?: string;
}

export function AppBar({ breadcrumbs, actions, className }: AppBarProps) {
  return (
    <header
      className={cn(
        "flex flex-shrink-0 items-center justify-between gap-3 px-3 py-2",
        "border-b-2 border-(--foreground-muted)/20 bg-(--surface)",
        className
      )}
    >
      <Breadcrumb segments={breadcrumbs} />
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

function Breadcrumb({ segments }: { segments: BreadcrumbSegment[] }) {
  if (segments.length === 0) return <span />;
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 items-center gap-1.5 font-pixel text-[length:var(--typo-body)]"
    >
      {segments.map((seg, i) => {
        const isLast = i === segments.length - 1;
        return (
          <span key={i} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && (
              <Icon
                name="ui-chevron-right"
                size="xs"
                className="flex-shrink-0 text-(--foreground-muted)/50"
                aria-hidden
              />
            )}
            {isLast || !seg.href ? (
              <span
                className={cn(
                  "truncate",
                  isLast ? "text-(--foreground)" : "text-(--foreground-muted)"
                )}
                aria-current={isLast ? "page" : undefined}
              >
                {seg.label}
              </span>
            ) : (
              <Link
                href={seg.href}
                className="truncate text-(--foreground-muted) transition-none hover:text-(--primary) focus:outline-none focus:ring-1 focus:ring-(--primary)/40"
              >
                {seg.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export default AppBar;
