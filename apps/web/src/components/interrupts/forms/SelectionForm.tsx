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
      <div className="text-center text-gray-400 py-4">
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
              "p-3 bg-gray-800 border border-gray-700 rounded-lg",
              option.disabled
                ? "opacity-50 cursor-not-allowed"
                : "cursor-pointer",
              selectedId === option.id && "ring-2 ring-blue-500"
            )}
          >
            <div className="flex items-start gap-3">
              {/* Selection indicator */}
              <div
                className={cn(
                  "w-5 h-5 rounded-full border-2 flex-shrink-0 mt-0.5",
                  "flex items-center justify-center",
                  selectedId === option.id
                    ? "border-blue-500 bg-blue-500"
                    : "border-gray-600"
                )}
              >
                {selectedId === option.id && (
                  <div className="w-2 h-2 rounded-full bg-white" />
                )}
              </div>

              {/* Option content */}
              <div className="flex-1">
                <div
                  className={cn(
                    "font-medium",
                    option.disabled ? "text-gray-500" : "text-gray-200"
                  )}
                >
                  {option.label}
                </div>
                {option.description && (
                  <p className="text-xs text-gray-400 mt-0.5">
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
