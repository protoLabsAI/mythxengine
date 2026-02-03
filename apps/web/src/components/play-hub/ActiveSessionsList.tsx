"use client";

import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { SessionCard, SessionCardSkeleton, type SessionCardProps } from "./SessionCard";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Session data for display
 */
export type SessionData = Omit<SessionCardProps, "onClick" | "className">;

/**
 * Props for ActiveSessionsList component
 */
export interface ActiveSessionsListProps {
  /** List of sessions to display */
  sessions: SessionData[];
  /** Whether the list is loading */
  loading?: boolean;
  /** Error message */
  error?: string;
  /** Empty state message */
  emptyMessage?: string;
  /** Click handler for sessions */
  onSessionClick?: (sessionId: string) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ActiveSessionsList - Grid of joinable game sessions
 *
 * Shows active and recent sessions in a responsive grid layout.
 *
 * @example
 * ```tsx
 * <ActiveSessionsList
 *   sessions={activeSessions}
 *   loading={isLoading}
 *   onSessionClick={(id) => navigate(`/session/${id}`)}
 * />
 * ```
 */
export function ActiveSessionsList({
  sessions,
  loading = false,
  error,
  emptyMessage = "No active sessions found",
  onSessionClick,
  className,
}: ActiveSessionsListProps) {
  // Loading state - show skeleton cards
  if (loading) {
    return (
      <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
        {Array.from({ length: 6 }).map((_, i) => (
          <SessionCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className={cn(
          pixelSurface,
          "rounded-none p-6 text-center",
          className
        )}
      >
        <Icon
          name="ui-warning"
          size="lg"
          className="mx-auto mb-3 text-[var(--destructive)]"
        />
        <p className="font-pixel text-sm text-[var(--destructive)]">{error}</p>
        <p className="mt-2 text-[10px] font-pixel text-[var(--foreground-muted)]">
          Try refreshing the page
        </p>
      </div>
    );
  }

  // Empty state
  if (sessions.length === 0) {
    return (
      <div
        className={cn(
          pixelSurface,
          "rounded-none p-8 text-center",
          className
        )}
      >
        <Icon
          name="ui-users"
          size="lg"
          className="mx-auto mb-3 text-[var(--foreground-muted)]/50"
        />
        <p className="font-pixel text-sm text-[var(--foreground-muted)]">
          {emptyMessage}
        </p>
        <p className="mt-2 text-[10px] font-pixel text-[var(--foreground-muted)]/70">
          Start a new session or enter a join code above
        </p>
      </div>
    );
  }

  // Sessions grid
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {sessions.map((session) => (
        <SessionCard
          key={session.id}
          {...session}
          onClick={onSessionClick ? () => onSessionClick(session.id) : undefined}
        />
      ))}
    </div>
  );
}

/**
 * ActiveSessionsHeader - Section header for the sessions list
 */
export function ActiveSessionsHeader({
  title = "Active Sessions",
  count,
  className,
}: {
  title?: string;
  count?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between mb-4", className)}>
      <h2 className="font-pixel text-sm text-[var(--foreground)] flex items-center gap-2">
        <Icon name="ui-play" size="sm" className="text-[var(--success)]" aria-hidden />
        {title}
        {count !== undefined && (
          <span className="text-[var(--foreground-muted)]">({count})</span>
        )}
      </h2>
    </div>
  );
}
