/**
 * TypewriterText / useTypewriter — character-reveal for narration and
 * dialogue beats.
 *
 * Ported from `apps/web/src/components/frame/useTypewriter.ts` (frame-loop
 * play surface). Click-to-skip via the returned `skip` (the component wires
 * it to click by default); honors `prefers-reduced-motion` by revealing
 * instantly. Framer-free: the reveal is a plain interval, the cursor blinks
 * via the `animate-pixel-blink` utility keyframe.
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { useReducedMotion } from "../motion/hooks/useReducedMotion.js";

export interface UseTypewriterResult {
  /** The currently revealed slice of the text. */
  visible: string;
  /** True once the full text is revealed. */
  done: boolean;
  /** Reveal the full text immediately (click-to-skip). */
  skip: () => void;
}

/**
 * Reveal `text` a few characters at a time (24ms tick). Returns the visible
 * slice, a `done` flag, and a `skip` callback. Disabled or reduced-motion
 * renders reveal the full text immediately.
 */
export function useTypewriter(text: string, charsPerTick = 3, enabled = true): UseTypewriterResult {
  const reduced = useReducedMotion();
  const [count, setCount] = React.useState(enabled && !reduced ? 0 : text.length);

  React.useEffect(() => {
    if (!enabled || reduced) {
      setCount(text.length);
      return;
    }
    setCount(0);
    const id = setInterval(() => {
      setCount((c) => {
        if (c >= text.length) {
          clearInterval(id);
          return c;
        }
        return c + charsPerTick;
      });
    }, 24);
    return () => clearInterval(id);
  }, [text, charsPerTick, enabled, reduced]);

  const done = count >= text.length;
  return {
    visible: text.slice(0, count),
    done,
    skip: React.useCallback(() => setCount(text.length), [text.length]),
  };
}

export interface TypewriterTextProps extends Omit<React.HTMLAttributes<HTMLElement>, "children"> {
  /** The full text to reveal. */
  text: string;
  /** Characters revealed per 24ms tick. Default 3. */
  charsPerTick?: number;
  /** When false, render the full text immediately. Default true. */
  enabled?: boolean;
  /** Show a blinking cursor glyph while typing. Default true. */
  cursor?: boolean;
  /** Cursor glyph. Default `▌`. */
  cursorGlyph?: string;
  /** Keep the cursor blinking after the reveal completes. Default false. */
  persistCursor?: boolean;
  /** Clicking the element skips to the full text. Default true. */
  skipOnClick?: boolean;
  /** Fired once when the full text has been revealed (including instant reveals). */
  onDone?: () => void;
  /** Element to render. Default `span`. */
  as?: "span" | "p" | "div";
}

/**
 * TypewriterText — wraps {@link useTypewriter} with a blinking cursor glyph,
 * click-to-skip, and an `onDone` callback.
 *
 * Screen readers always get the full text (visually-hidden copy); the
 * animated slice is `aria-hidden`.
 *
 * @example
 * <TypewriterText text={narration} onDone={() => setRevealed(true)} />
 */
export function TypewriterText({
  text,
  charsPerTick = 3,
  enabled = true,
  cursor = true,
  cursorGlyph = "▌",
  persistCursor = false,
  skipOnClick = true,
  onDone,
  as: Element = "span",
  className,
  onClick,
  ...props
}: TypewriterTextProps) {
  const { visible, done, skip } = useTypewriter(text, charsPerTick, enabled);

  // Fire onDone exactly once per text value (including instant reveals).
  const doneFiredFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (done && doneFiredFor.current !== text) {
      doneFiredFor.current = text;
      onDone?.();
    }
  }, [done, text, onDone]);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    if (skipOnClick && !done) skip();
    onClick?.(event);
  };

  const showCursor = cursor && (!done || persistCursor);

  return (
    <Element
      className={cn(skipOnClick && !done && "cursor-pointer", className)}
      onClick={handleClick}
      {...props}
    >
      <span aria-hidden="true">{visible}</span>
      {showCursor && (
        <span aria-hidden="true" className="animate-pixel-blink select-none">
          {cursorGlyph}
        </span>
      )}
      <span className="sr-only">{text}</span>
    </Element>
  );
}
