"use client";

import React from "react";

/**
 * Accumulated text whose React state commits at most once per animation
 * frame (#1291 S5). Narration deltas arrive far faster than the screen
 * paints; appending into a ref and committing on the next
 * `requestAnimationFrame` keeps the reveal smooth without re-rendering the
 * page per delta.
 *
 * - `append(delta)` grows the accumulator and schedules one commit.
 * - `flush()` commits the accumulator now (stream end) so the final text is
 *   never lost to a frame that has not fired yet.
 * - `reset(value)` drops any pending frame and commits `value` at once.
 * - `current()` reads the accumulator, ahead of the committed `text`.
 *
 * A pending frame is cancelled on unmount.
 */
export interface RafText {
  text: string;
  append: (delta: string) => void;
  flush: () => void;
  reset: (value?: string) => void;
  current: () => string;
}

export function useRafText(initial = ""): RafText {
  const [text, setText] = React.useState(initial);
  const valueRef = React.useRef(initial);
  const frameRef = React.useRef<number | null>(null);

  const cancel = React.useCallback(() => {
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const flush = React.useCallback(() => {
    cancel();
    setText(valueRef.current);
  }, [cancel]);

  const append = React.useCallback((delta: string) => {
    valueRef.current += delta;
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      setText(valueRef.current);
    });
  }, []);

  const reset = React.useCallback(
    (value = "") => {
      cancel();
      valueRef.current = value;
      setText(value);
    },
    [cancel]
  );

  const current = React.useCallback(() => valueRef.current, []);

  React.useEffect(() => cancel, [cancel]);

  return React.useMemo(
    () => ({ text, append, flush, reset, current }),
    [text, append, flush, reset, current]
  );
}
