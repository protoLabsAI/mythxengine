"use client";

import { useState } from "react";
import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import type { InterruptFormProps } from "../InterruptRouter";
import { cn } from "@/lib/utils";

/**
 * Common player actions as suggestions
 */
const ACTION_SUGGESTIONS = [
  "Attack",
  "Defend",
  "Move",
  "Talk",
  "Investigate",
  "Hide",
  "Help",
  "Wait",
];

/**
 * PlayerActionForm - General action input for player turns
 *
 * Provides a text input with common action suggestions.
 * Used for PROPOSE_ACTION interrupt type.
 */
export function PlayerActionForm({
  onSubmit,
  onCancel,
}: InterruptFormProps) {
  const [action, setAction] = useState("");
  const [target, setTarget] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!action.trim()) return;

    onSubmit({
      action: action.trim(),
      target: target.trim() || undefined,
    });
  };

  const handleSuggestionClick = (suggestion: string) => {
    setAction(suggestion);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Action input */}
      <div>
        <label className="block text-sm text-gray-400 mb-1">
          What do you want to do?
        </label>
        <input
          type="text"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Enter your action..."
          autoFocus
          className={cn(
            "w-full px-3 py-2 rounded",
            "bg-gray-800 border border-gray-600",
            "text-white placeholder:text-gray-500",
            "focus:outline-none focus:ring-2 focus:ring-blue-500"
          )}
        />
      </div>

      {/* Suggestions */}
      <div className="flex flex-wrap gap-2">
        {ACTION_SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => handleSuggestionClick(suggestion)}
            className={cn(
              "px-2 py-1 text-xs rounded transition-transform",
              "bg-gray-700 text-gray-300 hover:bg-gray-600",
              "hover:scale-105 active:scale-95",
              action === suggestion && "ring-2 ring-blue-500"
            )}
          >
            {suggestion}
          </button>
        ))}
      </div>

      {/* Target input (optional) */}
      <div>
        <label className="block text-sm text-gray-400 mb-1">
          Target (optional)
        </label>
        <input
          type="text"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="Who or what?"
          className={cn(
            "w-full px-3 py-2 rounded",
            "bg-gray-800 border border-gray-600",
            "text-white placeholder:text-gray-500",
            "focus:outline-none focus:ring-2 focus:ring-blue-500"
          )}
        />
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
          type="submit"
          variant="pixel"
          disabled={!action.trim()}
          className="px-4 py-2 bg-blue-600 text-white"
        >
          Submit Action
        </PixelButton>
      </div>
    </form>
  );
}
