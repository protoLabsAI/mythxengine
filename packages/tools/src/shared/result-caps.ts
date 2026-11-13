/**
 * Result Caps
 *
 * Shared helpers for bounding the size of chatty tool results. A frame
 * turn re-sends every tool result on every later step, so an unbounded
 * list or free-text blob is paid for once per step, not once per call.
 *
 * The pattern each chatty tool follows: return a compact, fixed-shape
 * summary — ids, names, one-line hooks — plus a count of what was
 * omitted, and keep full detail reachable through an existing
 * per-entity lookup tool (e.g. `get_character`, `get_situation`).
 */

/** Result of capping an array to a maximum item count. */
export interface CappedList<T> {
  /** The retained items (at most `max`). */
  items: T[];
  /** How many items were dropped past the cap (0 when nothing omitted). */
  omittedCount: number;
}

/**
 * Keep at most `max` items of an array, reporting how many were omitted.
 */
export function capList<T>(items: readonly T[], max: number): CappedList<T> {
  if (items.length <= max) {
    return { items: [...items], omittedCount: 0 };
  }
  return { items: items.slice(0, max), omittedCount: items.length - max };
}

/** Result of capping a free-text blob to a maximum character count. */
export interface CappedText {
  /** The retained text (marker included; never exceeds `maxChars`). */
  text: string;
  /** How many characters were dropped from the original (0 when none). */
  omittedChars: number;
  /** True when the text was truncated. */
  truncated: boolean;
}

/**
 * Collapse free-text to a single-line hook of at most `maxChars`,
 * cutting at a word boundary and appending an ellipsis when it ran long.
 * Newlines become spaces so the result is always one line.
 */
export function oneLineHook(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= maxChars) {
    return flat;
  }
  const budget = Math.max(0, maxChars - 1); // room for the ellipsis
  let cut = flat.slice(0, budget);
  const sp = cut.lastIndexOf(" ");
  if (sp >= budget * 0.5) {
    cut = cut.slice(0, sp);
  }
  return `${cut}…`;
}

/**
 * Truncate free-text to at most `maxChars`, cutting at a line or word
 * boundary where possible and appending `marker`. The returned `text`
 * (marker included) never exceeds `maxChars`.
 */
export function capText(text: string, maxChars: number, marker: string): CappedText {
  if (text.length <= maxChars) {
    return { text, omittedChars: 0, truncated: false };
  }
  const budget = Math.max(0, maxChars - marker.length);
  let cut = text.slice(0, budget);
  // Prefer a newline boundary, else a space boundary, to avoid mid-word cuts.
  const nl = cut.lastIndexOf("\n");
  const sp = cut.lastIndexOf(" ");
  const boundary = nl >= budget * 0.5 ? nl : sp >= budget * 0.5 ? sp : -1;
  if (boundary > 0) {
    cut = cut.slice(0, boundary);
  }
  return { text: cut + marker, omittedChars: text.length - cut.length, truncated: true };
}
