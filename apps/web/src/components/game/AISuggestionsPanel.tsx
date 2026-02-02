"use client";

/**
 * AISuggestionsPanel - Display AI-generated action suggestions
 *
 * Used in "Assist" mode to show the player/GM suggested actions.
 * The human can accept, modify, or ignore suggestions.
 */

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";

/**
 * AI suggestion data structure
 */
export interface AISuggestion {
  /** Unique identifier */
  id: string;
  /** The suggested action text */
  action: string;
  /** Reasoning behind the suggestion */
  reasoning: string;
  /** Confidence level (0-1) */
  confidence: number;
  /** Optional category for grouping */
  category?: "action" | "dialogue" | "exploration" | "combat";
}

/**
 * Props for AISuggestionsPanel
 */
export interface AISuggestionsPanelProps {
  /** List of suggestions to display */
  suggestions: AISuggestion[];
  /** Callback when a suggestion is accepted */
  onAccept: (id: string) => void;
  /** Callback when a suggestion is modified */
  onModify: (id: string, modified: string) => void;
  /** Callback when all suggestions are ignored */
  onIgnore: () => void;
  /** Whether suggestions are loading */
  isLoading?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Get confidence color classes
 */
function getConfidenceClasses(confidence: number): string {
  if (confidence >= 0.8) return "text-green-400";
  if (confidence >= 0.5) return "text-amber-400";
  return "text-gray-400";
}

/**
 * Get category icon
 */
function getCategoryIcon(category?: AISuggestion["category"]): string {
  switch (category) {
    case "action":
      return "⚔️";
    case "dialogue":
      return "💬";
    case "exploration":
      return "🔍";
    case "combat":
      return "🎯";
    default:
      return "💡";
  }
}

/**
 * AISuggestionsPanel component
 */
export function AISuggestionsPanel({
  suggestions,
  onAccept,
  onModify,
  onIgnore,
  isLoading = false,
  className,
}: AISuggestionsPanelProps) {
  if (isLoading) {
    return (
      <div
        className={cn(
          "p-4 rounded-lg border border-purple-500/30 bg-purple-500/5",
          className
        )}
      >
        <div className="flex items-center gap-2 text-purple-400">
          <span className="animate-pulse">✨</span>
          <span className="text-sm">Generating suggestions...</span>
        </div>
      </div>
    );
  }

  if (!suggestions.length) {
    return null;
  }

  return (
    <div
      className={cn(
        "p-3 rounded-lg border border-purple-500/30 bg-purple-500/5",
        className
      )}
    >
      {/* Header */}
      <h3 className="text-xs font-semibold mb-2 flex items-center gap-2 text-purple-400">
        <span>✨</span>
        <span>AI Suggestions</span>
        <span className="text-[10px] text-gray-500 font-normal">
          ({suggestions.length})
        </span>
      </h3>

      {/* Suggestions list */}
      <div className="space-y-2">
        {suggestions.map((suggestion) => (
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            onAccept={() => onAccept(suggestion.id)}
            onModify={(modified) => onModify(suggestion.id, modified)}
          />
        ))}
      </div>

      {/* Ignore all button */}
      <button
        type="button"
        onClick={onIgnore}
        className="w-full mt-3 px-3 py-1.5 text-xs text-gray-500 hover:text-gray-400 hover:bg-gray-800/50 rounded transition-colors"
      >
        Ignore suggestions
      </button>
    </div>
  );
}

/**
 * Individual suggestion card
 */
interface SuggestionCardProps {
  suggestion: AISuggestion;
  onAccept: () => void;
  onModify: (modified: string) => void;
}

function SuggestionCard({ suggestion, onAccept, onModify }: SuggestionCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editedAction, setEditedAction] = useState(suggestion.action);

  const confidenceClasses = getConfidenceClasses(suggestion.confidence);
  const categoryIcon = getCategoryIcon(suggestion.category);

  const handleStartEdit = useCallback(() => {
    setEditedAction(suggestion.action);
    setIsEditing(true);
  }, [suggestion.action]);

  const handleCancelEdit = useCallback(() => {
    setEditedAction(suggestion.action);
    setIsEditing(false);
  }, [suggestion.action]);

  const handleSubmitEdit = useCallback(() => {
    if (editedAction.trim()) {
      onModify(editedAction.trim());
      setIsEditing(false);
    }
  }, [editedAction, onModify]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmitEdit();
      } else if (e.key === "Escape") {
        handleCancelEdit();
      }
    },
    [handleSubmitEdit, handleCancelEdit]
  );

  return (
    <div className="p-2 rounded border border-gray-700 bg-gray-800/30">
      {/* Action text or edit input */}
      <div className="flex items-start gap-2">
        <span className="text-sm">{categoryIcon}</span>
        {isEditing ? (
          <textarea
            value={editedAction}
            onChange={(e) => setEditedAction(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 text-sm text-gray-200 bg-gray-900 border border-gray-600 rounded px-2 py-1 resize-none focus:outline-none focus:border-purple-500"
            rows={2}
            autoFocus
          />
        ) : (
          <p className="flex-1 text-sm text-gray-200">{suggestion.action}</p>
        )}
      </div>

      {/* Reasoning */}
      {!isEditing && (
        <p className="text-[10px] text-gray-500 mt-1 ml-6">
          {suggestion.reasoning}
        </p>
      )}

      {/* Footer with confidence and actions */}
      <div className="flex items-center justify-between mt-2 ml-6">
        <span className={cn("text-[10px]", confidenceClasses)}>
          {Math.round(suggestion.confidence * 100)}% confident
        </span>

        <div className="flex gap-1">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={handleSubmitEdit}
                className="px-2 py-0.5 text-[10px] rounded border border-green-500/30 text-green-400 hover:bg-green-500/10 transition-colors"
              >
                Send
              </button>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-2 py-0.5 text-[10px] rounded border border-gray-600 text-gray-400 hover:bg-gray-700/50 transition-colors"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onAccept}
                className="px-2 py-0.5 text-[10px] rounded border border-green-500/30 text-green-400 hover:bg-green-500/10 transition-colors"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={handleStartEdit}
                className="px-2 py-0.5 text-[10px] rounded border border-gray-600 text-gray-400 hover:bg-gray-700/50 transition-colors"
              >
                Modify
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact inline suggestion for tight spaces
 */
export interface AISuggestionInlineProps {
  suggestion: AISuggestion;
  onAccept: () => void;
  className?: string;
}

export function AISuggestionInline({
  suggestion,
  onAccept,
  className,
}: AISuggestionInlineProps) {
  return (
    <button
      type="button"
      onClick={onAccept}
      className={cn(
        "flex items-center gap-2 px-2 py-1 rounded border border-purple-500/30 bg-purple-500/5 text-xs text-purple-300 hover:bg-purple-500/10 transition-colors",
        className
      )}
      title={suggestion.reasoning}
    >
      <span>✨</span>
      <span className="truncate">{suggestion.action}</span>
    </button>
  );
}
