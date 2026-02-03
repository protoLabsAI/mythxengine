"use client";

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";

export interface FriendComputerMessageProps {
  /** Message content */
  message: string;
  /** Message type/severity */
  type?: "announcement" | "warning" | "mandatory" | "treason";
  /** Show typing animation */
  animated?: boolean;
  /** Show Friend Computer logo */
  showLogo?: boolean;
  /** Auto-dismiss after ms (0 = no auto-dismiss) */
  autoDismissMs?: number;
  /** Callback when dismissed */
  onDismiss?: () => void;
  /** Additional class names */
  className?: string;
}

/**
 * FriendComputerMessage - Alpha Complex announcement display
 *
 * Displays messages from Friend Computer with appropriate styling
 * for different message types. Supports typing animation and
 * auto-dismiss functionality.
 *
 * @example
 * ```tsx
 * <FriendComputerMessage
 *   type="mandatory"
 *   message="Happiness is mandatory. Unhappiness is treason."
 *   animated
 * />
 * ```
 */
export function FriendComputerMessage({
  message,
  type = "announcement",
  animated = false,
  showLogo = true,
  autoDismissMs = 0,
  onDismiss,
  className,
}: FriendComputerMessageProps) {
  const [displayedText, setDisplayedText] = useState(animated ? "" : message);
  const [isComplete, setIsComplete] = useState(!animated);

  const typeConfig = {
    announcement: {
      headerBg: "var(--color-blue)",
      headerText: "#ffffff",
      label: "ANNOUNCEMENT",
      icon: "\uD83D\uDCE2",
    },
    warning: {
      headerBg: "var(--color-yellow)",
      headerText: "#000000",
      label: "WARNING",
      icon: "\u26A0\uFE0F",
    },
    mandatory: {
      headerBg: "var(--color-red)",
      headerText: "#ffffff",
      label: "MANDATORY NOTICE",
      icon: "\u203C\uFE0F",
    },
    treason: {
      headerBg: "#000000",
      headerText: "var(--color-red)",
      label: "TREASON DETECTED",
      icon: "\uD83D\uDEA8",
    },
  };

  const config = typeConfig[type];

  // Typing animation
  useEffect(() => {
    if (!animated) {
      setDisplayedText(message);
      setIsComplete(true);
      return;
    }

    setDisplayedText("");
    setIsComplete(false);

    let index = 0;
    const intervalId = setInterval(() => {
      if (index < message.length) {
        setDisplayedText(message.slice(0, index + 1));
        index++;
      } else {
        clearInterval(intervalId);
        setIsComplete(true);
      }
    }, 30);

    return () => clearInterval(intervalId);
  }, [message, animated]);

  // Auto-dismiss
  useEffect(() => {
    if (autoDismissMs > 0 && isComplete) {
      const timeoutId = setTimeout(() => {
        onDismiss?.();
      }, autoDismissMs);

      return () => clearTimeout(timeoutId);
    }
  }, [autoDismissMs, isComplete, onDismiss]);

  return (
    <div
      className={cn("border-2 shadow-pixel-raised", className)}
      style={{
        background: "var(--surface)",
        borderColor: config.headerBg,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-2"
        style={{ background: config.headerBg }}
      >
        <div className="flex items-center gap-2">
          <span>{config.icon}</span>
          <span
            className="font-pixel text-[10px]"
            style={{ color: config.headerText }}
          >
            {config.label}
          </span>
        </div>
        {showLogo && (
          <span
            className="font-pixel text-[8px]"
            style={{ color: config.headerText }}
          >
            FRIEND COMPUTER
          </span>
        )}
      </div>

      {/* Message body */}
      <div className="p-4">
        {showLogo && (
          <div className="text-center mb-4">
            <div
              className="inline-block w-16 h-16 rounded-full border-4 flex items-center justify-center"
              style={{
                borderColor: "var(--color-red)",
                background: "var(--surface-elevated)",
              }}
            >
              <span className="text-3xl">\uD83D\uDC41\uFE0F</span>
            </div>
          </div>
        )}

        <p
          className="text-center text-lg"
          style={{ color: "var(--foreground)" }}
        >
          {displayedText}
          {!isComplete && (
            <span
              className="inline-block w-2 h-5 ml-1 animate-pixel-blink"
              style={{ background: "var(--foreground)" }}
            />
          )}
        </p>

        {/* Footer */}
        <div
          className="mt-4 pt-4 border-t text-center"
          style={{ borderColor: "var(--foreground-muted)" }}
        >
          <p
            className="font-pixel text-[8px] uppercase"
            style={{ color: "var(--foreground-muted)" }}
          >
            The Computer is your friend. Trust The Computer.
          </p>
        </div>
      </div>

      {/* Dismiss button */}
      {onDismiss && isComplete && (
        <button
          onClick={onDismiss}
          className="w-full py-2 font-pixel text-[10px] uppercase border-t-2"
          style={{
            background: config.headerBg,
            color: config.headerText,
            borderColor: config.headerBg,
          }}
        >
          ACKNOWLEDGE
        </button>
      )}
    </div>
  );
}

export default FriendComputerMessage;
