// Ported from protoLabsAI/protoAgent apps/web/src/chat/streamFollow.ts (MIT License, Copyright (c) protoLabs)

/**
 * Stick-to-bottom follower for the frame chat log (#1291).
 *
 * Following is dropped only by the USER moving the view up: an upward scroll
 * within a moment of a wheel, touch, keyboard or pointer gesture (or a scroll
 * marked via `markUserScroll`). A scroll event lands a frame after the scroll
 * that caused it, so re-deriving "pinned" from every event's distance to the
 * bottom would unpin whenever content grew in between. Layout can move
 * scrollTop up on its own too (browser scroll anchoring when content above the
 * viewport shrinks); while pinned that is caught up to the bottom instead of
 * read as intent. Reaching the bottom re-pins, and so does bumping `signal`.
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Within this many px of the bottom counts as "at the bottom". */
export const PIN_THRESHOLD = 32;

/** How long after an input gesture a scroll still counts as the user's. */
export const USER_SCROLL_WINDOW_MS = 800;

const lastUserScroll = new WeakMap<HTMLElement, number>();

/** Mark the next scroll of `el` as the user's own — for code that scrolls on
 *  their behalf (restoring a remembered position), so the follower lets go
 *  instead of snapping back. */
export function markUserScroll(el: HTMLElement): void {
  lastUserScroll.set(el, performance.now());
}

/** The slice of a scroll container the follower reads and writes. */
export type ScrollBox = {
  scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
};

export type StreamFollower = {
  readonly pinned: boolean;
  /** Content or viewport resized: stay at the bottom when pinned. */
  follow(): void;
  /** A scroll event. Unpins only on a user's upward move that leaves the bottom. */
  onScroll(): void;
  /** Re-pin and land at the bottom (a submit, or the jump button). */
  pin(scrollTo?: (top: number) => void): void;
};

export function createStreamFollower(
  box: ScrollBox,
  onPinnedChange: (pinned: boolean) => void,
  /** Is the user scrolling right now (a gesture just landed)? */
  userScrolling: () => boolean = () => true
): StreamFollower {
  let pinned = true;
  let lastTop = box.scrollTop;
  const setPinned = (next: boolean): void => {
    if (next === pinned) return;
    pinned = next;
    onPinnedChange(next);
  };
  const toBottom = (): void => {
    box.scrollTop = box.scrollHeight;
    lastTop = box.scrollTop; // the clamped value — what the coming scroll event will report
  };
  return {
    get pinned() {
      return pinned;
    },
    follow() {
      if (pinned) toBottom();
    },
    onScroll() {
      const top = box.scrollTop;
      if (box.scrollHeight - top - box.clientHeight < PIN_THRESHOLD) setPinned(true);
      else if (top < lastTop - 1) {
        if (userScrolling()) setPinned(false);
        else if (pinned) {
          toBottom(); // layout (scroll anchoring) moved us, not the user — keep following
          return;
        }
      }
      lastTop = top;
    },
    pin(scrollTo) {
      setPinned(true);
      if (scrollTo) {
        // Animated: the in-flight scroll only ever moves down, so it can't
        // unpin; growth during it is followed instantly by `follow`.
        lastTop = box.scrollTop;
        scrollTo(box.scrollHeight);
      } else {
        toBottom();
      }
    },
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

const SCROLL_KEYS = /^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown| )$/;

export interface UseStickToBottomOptions {
  /** The scroll container. */
  scrollRef: RefObject<HTMLElement | null>;
  /** The content column inside it — observed for growth. */
  contentRef: RefObject<HTMLElement | null>;
  /** Any value; each change re-pins and jumps to the bottom (a submit). */
  signal?: unknown;
}

export interface StickToBottom {
  /** Whether the log is following new content. */
  pinned: boolean;
  /** Re-pin and scroll to the bottom (smooth unless reduced motion is set). */
  jump: () => void;
}

export function useStickToBottom({
  scrollRef,
  contentRef,
  signal,
}: UseStickToBottomOptions): StickToBottom {
  const [pinned, setPinned] = useState(true);
  const followerRef = useRef<StreamFollower | null>(null);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    // While pinned, browser scroll anchoring is off: when content above the
    // viewport SHRINKS, anchoring moves scrollTop UP to hold the anchor, which
    // reads exactly like the user scrolling away. Unpinned (reading back),
    // anchoring stays on so the reader's place holds.
    const anchor = (isPinned: boolean): void => {
      scroller.style.overflowAnchor = isPinned ? "none" : "";
    };
    let pointerDown = false;
    const userScrolling = (): boolean =>
      pointerDown ||
      performance.now() - (lastUserScroll.get(scroller) ?? -Infinity) < USER_SCROLL_WINDOW_MS;
    const follower = createStreamFollower(
      scroller,
      (next) => {
        anchor(next);
        setPinned(next);
      },
      userScrolling
    );
    anchor(true);
    followerRef.current = follower;
    follower.pin(); // land at the bottom on mount

    const onScroll = (): void => follower.onScroll();
    const mark = (): void => markUserScroll(scroller);
    // A wheel only marks intent; the scroll it causes (if any) does the
    // unpinning — a wheel over a nested scroller shouldn't unpin the log.
    const onPointerDown = (): void => {
      pointerDown = true;
      mark();
    };
    // A scrollbar drag holds the pointer for as long as it likes; count all of it.
    const onPointerUp = (): void => {
      if (!pointerDown) return;
      pointerDown = false;
      mark();
    };
    // Keyboard scrolling also lands here from a focused body.
    const onDocKey = (e: KeyboardEvent): void => {
      if (SCROLL_KEYS.test(e.key)) mark();
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("wheel", mark, { passive: true });
    scroller.addEventListener("touchmove", mark, { passive: true });
    scroller.addEventListener("keydown", mark);
    scroller.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onDocKey);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    // The content (streamed narration, cards) AND the viewport (the input
    // growing, the window resizing) — either can open a gap at the bottom.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => follower.follow()) : null;
    ro?.observe(content);
    ro?.observe(scroller);
    return () => {
      ro?.disconnect();
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("wheel", mark);
      scroller.removeEventListener("touchmove", mark);
      scroller.removeEventListener("keydown", mark);
      scroller.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onDocKey);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      followerRef.current = null;
      anchor(false);
    };
  }, [scrollRef, contentRef]);

  const firstSignal = useRef(true);
  useLayoutEffect(() => {
    if (firstSignal.current) {
      firstSignal.current = false;
      return;
    }
    followerRef.current?.pin();
  }, [signal]);

  const jump = useCallback(() => {
    const el = scrollRef.current;
    const follower = followerRef.current;
    if (!follower) return;
    if (el && !prefersReducedMotion() && typeof el.scrollTo === "function") {
      follower.pin((top) => el.scrollTo({ top, behavior: "smooth" }));
    } else {
      follower.pin();
    }
  }, [scrollRef]);

  return { pinned, jump };
}
