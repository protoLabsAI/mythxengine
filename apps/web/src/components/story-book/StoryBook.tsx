"use client";

import * as React from "react";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Windowed book reader that swaps one `<StoryBookPage>` at a time
 * with slide-left/right transitions.
 *
 * The page itself is user-scrollable (the body of `StoryBookPage`
 * overflows the window's content area); slide-left/right is purely
 * for page-turn navigation. When a new page lands while the user is
 * still reading an earlier one — common during streaming — the
 * `nextPageReady` pill appears at the bottom right rather than
 * yanking them forward.
 *
 * The component is data-shape-agnostic: pass already-rendered pages
 * (typically `<StoryBookPage>` instances) as `pages`. Storybook /
 * fixtures wire mock pages directly; the production wiring will map
 * server-side acts onto pages.
 */
export interface StoryBookProps {
  /** Already-rendered page nodes (one per StoryBookPage). */
  pages: React.ReactNode[];
  /** 0-indexed current page. */
  currentPageIndex: number;
  /** Called when the user navigates with prev/next or jump-to-end. */
  onPageChange: (index: number) => void;
  /**
   * Set when streaming has appended a new page beyond
   * `pages.length - 1` while the user is reading an earlier one.
   * Surfaces the "next page ready" affordance.
   */
  nextPageReady?: boolean;
  /** Optional share handler — Storybook stubs this to a copy-to-clipboard. */
  onShare?: () => void;
  className?: string;
}

const SLIDE_TRANSITION: Transition = {
  type: "tween",
  ease: [0.33, 1, 0.68, 1],
  duration: 0.32,
};

export function StoryBook({
  pages,
  currentPageIndex,
  onPageChange,
  nextPageReady,
  onShare,
  className,
}: StoryBookProps) {
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const total = pages.length;
  const safeIndex = Math.max(0, Math.min(currentPageIndex, total - 1));
  const atFirst = safeIndex === 0;
  const atLast = safeIndex === total - 1;

  const goTo = React.useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, total - 1));
      if (clamped === safeIndex) return;
      setDirection(clamped > safeIndex ? 1 : -1);
      onPageChange(clamped);
    },
    [onPageChange, safeIndex, total]
  );

  const goPrev = React.useCallback(() => goTo(safeIndex - 1), [goTo, safeIndex]);
  const goNext = React.useCallback(() => goTo(safeIndex + 1), [goTo, safeIndex]);

  // Keyboard navigation — left/right arrows turn pages when the
  // book has focus. Scoped to the book container so it doesn't
  // hijack arrows in chat input or other parts of the app, and
  // gated on:
  //   - no modifier (Cmd/Ctrl/Alt+arrow are OS line/word shortcuts)
  //   - target is not an editable surface (caret-movement in
  //     inputs/textareas/contentEditable/textbox-role elements
  //     should reach the field, not turn the page)
  const handleKey = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable ||
          target.getAttribute("role") === "textbox"
        ) {
          return;
        }
      }

      e.preventDefault();
      if (e.key === "ArrowLeft") goPrev();
      else goNext();
    },
    [goPrev, goNext]
  );

  if (total === 0) {
    return (
      <div
        className={cn(
          "h-full flex items-center justify-center font-pixel text-(--foreground-muted) text-[length:var(--typo-body)]",
          className
        )}
      >
        No pages yet.
      </div>
    );
  }

  return (
    <div
      // `relative` anchors the absolutely-positioned "Next page
      // ready" pill (rendered below) to the book root rather than
      // walking up the DOM to whatever positioned ancestor exists.
      className={cn("relative h-full flex flex-col", className)}
      tabIndex={0}
      onKeyDown={handleKey}
      role="region"
      aria-label="Story book"
    >
      {/* Page window — slide transitions live inside this overflow
          container so a leaving page doesn't paint outside the
          frame during animation. */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <AnimatePresence initial={false} custom={direction} mode="wait">
          <motion.div
            key={safeIndex}
            custom={direction}
            initial={{ x: direction === 1 ? "100%" : "-100%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: direction === 1 ? "-100%" : "100%", opacity: 0 }}
            transition={SLIDE_TRANSITION}
            className="absolute inset-0 overflow-y-auto"
          >
            {pages[safeIndex]}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom chrome — prev / page indicator / next, plus
          optional share. Pinned so it survives whatever scroll the
          inner page does. */}
      <nav
        className={cn(
          "shrink-0 flex items-center justify-between gap-3 px-4 py-2",
          "border-t-2 border-(--accent)/40 bg-(--surface)"
        )}
        aria-label="Story book navigation"
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={atFirst}
          className={cn(
            "font-pixel text-[length:var(--typo-label)] uppercase tracking-wider px-3 py-1",
            "border-2 border-(--accent)/40",
            "disabled:opacity-30 disabled:cursor-not-allowed",
            "hover:bg-(--surface-elevated) hover:border-(--accent)"
          )}
          aria-label="Previous page"
        >
          <span className="inline-flex items-center gap-2">
            <Icon name="ui-arrow-left" size="xs" aria-hidden />
            Prev
          </span>
        </button>

        <span className="font-pixel text-[length:var(--typo-body)] text-(--foreground-muted)">
          Page <span className="text-(--foreground)">{safeIndex + 1}</span>
          <span className="text-(--foreground-muted)/60"> / </span>
          <span className="text-(--foreground)">{total}</span>
        </span>

        <div className="flex items-center gap-2">
          {onShare && (
            <button
              type="button"
              onClick={onShare}
              className={cn(
                "font-pixel text-[length:var(--typo-label)] uppercase tracking-wider px-3 py-1",
                "border-2 border-(--foreground-muted)/30",
                "hover:bg-(--surface-elevated) hover:border-(--foreground-muted)/60"
              )}
              aria-label="Share this page"
            >
              Share
            </button>
          )}

          <button
            type="button"
            onClick={goNext}
            disabled={atLast}
            className={cn(
              "font-pixel text-[length:var(--typo-label)] uppercase tracking-wider px-3 py-1",
              "border-2 border-(--accent)/40",
              "disabled:opacity-30 disabled:cursor-not-allowed",
              "hover:bg-(--surface-elevated) hover:border-(--accent)"
            )}
            aria-label="Next page"
          >
            <span className="inline-flex items-center gap-2">
              Next
              <Icon name="ui-arrow-right" size="xs" aria-hidden />
            </span>
          </button>
        </div>
      </nav>

      {/* "Next page ready" pill — appears when streaming creates a
          new page while the user is reading an earlier one. Anchored
          bottom-right above the nav so it's noticeable without
          forcing a page jump. */}
      <AnimatePresence>
        {nextPageReady && !atLast && (
          <motion.button
            type="button"
            onClick={() => goTo(total - 1)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2 }}
            className={cn(
              "absolute bottom-16 right-4 z-10",
              "font-pixel text-[length:var(--typo-label)] uppercase tracking-wider px-3 py-2",
              "bg-(--accent) text-(--accent-foreground)",
              "border-2 border-(--accent) shadow-[2px_2px_0_#000]",
              "hover:opacity-90"
            )}
          >
            Next page ready →
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export default StoryBook;
