"use client";

import Link from "next/link";
import { PixelMotion } from "@mythxengine/glyphkit/motion";
import { Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurface } from "@/lib/styles";
import { sessionPlayHref } from "@/lib/flags";

/**
 * Session status types
 */
export type SessionStatus = "active" | "paused" | "ended";

/**
 * Props for SessionCard component
 */
export interface SessionCardProps {
  /** Session ID */
  id: string;
  /** Session display name */
  name: string;
  /** World/setting name */
  worldName?: string;
  /** Current player count */
  playerCount?: number;
  /** Maximum player count */
  maxPlayers?: number;
  /** Session status */
  status?: SessionStatus;
  /** Last activity timestamp */
  lastActivity?: string;
  /** Whether the session is joinable */
  joinable?: boolean;
  /** Join code for the session */
  joinCode?: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Status badge styles
 */
const statusStyles: Record<SessionStatus, { bg: string; text: string; label: string }> = {
  active: {
    bg: "bg-[var(--success)]/20",
    text: "text-[var(--success)]",
    label: "LIVE",
  },
  paused: {
    bg: "bg-[var(--warning)]/20",
    text: "text-[var(--warning)]",
    label: "PAUSED",
  },
  ended: {
    bg: "bg-[var(--foreground-muted)]/20",
    text: "text-[var(--foreground-muted)]",
    label: "ENDED",
  },
};

/**
 * SessionCard - Preview card for a game session
 *
 * Shows session name, world, player count, and status.
 * Links to the session page when clicked.
 *
 * @example
 * ```tsx
 * <SessionCard
 *   id="session-123"
 *   name="The Dragon's Lair"
 *   worldName="Fantasy Realms"
 *   playerCount={3}
 *   maxPlayers={4}
 *   status="active"
 *   joinable
 * />
 * ```
 */
export function SessionCard({
  id,
  name,
  worldName,
  playerCount = 0,
  maxPlayers = 4,
  status = "active",
  lastActivity,
  joinable = false,
  joinCode,
  className,
}: SessionCardProps) {
  const statusStyle = statusStyles[status];
  const isFull = playerCount >= maxPlayers;
  // Only a joinable, active, non-full card is wrapped in a Link below, so
  // only that card should look clickable. A card that can't be joined
  // must not present a pointer cursor.
  const isJoinable = joinable && status === "active" && !isFull;

  const content = (
    <PixelMotion
      steps={4}
      duration="fast"
      whileHover={{ scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      className={cn(
        pixelSurface,
        "rounded-none p-4",
        isJoinable && "cursor-pointer",
        "hover:border-[var(--primary)]/50",
        "transition-none",
        className
      )}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)] truncate">
            {name}
          </h3>
          {worldName && (
            <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mt-0.5">
              {worldName}
            </p>
          )}
        </div>

        {/* Status badge */}
        <span
          className={cn(
            "text-[8px] font-pixel px-2 py-0.5 rounded-none border",
            statusStyle.bg,
            statusStyle.text,
            `border-current/30`
          )}
        >
          {statusStyle.label}
        </span>
      </div>

      {/* Info row */}
      <div className="flex items-center gap-4 text-[10px] font-pixel text-[var(--foreground-muted)]">
        {/* Player count */}
        <div className="flex items-center gap-1.5">
          <Icon name="ui-users" size="xs" aria-hidden />
          <span>
            {playerCount}/{maxPlayers}
          </span>
          {isFull && <span className="text-[var(--warning)]">(FULL)</span>}
        </div>

        {/* Last activity */}
        {lastActivity && (
          <div className="flex items-center gap-1.5">
            <Icon name="ui-clock" size="xs" aria-hidden />
            <span>{lastActivity}</span>
          </div>
        )}

        {/* Join code */}
        {joinCode && (
          <div className="flex items-center gap-1.5 ml-auto">
            <Icon name="ui-key" size="xs" aria-hidden />
            <span className="font-mono text-[var(--primary)]">{joinCode}</span>
          </div>
        )}
      </div>

      {/* Joinable indicator */}
      {isJoinable && (
        <div className="mt-3 pt-3 border-t border-[var(--foreground-muted)]/20">
          <span className="text-[10px] font-pixel text-[var(--success)] flex items-center gap-1.5">
            <Icon name="ui-arrow-right" size="xs" aria-hidden />
            Click to join
          </span>
        </div>
      )}
    </PixelMotion>
  );

  // If joinable and active, wrap in link to the frame-loop play surface
  if (isJoinable) {
    return (
      <Link href={sessionPlayHref(id)} className="block">
        {content}
      </Link>
    );
  }

  return content;
}

/**
 * SessionCardSkeleton - Loading placeholder for SessionCard
 */
export function SessionCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(pixelSurface, "rounded-none p-4", "animate-pixel-pulse", className)}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex-1">
          <div className="h-4 bg-[var(--foreground-muted)]/20 rounded-none w-3/4 mb-2" />
          <div className="h-3 bg-[var(--foreground-muted)]/10 rounded-none w-1/2" />
        </div>
        <div className="h-4 w-12 bg-[var(--foreground-muted)]/20 rounded-none" />
      </div>
      <div className="flex items-center gap-4">
        <div className="h-3 w-16 bg-[var(--foreground-muted)]/10 rounded-none" />
        <div className="h-3 w-20 bg-[var(--foreground-muted)]/10 rounded-none" />
      </div>
    </div>
  );
}
