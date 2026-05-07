"use client";

import { cn } from "@/lib/utils";

/**
 * Connection status types
 */
export type ConnectionState = "connected" | "connecting" | "disconnected" | "error";

/**
 * Props for ConnectionStatus component
 */
export interface ConnectionStatusProps {
  /** Current connection state */
  status: ConnectionState;
  /** Optional label to display */
  label?: string;
  /** Whether to show the label text */
  showLabel?: boolean;
  /** Size variant */
  size?: "sm" | "md";
  /** Additional CSS classes */
  className?: string;
}

/**
 * Get status color classes based on connection state
 */
function getStatusColor(status: ConnectionState): string {
  switch (status) {
    case "connected":
      return "bg-[var(--success)]";
    case "connecting":
      return "bg-[var(--warning)] animate-pixel-pulse";
    case "disconnected":
      return "bg-[var(--error)]";
    case "error":
      return "bg-[var(--error)]";
    default:
      return "bg-[var(--foreground-muted)]";
  }
}

/**
 * Get status text based on connection state
 */
function getStatusText(status: ConnectionState): string {
  switch (status) {
    case "connected":
      return "Connected";
    case "connecting":
      return "Connecting...";
    case "disconnected":
      return "Disconnected";
    case "error":
      return "Error";
    default:
      return "Unknown";
  }
}

/**
 * ConnectionStatus - Indicator for connection state
 *
 * A reusable atom for displaying connection status across views.
 * Shows a colored indicator dot with optional label text.
 *
 * @example
 * ```tsx
 * // Simple indicator only
 * <ConnectionStatus status="connected" />
 *
 * // With label
 * <ConnectionStatus status="connected" showLabel label="Live" />
 *
 * // Using connection context
 * const { isConnected } = useEventBusContext();
 * <ConnectionStatus status={isConnected ? "connected" : "disconnected"} />
 * ```
 */
export function ConnectionStatus({
  status,
  label,
  showLabel = false,
  size = "sm",
  className,
}: ConnectionStatusProps) {
  const displayLabel = label ?? getStatusText(status);
  const indicatorSize = size === "sm" ? "w-2 h-2" : "w-3 h-3";

  return (
    <div
      className={cn("flex items-center gap-2", className)}
      role="status"
      aria-label={`Connection status: ${displayLabel}`}
    >
      {showLabel && (
        <span
          className={cn(
            "text-[var(--foreground-muted)]",
            size === "sm" ? "text-[length:var(--typo-label)]" : "text-[length:var(--typo-body)]"
          )}
        >
          {displayLabel}
        </span>
      )}
      <div
        className={cn(indicatorSize, "rounded-none", getStatusColor(status))}
        title={displayLabel}
      />
    </div>
  );
}

/**
 * ConnectionStatusInline - Inline variant with always-visible label
 *
 * Useful for footer displays where "Live" or "Disconnected" text
 * should always be shown.
 */
export function ConnectionStatusInline({
  status,
  label,
  className,
}: Omit<ConnectionStatusProps, "showLabel" | "size">) {
  const displayLabel = label ?? getStatusText(status);

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
        {displayLabel}
      </span>
      <div
        className={cn(
          "w-2 h-2 rounded-none",
          getStatusColor(status),
          status === "connected" && "animate-pixel-pulse"
        )}
      />
    </div>
  );
}
