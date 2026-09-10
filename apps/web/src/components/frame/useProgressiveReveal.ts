/**
 * Typewriter reveal that keeps going when its text grows.
 *
 * The frame's narration arrives in two phases that are the same prose: the
 * streamed beat (released by the executor the moment a step is known to be
 * prose, not working-out) and then the settled frame a few hundred
 * milliseconds later. The executor guarantees the two match — what streams
 * is exactly what persists.
 *
 * GlyphKit's `useTypewriter` restarts from zero whenever its text changes,
 * so it can only animate one of those phases. Pointed at the stream it
 * would restart on every appended chunk; pointed at the settled frame it
 * either retypes prose the player just watched appear, or — as the page
 * did — gets skipped entirely, which is how the beat ended up landing as
 * a block after a silent wait.
 *
 * This keeps its place instead: new text that continues the current text
 * carries on from where the reveal had got to, and only unrelated text (a
 * new turn's beat) starts over. So one reveal runs from the first safe
 * character of the stream straight through into the settled frame without
 * a snap or a retype.
 */

import * as React from "react";
import { useReducedMotion } from "@mythxengine/glyphkit/motion";

const TICK_MS = 24;

/**
 * Whitespace-insensitive prefix check. The streamed beat and the settled
 * narration are the same prose but not always the same bytes: the stream
 * keeps a step's trailing whitespace where the persisted text is trimmed.
 * A strict `startsWith` would read that as a new beat and retype it.
 */
function continues(next: string, previous: string): boolean {
  const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
  return collapse(next).startsWith(collapse(previous));
}

export interface ProgressiveReveal {
  visible: string;
  done: boolean;
  skip: () => void;
}

export function useProgressiveReveal(
  text: string,
  charsPerTick = 4,
  enabled = true
): ProgressiveReveal {
  const reduced = useReducedMotion();
  const animate = enabled && !reduced;

  // Source and count live together so a change of text can be reconciled
  // during render, before anything paints — otherwise the frame between a
  // new text and the reset shows the new text cut at the old length.
  const [state, setState] = React.useState(() => ({
    source: text,
    count: animate ? 0 : text.length,
  }));

  let { count } = state;
  if (state.source !== text) {
    // Continuing text keeps its place; anything else is a new beat.
    count = !animate
      ? text.length
      : continues(text, state.source)
        ? Math.min(state.count, text.length)
        : 0;
    setState({ source: text, count });
  } else if (!animate && count < text.length) {
    count = text.length;
    setState({ source: text, count });
  }

  // One interval per text, like GlyphKit's typewriter, rather than a
  // timeout re-armed by each render: it keeps ticking regardless of when
  // React commits, and a continuation simply restarts it from the current
  // count.
  React.useEffect(() => {
    if (!animate) return;
    const id = setInterval(() => {
      setState((s) => {
        if (s.source !== text || s.count >= text.length) {
          clearInterval(id);
          return s;
        }
        return { ...s, count: Math.min(text.length, s.count + charsPerTick) };
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [animate, text, charsPerTick]);

  const skip = React.useCallback(() => {
    setState((s) => ({ ...s, count: s.source.length }));
  }, []);

  return { visible: text.slice(0, count), done: count >= text.length, skip };
}
