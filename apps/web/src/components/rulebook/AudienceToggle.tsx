"use client";

import type { Audience } from "@mythxengine/rulebook";
import { cn } from "@/lib/utils";
import { useRulebookFilter } from "./RulebookFilterContext";

/**
 * AudienceToggle — segmented control for the rulebook's audience
 * filter.
 *
 * Three states: `player`, `gm`, and `both` (= no filter, the default).
 * Lives in the AppBar actions slot. Selection persists across
 * sessions via the rulebook filter context (which is backed by
 * localStorage).
 *
 * Visual: three buttons in a single bordered group, the active one
 * in the accent token's filled style. Compact — reads as a control,
 * not a navigation element.
 */

const OPTIONS: { value: Audience; label: string; aria: string }[] = [
  { value: "player", label: "Player", aria: "Show player-facing entries" },
  { value: "gm", label: "GM", aria: "Show GM-facing entries" },
  { value: "both", label: "All", aria: "Show all entries" },
];

export function AudienceToggle({ className }: { className?: string }) {
  const { audience, setAudience } = useRulebookFilter();

  return (
    <div
      role="radiogroup"
      aria-label="Audience filter"
      className={cn(
        "inline-flex border-2 border-(--foreground-muted)/40 bg-(--surface)/40",
        className
      )}
    >
      {OPTIONS.map((opt, i) => {
        const active = audience === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={opt.aria}
            onClick={() => setAudience(opt.value)}
            className={cn(
              "px-3 py-1 font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider transition-none",
              i > 0 && "border-l-2 border-(--foreground-muted)/40",
              active
                ? "bg-(--accent) text-(--accent-foreground)"
                : "text-(--foreground-muted) hover:bg-(--accent)/10 hover:text-(--foreground)"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
