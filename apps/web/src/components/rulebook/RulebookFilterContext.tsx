"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Audience } from "@mythxengine/rulebook";

/**
 * RulebookFilterContext — shared client-side filter state for the
 * rulebook view.
 *
 * Holds:
 *  - `audience`: which view the reader has selected (player / gm / both)
 *
 * The audience is persisted to localStorage so the choice survives
 * refresh and follows the reader between sessions. The provider wraps
 * the entire rulebook route via `RulebookShell`, so any descendant
 * (nav, search, entry view) can read or set it via `useRulebookFilter`.
 *
 * Persistence is hand-rolled (rather than using `@uidotdev/usehooks`'
 * `useLocalStorage`) so the provider stays SSR-safe — Next.js
 * prerenders the rulebook pages via `generateStaticParams`, which
 * mounts the provider during build. The pattern: render the default
 * during SSR, read localStorage in a post-mount effect, and update
 * if the stored value differs. There is a one-frame flash from
 * default to stored-value on first paint; acceptable in exchange for
 * static prerendering.
 */

const STORAGE_KEY = "rulebook-audience";
const VALID_AUDIENCES: readonly Audience[] = ["player", "gm", "both"] as const;

interface RulebookFilterValue {
  audience: Audience;
  setAudience: (next: Audience) => void;
  /**
   * Convenience: does an entry's audience match the current filter?
   * `both` matches everything; otherwise an entry matches when its
   * audience is `both` or equals the filter audience.
   */
  matches: (entryAudience: Audience) => boolean;
}

const RulebookFilterCtx = createContext<RulebookFilterValue | undefined>(undefined);

export interface RulebookFilterProviderProps {
  /** Default audience when nothing is in localStorage yet. */
  defaultAudience?: Audience;
  children: ReactNode;
}

export function RulebookFilterProvider({
  defaultAudience = "both",
  children,
}: RulebookFilterProviderProps) {
  const [audience, setAudienceState] = useState<Audience>(defaultAudience);

  // After mount, hydrate from localStorage. We can't use a lazy
  // initializer because Next.js prerenders this on the server; the
  // first client render must match server output (the default), then
  // we sync.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored && (VALID_AUDIENCES as readonly string[]).includes(stored)) {
        setAudienceState(stored as Audience);
      }
    } catch {
      // localStorage unavailable (privacy mode, etc.) — silently keep default.
    }
  }, []);

  const setAudience = useCallback((next: Audience) => {
    setAudienceState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Same as the read path: tolerate localStorage unavailability.
    }
  }, []);

  const value = useMemo<RulebookFilterValue>(
    () => ({
      audience,
      setAudience,
      matches: (entryAudience) =>
        audience === "both" || entryAudience === "both" || entryAudience === audience,
    }),
    [audience, setAudience]
  );

  return <RulebookFilterCtx.Provider value={value}>{children}</RulebookFilterCtx.Provider>;
}

/**
 * Read or set the rulebook filter state. Throws if used outside the
 * provider — that signals a wrap-tree mistake, not a runtime
 * condition we should silently tolerate.
 */
export function useRulebookFilter(): RulebookFilterValue {
  const ctx = useContext(RulebookFilterCtx);
  if (!ctx) {
    throw new Error(
      "useRulebookFilter must be called inside a RulebookFilterProvider — wrap your route in RulebookShell"
    );
  }
  return ctx;
}
