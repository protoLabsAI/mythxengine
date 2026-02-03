"use client";

import { useState } from "react";
import { PixelButton, PixelCard } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import type { SelectionOption } from "@/contexts/InterruptContext";
import { cn } from "@/lib/utils";

/**
 * SelectionForm - Multiple choice selection
 *
 * Displays options as selectable cards.
 * Used for SELECTION interrupt type.
 */
export function SelectionForm({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const options: SelectionOption[] = interrupt.context?.options ?? [];

  const handleSubmit = () => {
    if (!selectedId) return;

    const selected = options.find((o) => o.id === selectedId);
    onSubmit({
      selectedId,
      selectedLabel: selected?.label,
    });
  };

  if (options.length === 0) {
    return (
      <div className="text-center text-[var(--foreground-muted)] font-pixel py-4">
        No options available
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Options list */}
      <div className="flex flex-col gap-2">
        {options.map((option) => (
          <PixelCard
            key={option.id}
            variant="selectable"
            selected={selectedId === option.id}
            onClick={() => {
              if (!option.disabled) {
                setSelectedId(option.id);
              }
            }}
            className={cn(
              "p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
              option.disabled
                ? "opacity-50 cursor-not-allowed"
                : "cursor-pointer",
              selectedId === option.id && "ring-2 ring-[var(--accent)]"
            )}
          >
            <div className="flex items-start gap-3">
              {/* Selection indicator - pixel square instead of circle */}
              <div
                className={cn(
                  "w-4 h-4 rounded-none border-2 flex-shrink-0 mt-0.5",
                  "flex items-center justify-center",
                  selectedId === option.id
                    ? "border-[var(--accent)] bg-[var(--accent)]"
                    : "border-[var(--foreground-muted)]/50"
                )}
              >
                {selectedId === option.id && (
                  <div className="w-2 h-2 rounded-none bg-white" />
                )}
              </div>

              {/* Option content */}
              <div className="flex-1">
                <div
                  className={cn(
                    "font-pixel font-medium",
                    option.disabled ? "text-[var(--foreground-muted)]" : "text-[var(--foreground)]"
                  )}
                >
                  {option.label}
                </div>
                {option.description && (
                  <p className="text-xs text-[var(--foreground-muted)] mt-0.5">
                    {option.description}
                  </p>
                )}
              </div>
            </div>
          </PixelCard>
        ))}
      </div>

      {/* Buttons */}
      <div className="flex gap-2 justify-end">
        <PixelButton
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="px-4 py-2"
        >
          Cancel
        </PixelButton>
        <PixelButton
          type="button"
          variant="pixel"
          disabled={!selectedId}
          onClick={handleSubmit}
          className="px-4 py-2 bg-blue-600 text-white"
        >
          Select
        </PixelButton>
      </div>
    </div>
  );
}
