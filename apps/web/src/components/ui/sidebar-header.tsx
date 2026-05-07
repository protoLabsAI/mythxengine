"use client";

import { cn } from "@/lib/utils";
import { ConnectionStatus, type ConnectionState } from "./connection-status";

/**
 * Props for SidebarHeader component
 */
export interface SidebarHeaderProps {
  /** Header title */
  title: string;
  /** Optional icon to display before title */
  icon?: React.ReactNode;
  /** Optional action button */
  action?: {
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
  };
  /** Visual variant */
  variant?: "default" | "compact" | "pixel";
  /** Connection status to display */
  connectionStatus?: ConnectionState;
  /** Additional content (like TimeTrackerInline) */
  children?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SidebarHeader - Reusable header for sidebar panels
 *
 * Consolidates the common sidebar header pattern used across views.
 * Supports title, optional icon/action, and connection status indicator.
 *
 * @example
 * ```tsx
 * // Simple header
 * <SidebarHeader title="GM View" connectionStatus="connected" />
 *
 * // With children (e.g., TimeTracker)
 * <SidebarHeader title="SOLO" variant="pixel" connectionStatus="connected">
 *   <TimeTrackerInline time={time} />
 * </SidebarHeader>
 *
 * // With action button
 * <SidebarHeader
 *   title="Party"
 *   action={{ label: "Add", onClick: () => openAddDialog() }}
 * />
 * ```
 */
export function SidebarHeader({
  title,
  icon,
  action,
  variant = "default",
  connectionStatus,
  children,
  className,
}: SidebarHeaderProps) {
  const isPixel = variant === "pixel";
  const isCompact = variant === "compact";

  return (
    <div
      className={cn(
        "flex items-center justify-between",
        isPixel
          ? "px-3 py-2 border-b-4 border-[var(--primary)]"
          : "px-3 py-2 border-b border-[var(--foreground-muted)]/30",
        isCompact && "py-1.5",
        className
      )}
    >
      {/* Left: Title with optional icon */}
      <div className="flex items-center gap-2">
        {icon}
        <span
          className={cn(
            isPixel
              ? "font-pixel text-[length:var(--typo-label)] text-[var(--primary)]"
              : "text-[length:var(--typo-label)] text-[var(--foreground-muted)] uppercase"
          )}
        >
          {title}
        </span>
      </div>

      {/* Center: Optional children (e.g., TimeTracker) */}
      {children}

      {/* Right: Action button or connection status */}
      <div className="flex items-center gap-2">
        {action && (
          <button
            onClick={action.onClick}
            className={cn(
              "flex items-center gap-1 text-[length:var(--typo-label)]",
              isPixel
                ? "font-pixel text-[var(--primary)] hover:text-[var(--primary-hover)]"
                : "text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
            )}
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        )}
        {connectionStatus && <ConnectionStatus status={connectionStatus} size="sm" />}
      </div>
    </div>
  );
}
