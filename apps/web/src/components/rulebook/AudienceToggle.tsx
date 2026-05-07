"use client";

import { useId } from "react";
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
 * Built on native `<input type="radio">` so we get the WAI-ARIA
 * radiogroup keyboard pattern for free: a single tab stop into the
 * group lands on the checked option; arrow keys move focus and
 * selection between options. The visual chrome is a `<label>`
 * wrapping each input, with the input itself `sr-only` so screen
 * readers see it but it doesn't interfere with the pixel-style
 * segmented look.
 */

const options: { value: Audience; label: string }[] = [
  { value: "player", label: "Player" },
  { value: "gm", label: "GM" },
  { value: "both", label: "All" },
];

export function AudienceToggle({ className }: { className?: string }) {
  const { audience, setAudience } = useRulebookFilter();
  const groupName = useId();

  return (
    <fieldset
      aria-label="Audience filter"
      className={cn(
        "inline-flex border-2 border-(--foreground-muted)/40 bg-(--surface)/40",
        className
      )}
    >
      {options.map((opt, i) => {
        const active = audience === opt.value;
        const inputId = `${groupName}-${opt.value}`;
        return (
          <label
            key={opt.value}
            htmlFor={inputId}
            className={cn(
              "cursor-pointer px-3 py-1 font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider transition-none",
              "has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-(--accent) has-[:focus-visible]:outline-offset-1",
              i > 0 && "border-l-2 border-(--foreground-muted)/40",
              active
                ? "bg-(--accent) text-(--accent-foreground)"
                : "text-(--foreground-muted) hover:bg-(--accent)/10 hover:text-(--foreground)"
            )}
          >
            <input
              id={inputId}
              type="radio"
              name={groupName}
              value={opt.value}
              checked={active}
              onChange={() => setAudience(opt.value)}
              className="sr-only"
            />
            {opt.label}
          </label>
        );
      })}
    </fieldset>
  );
}
