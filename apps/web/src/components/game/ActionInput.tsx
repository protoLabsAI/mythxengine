"use client";

import React, { useState, useCallback } from "react";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Quick action presets for common player actions
 */
const QUICK_ACTIONS = [
  { id: "attack", label: "Attack", icon: "ui-zap" },
  { id: "defend", label: "Defend", icon: "ui-lock" },
  { id: "move", label: "Move", icon: "ui-arrow-right" },
  { id: "use", label: "Use Item", icon: "ui-star" },
] as const;

export type QuickAction = (typeof QUICK_ACTIONS)[number]["id"];

/**
 * Props for ActionInput component
 */
export interface ActionInputProps {
  /** Session ID for context (reserved for future use) */
  sessionId?: string;
  /** Placeholder text */
  placeholder?: string;
  /** Whether the input is disabled */
  disabled?: boolean;
  /** Whether we're waiting for AI response */
  loading?: boolean;
  /** Callback when action is submitted */
  onSubmit?: (action: string) => void;
  /** Callback when quick action is clicked */
  onQuickAction?: (action: QuickAction) => void;
  /** Whether to show quick action buttons */
  showQuickActions?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ActionInput - Player action input for solo mode
 *
 * Provides a text input for free-form actions and quick action buttons.
 *
 * @example
 * ```tsx
 * <ActionInput
 *   sessionId={sessionId}
 *   onSubmit={(action) => sendToAI(action)}
 *   onQuickAction={(type) => handleQuickAction(type)}
 * />
 * ```
 */
export function ActionInput({
  sessionId: _sessionId,
  placeholder = "What do you do?",
  disabled = false,
  loading = false,
  onSubmit,
  onQuickAction,
  showQuickActions = true,
  className,
}: ActionInputProps) {
  const [value, setValue] = useState("");

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!value.trim() || disabled || loading) return;

      onSubmit?.(value.trim());
      setValue("");
    },
    [value, disabled, loading, onSubmit]
  );

  const handleQuickAction = useCallback(
    (action: QuickAction) => {
      if (disabled || loading) return;
      onQuickAction?.(action);
    },
    [disabled, loading, onQuickAction]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit(e);
      }
    },
    [handleSubmit]
  );

  return (
    <div className={cn("w-full", className)}>
      {/* Quick action buttons */}
      {showQuickActions && (
        <div className="flex flex-wrap gap-2 mb-3">
          {QUICK_ACTIONS.map((action) => (
            <PixelMotion
              key={action.id}
              as="button"
              type="button"
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              disabled={disabled || loading}
              onClick={() => handleQuickAction(action.id)}
              className={cn(
                "px-3 py-2 font-pixel text-xs",
                "inline-flex items-center gap-1.5",
                "border-2 rounded-none",
                "transition-none",
                disabled || loading
                  ? "opacity-50 cursor-not-allowed bg-[var(--surface)] border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]"
                  : "bg-[var(--surface)] border-[var(--foreground-muted)]/30 text-[var(--foreground)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
              )}
              style={{
                boxShadow: "var(--shadow-raised, 2px 2px 0 rgba(0,0,0,0.5))",
              }}
            >
              <Icon name={action.icon} size="xs" aria-hidden />
              {action.label}
            </PixelMotion>
          ))}
        </div>
      )}

      {/* Main input form */}
      <form onSubmit={handleSubmit} className="relative">
        <div
          className={cn(
            "flex items-stretch",
            pixelSurface,
            "rounded-none overflow-hidden"
          )}
        >
          <input
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || loading}
            className={cn(
              "flex-1 px-4 py-3",
              "bg-transparent",
              "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
              "font-pixel text-sm",
              "focus:outline-none",
              "min-h-[44px]",
              (disabled || loading) && "opacity-50 cursor-not-allowed"
            )}
            style={{
              imageRendering: "auto",
            }}
            aria-label="Player action input"
          />

          <button
            type="submit"
            disabled={disabled || loading || !value.trim()}
            className={cn(
              "px-4 py-3",
              "bg-[var(--primary)] text-[var(--primary-foreground)]",
              "font-pixel text-xs",
              "border-l-2 border-[var(--foreground-muted)]/30",
              "min-h-[44px] min-w-[44px]",
              "inline-flex items-center justify-center",
              "transition-none",
              (disabled || loading || !value.trim())
                ? "opacity-50 cursor-not-allowed"
                : "hover:bg-[var(--primary)]/90"
            )}
            aria-label="Submit action"
          >
            {loading ? (
              <Icon name="ui-refresh" size="sm" animation="spin" aria-hidden />
            ) : (
              <Icon name="ui-arrow-right" size="sm" aria-hidden />
            )}
          </button>
        </div>

        {/* Loading state hint */}
        {loading && (
          <p className="text-xs font-pixel text-[var(--foreground-muted)] mt-2">
            Waiting for response...
          </p>
        )}
      </form>
    </div>
  );
}
