"use client";

import React, { useState, useCallback } from "react";
import { PixelWindow } from "@/components/fantasy";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Quick action definition
 */
export interface QuickActionDef {
  id: string;
  label: string;
  icon: string;
}

/**
 * Default quick actions
 */
const DEFAULT_QUICK_ACTIONS: QuickActionDef[] = [
  { id: "attack", label: "Attack", icon: "ui-zap" },
  { id: "defend", label: "Defend", icon: "ui-lock" },
  { id: "move", label: "Move", icon: "ui-arrow-right" },
  { id: "use", label: "Item", icon: "ui-star" },
];

export interface CommandBarProps {
  /** Callback when text action is submitted */
  onAction?: (action: string) => void;
  /** Callback when quick action is clicked */
  onQuickAction?: (actionId: string) => void;
  /** Quick action definitions */
  quickActions?: QuickActionDef[];
  /** Placeholder text */
  placeholder?: string;
  /** Whether input is disabled */
  disabled?: boolean;
  /** Whether we're waiting for a response */
  loading?: boolean;
  /** Whether it's the player's turn (for visual emphasis) */
  isMyTurn?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * CommandBar - Pixel-styled action input with quick actions
 *
 * Replaces ActionInput with pixel-perfect styling in a PixelWindow.
 * Provides quick action buttons and a text input for free-form actions.
 *
 * @example
 * ```tsx
 * <CommandBar
 *   onAction={(action) => sendToAgent(action)}
 *   onQuickAction={(id) => handleQuickAction(id)}
 *   isMyTurn={true}
 * />
 * ```
 */
export function CommandBar({
  onAction,
  onQuickAction,
  quickActions = DEFAULT_QUICK_ACTIONS,
  placeholder = "What do you do?",
  disabled = false,
  loading = false,
  isMyTurn = false,
  className,
}: CommandBarProps) {
  const [input, setInput] = useState("");

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!input.trim() || disabled || loading) return;
      onAction?.(input.trim());
      setInput("");
    },
    [input, disabled, loading, onAction]
  );

  const handleQuickAction = useCallback(
    (actionId: string) => {
      if (disabled || loading) return;
      onQuickAction?.(actionId);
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
    <PixelWindow variant="simple" className={cn("mt-auto", className)}>
      <div className="space-y-2">
        {/* Quick actions */}
        <div className="flex gap-2 flex-wrap">
          {quickActions.map((action) => (
            <PixelMotion
              key={action.id}
              as="button"
              steps={4}
              duration="fast"
              whileHover={{ y: -2 }}
              whileTap={{ y: 2 }}
              disabled={disabled || loading}
              onClick={() => handleQuickAction(action.id)}
              className={cn(
                "px-3 py-1 font-pixel text-[10px]",
                "inline-flex items-center gap-1",
                "border-2 transition-none",
                disabled || loading
                  ? "opacity-50 cursor-not-allowed"
                  : "hover:border-[var(--accent)]"
              )}
              style={{
                borderColor: "var(--accent)",
                color: "var(--foreground)",
                boxShadow: "2px 2px 0 rgba(0,0,0,0.3)",
              }}
            >
              <Icon name={action.icon} size="xs" aria-hidden />
              {action.label}
            </PixelMotion>
          ))}
        </div>

        {/* Text input */}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isMyTurn ? "It's your turn! " + placeholder : placeholder}
            disabled={disabled || loading}
            className={cn(
              "flex-1 px-2 py-1",
              "font-pixel text-[10px]",
              "bg-[var(--surface)] border-2",
              "focus:outline-none focus:border-[var(--accent)]",
              disabled || loading ? "opacity-50 cursor-not-allowed" : ""
            )}
            style={{
              borderColor: "var(--foreground-muted)",
              color: "var(--foreground)",
            }}
            aria-label="Action input"
          />
          <PixelMotion
            as="button"
            steps={4}
            duration="fast"
            whileTap={{ scale: 0.95 }}
            disabled={disabled || loading || !input.trim()}
            className={cn(
              "px-4 py-1 font-pixel text-[10px]",
              "border-2 transition-none",
              disabled || loading || !input.trim()
                ? "opacity-50 cursor-not-allowed"
                : ""
            )}
            style={{
              background: "var(--accent)",
              borderColor: "var(--accent)",
              color: "var(--accent-foreground)",
            }}
          >
            {loading ? (
              <Icon name="ui-refresh" size="xs" animation="spin" aria-hidden />
            ) : (
              "▸"
            )}
          </PixelMotion>
        </form>

        {/* Loading hint */}
        {loading && (
          <p
            className="font-pixel text-[8px]"
            style={{ color: "var(--foreground-muted)" }}
          >
            Waiting for response...
          </p>
        )}
      </div>
    </PixelWindow>
  );
}

export default CommandBar;
