/**
 * listbox-core — internal shared core for the editable-listbox surfaces
 * (`Combobox`, `Command`): active-descendant navigation, typeahead
 * filtering, group partitioning, and match highlighting.
 *
 * Unlike `MenuList` (roving DOM focus — real focus moves between menu
 * items), these surfaces keep DOM focus in the text input and drive a
 * *visual* cursor via `aria-activedescendant`, per the APG combobox
 * pattern. `useListboxNav` owns that cursor: wrap-around ArrowUp/Down,
 * disabled options skipped, and an identity-preserving reset when the
 * visible set changes (filter narrows → keep the active option if it's
 * still visible+enabled, else fall back to the first enabled option).
 *
 * Intentionally not exported from the package index — the public
 * surfaces are `Combobox` and `Command`. (`MenuList` could adopt this
 * hook for its enabled-index bookkeeping later; noted, not refactored.)
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

/* ─────────────────────────── filtering ─────────────────────────── */

/** Predicate deciding whether an option matches the typed query. */
export type OptionFilter = (option: { value: string; label: string }, query: string) => boolean;

/** Default filter: case-insensitive substring match on the label. */
export const defaultOptionFilter: OptionFilter = (option, query) =>
  option.label.toLowerCase().includes(query.toLowerCase());

/* ────────────────────────── grouping ───────────────────────────── */

export interface GroupedEntries<T> {
  /** Group heading, or null for ungrouped runs. */
  group: string | null;
  items: T[];
}

/**
 * Partition a flat option list into consecutive group runs, preserving
 * declaration order. Adjacent options sharing a `group` merge into one
 * block; non-adjacent repeats of the same group stay separate blocks
 * (declaration order is authoritative).
 */
export function groupEntries<T extends { group?: string }>(
  items: readonly T[]
): GroupedEntries<T>[] {
  const out: GroupedEntries<T>[] = [];
  for (const item of items) {
    const group = item.group ?? null;
    const last = out[out.length - 1];
    if (last && last.group === group) last.items.push(item);
    else out.push({ group, items: [item] });
  }
  return out;
}

/* ─────────────────── active-descendant navigation ──────────────── */

export interface ListboxNavEntry {
  /** Stable identity for the option (survives filtering). */
  key: string;
  disabled?: boolean;
}

export interface UseListboxNavResult {
  /** Key of the option carrying the visual cursor, or null. */
  activeKey: string | null;
  /** Point the cursor at a specific option (e.g. selected-on-open, hover). */
  setActiveKey: React.Dispatch<React.SetStateAction<string | null>>;
  /** Move the cursor by one enabled option, wrapping at either end. */
  moveActive: (delta: 1 | -1) => void;
  /** Cursor to the first enabled option. */
  activateFirst: () => void;
  /** Cursor to the last enabled option. */
  activateLast: () => void;
}

/**
 * Visual-cursor state for an active-descendant listbox.
 *
 * @param entries Currently VISIBLE options in render order (post-filter).
 * @param enabled Whether the listbox is showing (popup open / inline).
 *   While disabled the cursor is forced null so `aria-activedescendant`
 *   never references an unrendered node.
 */
export function useListboxNav(
  entries: readonly ListboxNavEntry[],
  enabled: boolean
): UseListboxNavResult {
  const [activeKey, setActiveKey] = React.useState<string | null>(null);

  const enabledKeys = React.useMemo(
    () => entries.filter((e) => !e.disabled).map((e) => e.key),
    [entries]
  );

  // Reset "sensibly" when the visible set changes: keep the cursor on the
  // same option while it survives the filter; the moment it's filtered
  // out (or disabled), snap to the first enabled option.
  React.useEffect(() => {
    if (!enabled) {
      setActiveKey(null);
      return;
    }
    setActiveKey((current) =>
      current !== null && enabledKeys.includes(current) ? current : (enabledKeys[0] ?? null)
    );
  }, [enabled, enabledKeys]);

  const moveActive = React.useCallback(
    (delta: 1 | -1) => {
      if (enabledKeys.length === 0) return;
      setActiveKey((current) => {
        const position = current === null ? -1 : enabledKeys.indexOf(current);
        if (position === -1) {
          return delta === 1 ? enabledKeys[0] : enabledKeys[enabledKeys.length - 1];
        }
        return enabledKeys[(position + delta + enabledKeys.length) % enabledKeys.length];
      });
    },
    [enabledKeys]
  );

  const activateFirst = React.useCallback(() => {
    setActiveKey(enabledKeys[0] ?? null);
  }, [enabledKeys]);

  const activateLast = React.useCallback(() => {
    setActiveKey(enabledKeys[enabledKeys.length - 1] ?? null);
  }, [enabledKeys]);

  return { activeKey, setActiveKey, moveActive, activateFirst, activateLast };
}

/* ───────────────────── shared visual fragments ─────────────────── */

/**
 * Wrap the first case-insensitive occurrence of `query` in `text` with an
 * accent-painted `<mark>`. Renders plain text when there's no query or no
 * match (custom filters may match on more than the label).
 */
export function HighlightMatch({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="bg-transparent text-[var(--accent)] underline decoration-2 underline-offset-2">
        {text.slice(index, index + query.length)}
      </mark>
      {text.slice(index + query.length)}
    </>
  );
}

/** Option row classes shared by Combobox and Command. */
export function listboxOptionClass(state: {
  active: boolean;
  selected?: boolean;
  disabled?: boolean;
  pixelFont?: boolean;
}): string {
  return cn(
    "flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left",
    "text-[length:var(--typo-body,14px)]",
    "transition-colors duration-100 [transition-timing-function:steps(1,end)]",
    state.selected ? "text-[var(--accent)]" : "text-[var(--foreground)]",
    state.active && "bg-[color-mix(in_srgb,var(--primary)_20%,transparent)]",
    !state.disabled &&
      !state.active &&
      "hover:bg-[color-mix(in_srgb,var(--primary)_15%,transparent)]",
    state.disabled && "cursor-not-allowed opacity-50",
    state.pixelFont && "font-pixel uppercase tracking-wider"
  );
}

/** Group header classes shared by Combobox and Command. */
export const listboxGroupHeaderClass = cn(
  "px-3 pb-1 pt-2 font-pixel text-[10px] uppercase tracking-wider",
  "text-[var(--foreground-muted)] select-none"
);

/** Default empty-state slot: pixel "NO SIGNAL". */
export function ListboxEmpty({ children }: { children?: React.ReactNode }) {
  return (
    <div
      role="presentation"
      className={cn(
        "px-3 py-4 text-center font-pixel uppercase tracking-wider",
        "text-[length:var(--typo-label,11px)] text-[var(--foreground-muted)]"
      )}
    >
      {children ?? "NO SIGNAL"}
    </div>
  );
}
