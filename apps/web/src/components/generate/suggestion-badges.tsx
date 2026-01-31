"use client";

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
      {suggestions.map((suggestion) => (
        <button
          type="button"
          key={suggestion.label}
          onClick={() => onSelect(suggestion.seed)}
          disabled={disabled}
          className={cn(
            "px-4 py-2 rounded-full text-sm",
            "bg-gray-800 border border-gray-700 text-gray-300",
            "hover:bg-gray-700 hover:border-purple-500 hover:text-purple-300",
            "transition-all duration-200",
            "disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-800 disabled:hover:border-gray-700 disabled:hover:text-gray-300"
          )}
        >
          {suggestion.label}
        </button>
      ))}
    </div>
  );
}
