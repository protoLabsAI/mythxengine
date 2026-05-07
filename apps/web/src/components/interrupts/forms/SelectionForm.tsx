"use client";

import { useState, useRef, useCallback } from "react";
import type { InterruptFormProps, SelectionOption } from "../types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * SelectionForm - Compact multiple choice selection with free-text fallback
 *
 * Options render as small clickable rows (not large cards).
 * Includes a free-text input for custom responses.
 */
export function SelectionForm({ interrupt, onSubmit, onCancel }: InterruptFormProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [customText, setCustomText] = useState("");
  const [showCustom, setShowCustom] = useState(false);
  const customInputRef = useRef<HTMLInputElement>(null);

  const options: SelectionOption[] = interrupt.context?.options ?? [];

  const handleSubmit = useCallback(() => {
    if (showCustom && customText.trim()) {
      onSubmit({ customText: customText.trim() });
      return;
    }
    if (!selectedId) return;
    const selected = options.find((o) => o.id === selectedId);
    onSubmit({ selectedId, selectedLabel: selected?.label });
  }, [showCustom, customText, selectedId, options, onSubmit]);

  const handleOptionSelect = useCallback((id: string) => {
    setSelectedId(id);
    setShowCustom(false);
    setCustomText("");
  }, []);

  if (options.length === 0) {
    return (
      <div className="text-center text-[var(--foreground-muted)] text-[length:var(--typo-label)] py-2">
        No options available
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Options list — compact rows */}
      <div className="flex flex-col gap-1">
        {options.map((option, index) => (
          <button
            key={option.id || `option-${index}`}
            type="button"
            onClick={() => {
              if (!option.disabled) handleOptionSelect(option.id);
            }}
            disabled={option.disabled}
            className={cn(
              "w-full text-left px-3 py-2 border rounded-none transition-colors",
              "flex items-start gap-2",
              option.disabled && "opacity-40 cursor-not-allowed",
              selectedId === option.id
                ? "border-[var(--accent)] bg-[var(--accent)]/10"
                : "border-[var(--foreground-muted)]/20 bg-[var(--surface)] hover:border-[var(--accent)]/40 hover:bg-[var(--surface-elevated,var(--surface))]"
            )}
          >
            {/* Radio indicator */}
            <div
              className={cn(
                "w-3 h-3 rounded-none border flex-shrink-0 mt-0.5 flex items-center justify-center",
                selectedId === option.id
                  ? "border-[var(--accent)] bg-[var(--accent)]"
                  : "border-[var(--foreground-muted)]/40"
              )}
            >
              {selectedId === option.id && <div className="w-1.5 h-1.5 rounded-none bg-white" />}
            </div>

            {/* Label + description */}
            <div className="flex-1 min-w-0">
              <div className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-snug">
                {option.label}
              </div>
              {option.description && (
                <p className="text-[11px] text-[var(--foreground-muted)] mt-0.5 leading-tight">
                  {option.description}
                </p>
              )}
            </div>
          </button>
        ))}
      </div>

      {/* Custom text input — always visible */}
      <div className="space-y-1">
        <div className="text-[length:var(--typo-body)] text-[var(--foreground)] leading-snug px-3">
          Type your own action
        </div>
        <Input
          ref={customInputRef}
          variant="pixel"
          value={customText}
          onChange={(e) => {
            setCustomText(e.target.value);
            if (e.target.value) {
              setShowCustom(true);
              setSelectedId(null);
            } else {
              setShowCustom(false);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && customText.trim()) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          onFocus={() => {
            setShowCustom(true);
            setSelectedId(null);
          }}
          placeholder="Type your own action..."
          className="flex-1 text-[length:var(--typo-label)] h-7"
        />
      </div>

      {/* Action buttons */}
      <div className="flex gap-2 justify-end">
        <Button
          type="button"
          variant="pixel"
          size="sm"
          pixelFont
          onClick={onCancel}
          className="h-6 text-[9px] px-2"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="pixel"
          size="sm"
          pixelFont
          disabled={!selectedId && !(showCustom && customText.trim())}
          onClick={handleSubmit}
          className="h-6 text-[9px] px-3"
        >
          {showCustom ? "Send" : "Select"}
        </Button>
      </div>
    </div>
  );
}
