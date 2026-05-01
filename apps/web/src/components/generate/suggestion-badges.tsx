"use client";

import React from "react";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";

interface Suggestion {
  label: string;
  seed: string;
}

interface SuggestionBadgesProps {
  suggestions: Suggestion[];
  onSelect: (seed: string) => void;
  disabled?: boolean;
}

export function SuggestionBadges({
  suggestions,
  onSelect,
  disabled = false,
}: SuggestionBadgesProps) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {suggestions.map((suggestion, index) => (
        <PixelMotion
          key={suggestion.label}
          as="button"
          steps={4}
          duration="fast"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.05 }}
          whileHover={disabled ? undefined : { scale: 1.05, y: -2 }}
          whileTap={disabled ? undefined : { scale: 0.95 }}
          onClick={() => !disabled && onSelect(suggestion.seed)}
          disabled={disabled}
          className={cn(
            "px-4 py-2 rounded-none text-[length:var(--typo-heading)] font-pixel",
            "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 text-[var(--foreground)]",
            !disabled &&
              "hover:bg-[var(--surface-elevated)] hover:border-[var(--accent)] hover:text-[var(--accent)]",
            "disabled:opacity-50 disabled:cursor-not-allowed"
          )}
        >
          {suggestion.label}
        </PixelMotion>
      ))}
    </div>
  );
}
