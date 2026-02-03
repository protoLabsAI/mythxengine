"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Props for JoinCodeInput component
 */
export interface JoinCodeInputProps {
  /** Callback when a valid code is submitted */
  onJoin?: (code: string) => void | Promise<void>;
  /** Whether to navigate automatically on submit */
  autoNavigate?: boolean;
  /** Placeholder text */
  placeholder?: string;
  /** Whether the input is disabled */
  disabled?: boolean;
  /** Error message to display */
  error?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * JoinCodeInput - Quick join form for entering session codes
 *
 * @example
 * ```tsx
 * <JoinCodeInput
 *   onJoin={(code) => joinSession(code)}
 *   placeholder="Enter join code..."
 * />
 * ```
 */
export function JoinCodeInput({
  onJoin,
  autoNavigate = true,
  placeholder = "Enter join code",
  disabled = false,
  error,
  className,
}: JoinCodeInputProps) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState<string | undefined>();

  const displayError = error || localError;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const code = value.trim().toUpperCase();

      if (!code) {
        setLocalError("Please enter a code");
        return;
      }

      // Basic validation - codes are typically 6 alphanumeric characters
      if (!/^[A-Z0-9]{4,8}$/.test(code)) {
        setLocalError("Invalid code format");
        return;
      }

      setLocalError(undefined);
      setLoading(true);

      try {
        // Call the onJoin callback if provided (await in case it's async)
        await onJoin?.(code);

        // Navigate to session if autoNavigate is enabled
        if (autoNavigate) {
          // In a real app, we'd look up the session by code first
          await router.push(`/world/default/session/${code.toLowerCase()}`);
        }
      } catch (err) {
        console.error("[JoinCodeInput] Failed to join session:", err);
        setLocalError("Failed to join session");
      } finally {
        setLoading(false);
      }
    },
    [value, onJoin, autoNavigate, router]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        handleSubmit(e);
      }
    },
    [handleSubmit]
  );

  return (
    <div className={cn("w-full", className)}>
      <form onSubmit={handleSubmit}>
        <div
          className={cn(
            "flex items-stretch",
            pixelSurface,
            "rounded-none overflow-hidden",
            displayError && "border-[var(--destructive)]/50"
          )}
        >
          {/* Icon prefix */}
          <div className="flex items-center px-3 border-r-2 border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]">
            <Icon
              name="ui-key"
              size="sm"
              className="text-[var(--foreground-muted)]"
              aria-hidden
            />
          </div>

          {/* Input */}
          <input
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value.toUpperCase());
              setLocalError(undefined);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || loading}
            maxLength={8}
            className={cn(
              "flex-1 px-4 py-3",
              "bg-transparent",
              "text-[var(--foreground)] placeholder-[var(--foreground-muted)]",
              "font-pixel text-sm tracking-widest",
              "focus:outline-none",
              "min-h-[44px]",
              "uppercase",
              (disabled || loading) && "opacity-50 cursor-not-allowed"
            )}
            aria-label="Session join code"
          />

          {/* Submit button */}
          <PixelMotion
            as="button"
            type="submit"
            steps={4}
            duration="fast"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            disabled={disabled || loading || !value.trim()}
            className={cn(
              "px-4 py-3",
              "bg-[var(--primary)] text-[var(--primary-foreground)]",
              "font-pixel text-xs",
              "border-l-2 border-[var(--foreground-muted)]/30",
              "min-h-[44px] min-w-[80px]",
              "inline-flex items-center justify-center gap-2",
              "transition-none",
              (disabled || loading || !value.trim())
                ? "opacity-50 cursor-not-allowed"
                : "hover:bg-[var(--primary)]/90"
            )}
          >
            {loading ? (
              <Icon name="ui-refresh" size="sm" animation="spin" aria-hidden />
            ) : (
              <>
                <span>JOIN</span>
                <Icon name="ui-arrow-right" size="xs" aria-hidden />
              </>
            )}
          </PixelMotion>
        </div>

        {/* Error message */}
        {displayError && (
          <p className="mt-2 text-[10px] font-pixel text-[var(--destructive)] flex items-center gap-1.5">
            <Icon name="ui-warning" size="xs" aria-hidden />
            {displayError}
          </p>
        )}
      </form>

      {/* Help text */}
      <p className="mt-2 text-[10px] font-pixel text-[var(--foreground-muted)]">
        Enter the 4-8 character code shared by the GM
      </p>
    </div>
  );
}
