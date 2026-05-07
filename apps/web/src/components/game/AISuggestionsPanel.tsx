"use client";

/**
 * AISuggestionsPanel - Display AI-generated action suggestions
 *
 * Used in "Assist" mode to show the player/GM suggested actions.
 * The human can accept, modify, or ignore suggestions.
 */

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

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
 * Get confidence color classes - semantic colors for confidence levels
 */
function getConfidenceClasses(confidence: number): string {
  if (confidence >= 0.8) return "text-[var(--success)]";
  if (confidence >= 0.5) return "text-[var(--warning)]";
  return "text-[var(--foreground-muted)]";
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
      <Card className={cn("p-4 border-[var(--accent)]/30 bg-[var(--accent)]/5", className)}>
        <div className="flex items-center gap-2 text-[var(--accent)]">
          <span className="animate-pixel-pulse">✨</span>
          <span className="text-[length:var(--typo-heading)] font-pixel">
            Generating suggestions...
          </span>
        </div>
      </Card>
    );
  }

  if (!suggestions.length) {
    return null;
  }

  return (
    <Card className={cn("p-3 border-[var(--accent)]/30 bg-[var(--accent)]/5", className)}>
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[length:var(--typo-body)]">✨</span>
        <Label variant="pixel" className="text-[var(--accent)] font-semibold">
          AI Suggestions
        </Label>
        <Badge variant="secondary" size="sm" className="text-[10px]">
          {suggestions.length}
        </Badge>
      </div>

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
        className="w-full mt-3 px-3 py-1.5 text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)] hover:bg-[var(--surface)]/50 rounded-none transition-none"
      >
        Ignore suggestions
      </button>
    </Card>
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
    <Card className="p-2 bg-[var(--surface)]/30">
      {/* Action text or edit input */}
      <div className="flex items-start gap-2">
        <span className="text-[length:var(--typo-body)]">{categoryIcon}</span>
        {isEditing ? (
          <Textarea
            value={editedAction}
            onChange={(e) => setEditedAction(e.target.value)}
            onKeyDown={handleKeyDown}
            variant="pixel"
            className="flex-1 text-[length:var(--typo-body)] min-h-[50px]"
            rows={2}
            autoFocus
          />
        ) : (
          <p className="flex-1 text-[length:var(--typo-body)] text-[var(--foreground)]">
            {suggestion.action}
          </p>
        )}
      </div>

      {/* Reasoning */}
      {!isEditing && (
        <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mt-1 ml-6">
          {suggestion.reasoning}
        </p>
      )}

      {/* Footer with confidence and actions */}
      <div className="flex items-center justify-between mt-2 ml-6">
        <span className={cn("text-[10px] font-mono", confidenceClasses)}>
          {Math.round(suggestion.confidence * 100)}% confident
        </span>

        <div className="flex gap-1">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={handleSubmitEdit}
                className="px-2 py-0.5 text-[10px] font-pixel rounded-none border-2 border-[var(--success)]/30 text-[var(--success)] hover:bg-[var(--success)]/10 transition-none"
              >
                Send
              </button>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-2 py-0.5 text-[10px] font-pixel rounded-none border-2 border-[var(--foreground-muted)]/50 text-[var(--foreground-secondary)] hover:bg-[var(--surface)]/50 transition-none"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onAccept}
                className="px-2 py-0.5 text-[10px] font-pixel rounded-none border-2 border-[var(--success)]/30 text-[var(--success)] hover:bg-[var(--success)]/10 transition-none"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={handleStartEdit}
                className="px-2 py-0.5 text-[10px] font-pixel rounded-none border-2 border-[var(--foreground-muted)]/50 text-[var(--foreground-secondary)] hover:bg-[var(--surface)]/50 transition-none"
              >
                Modify
              </button>
            </>
          )}
        </div>
      </div>
    </Card>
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

export function AISuggestionInline({ suggestion, onAccept, className }: AISuggestionInlineProps) {
  return (
    <button
      type="button"
      onClick={onAccept}
      className={cn(
        "flex items-center gap-2 px-2 py-1 rounded-none border-2 border-[var(--accent)]/30 bg-[var(--accent)]/5 text-[length:var(--typo-body)] font-pixel text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-none",
        className
      )}
      title={suggestion.reasoning}
    >
      <span>✨</span>
      <span className="truncate">{suggestion.action}</span>
    </button>
  );
}
