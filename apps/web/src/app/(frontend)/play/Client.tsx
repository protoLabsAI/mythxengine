"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  JoinCodeInput,
  type SessionData,
  type SessionStatus,
} from "@/components/play-hub";

/**
 * Zod schema for API response validation
 */
const SessionApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  worldName: z.string().optional(),
  playerCount: z.number().optional(),
  maxPlayers: z.number().optional(),
  status: z.string().optional(),
  lastActivity: z.string().optional(),
  joinable: z.boolean().optional(),
  joinCode: z.string().optional(),
});

const SessionsResponseSchema = z.object({
  sessions: z.array(SessionApiSchema),
  total: z.number().optional(),
});

/**
 * Valid session status values
 */
const VALID_SESSION_STATUSES: SessionData["status"][] = ["active", "paused", "ended"];

function isValidSessionStatus(status: unknown): status is SessionData["status"] {
  return typeof status === "string" && VALID_SESSION_STATUSES.includes(status as SessionData["status"]);
}

/**
 * PlayPageClient - Multiplayer Lobby
 *
 * Retro game lobby screen for joining and creating sessions.
 * Uses GameMenuLayout for viewport constraints.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │  MULTIPLAYER LOBBY                       │
 * ├──────────────────────────────────────────┤
 * │  ┌─────────────────────────────────────┐ │
 * │  │ ENTER JOIN CODE: [____-____]        │ │
 * │  └─────────────────────────────────────┘ │
 * │                                          │
 * │  AVAILABLE GAMES                         │
 * │  ├─ Dragon's Lair (2/4 players)         │
 * │  ├─ Starship Omega (3/6 players)        │
 * │  └─ Castle Siege (1/4 players)          │
 * │                                          │
 * │  ┌────────────────┐  ┌────────────────┐ │
 * │  │ SOLO PLAY      │  │ CREATE WORLD   │ │
 * │  └────────────────┘  └────────────────┘ │
 * └──────────────────────────────────────────┘
 * ```
 */
export function PlayPageClient() {
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [recentSessions, setRecentSessions] = useState<SessionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();

  // Fetch sessions from API
  useEffect(() => {
    const controller = new AbortController();

    const fetchSessions = async () => {
      try {
        // Fetch active sessions
        const activeResponse = await fetch("/api/sessions?status=active", { signal: controller.signal });

        if (!activeResponse.ok) {
          const errorText = await activeResponse.text().catch(() => activeResponse.statusText);
          throw new Error(`Active sessions API error (${activeResponse.status}): ${errorText}`);
        }

        const activeJson = await activeResponse.json();
        const activeResult = SessionsResponseSchema.safeParse(activeJson);

        if (!activeResult.success) {
          console.error("[PlayPage] Active sessions validation failed:", activeResult.error.issues);
        } else if (!controller.signal.aborted) {
          const activeSessions: SessionData[] = activeResult.data.sessions.map((s) => ({
            id: s.id,
            name: s.name,
            worldName: s.worldName ?? "Unknown World",
            playerCount: s.playerCount ?? 0,
            maxPlayers: s.maxPlayers ?? 5,
            status: isValidSessionStatus(s.status) ? s.status : "active",
            lastActivity: s.lastActivity ?? "Unknown",
            joinable: s.joinable ?? false,
            joinCode: s.joinCode,
          }));
          setSessions(activeSessions);
        }

        // Fetch recent (paused) sessions
        const recentResponse = await fetch("/api/sessions?status=paused", { signal: controller.signal });

        if (!recentResponse.ok) {
          const errorText = await recentResponse.text().catch(() => recentResponse.statusText);
          throw new Error(`Recent sessions API error (${recentResponse.status}): ${errorText}`);
        }

        const recentJson = await recentResponse.json();
        const recentResult = SessionsResponseSchema.safeParse(recentJson);

        if (!recentResult.success) {
          console.error("[PlayPage] Recent sessions validation failed:", recentResult.error.issues);
        } else if (!controller.signal.aborted) {
          const recentSessionsList: SessionData[] = recentResult.data.sessions.map((s) => ({
            id: s.id,
            name: s.name,
            worldName: s.worldName ?? "Unknown World",
            playerCount: s.playerCount ?? 0,
            maxPlayers: s.maxPlayers ?? 5,
            status: isValidSessionStatus(s.status) ? s.status : "paused",
            lastActivity: s.lastActivity ?? "Unknown",
            joinable: false,
          }));
          setRecentSessions(recentSessionsList);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("[PlayPage] Failed to load sessions:", err);
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load sessions");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchSessions();

    return () => {
      controller.abort();
    };
  }, []);

  const handleJoinCode = (code: string) => {
    console.log("[PlayHub] Join code submitted:", code);
  };

  const handleSessionClick = (sessionId: string) => {
    console.log("[PlayHub] Session clicked:", sessionId);
  };

  return (
    <GameMenuLayout preset="standard" frameVariant="simple" screenEffect="none">
      <div className="h-full flex flex-col overflow-hidden">
        {/* Header Bar */}
        <header
          className={cn(
            "px-4 py-3 flex items-center justify-between",
            "border-b-4 border-[var(--primary)]",
            "bg-[var(--surface)]"
          )}
        >
          <div className="flex items-center gap-3">
            <Icon name="ui-play" size="sm" className="text-[var(--primary)]" />
            <span className="font-pixel text-sm text-[var(--primary)]">MULTIPLAYER LOBBY</span>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/"
              className="font-pixel text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              MENU
            </Link>
            <Link
              href="/dashboard"
              className="font-pixel text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              STATUS
            </Link>
            <Link
              href="/worlds"
              className="font-pixel text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              WORLDS
            </Link>
          </nav>
        </header>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col" style={{ gap: "var(--spacing-3, 24px)" }}>
          {/* Quick Join Section */}
          <PixelWindow title="QUICK JOIN" variant="default">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1">
                <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                  Enter a session code to join an existing game
                </p>
              </div>
              <div className="sm:w-72">
                <JoinCodeInput onJoin={handleJoinCode} />
              </div>
            </div>
          </PixelWindow>

          {/* Quick Actions Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <QuickActionCard
              href="/solo/new"
              icon="ui-user"
              label="Solo Adventure"
              description="Play alone with AI"
              accent="primary"
            />
            <QuickActionCard
              href="/generate"
              icon="ui-star"
              label="Create World"
              description="Generate new world"
              accent="accent"
            />
            <QuickActionCard
              href="/worlds"
              icon="ui-globe"
              label="Browse Worlds"
              description="Explore world packs"
              accent="secondary"
            />
          </div>

          {/* Available Games */}
          <PixelWindow title="AVAILABLE GAMES" variant="simple" className="flex-1 min-h-0">
            <ScrollArea variant="pixel" className="max-h-64">
              {loading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <SessionSkeleton key={i} />
                  ))}
                </div>
              ) : error ? (
                <ErrorState message={error} />
              ) : sessions.length > 0 ? (
                <div className="space-y-2">
                  {sessions.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      onClick={() => handleSessionClick(session.id)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  message="No active games available"
                  action={{ label: "Start Solo", href: "/solo/new" }}
                />
              )}
            </ScrollArea>
          </PixelWindow>

          {/* Recent Sessions */}
          {recentSessions.length > 0 && (
            <PixelWindow title="YOUR SESSIONS" variant="simple">
              <div className="space-y-2">
                {recentSessions.slice(0, 3).map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    onClick={() => handleSessionClick(session.id)}
                  />
                ))}
              </div>
            </PixelWindow>
          )}
        </div>
      </div>
    </GameMenuLayout>
  );
}

/**
 * Quick action card
 */
function QuickActionCard({
  href,
  icon,
  label,
  description,
  accent,
}: {
  href: string;
  icon: string;
  label: string;
  description: string;
  accent: "primary" | "accent" | "secondary";
}) {
  const accentColors = {
    primary: "hover:border-[var(--primary)]/50",
    accent: "hover:border-[var(--accent)]/50",
    secondary: "hover:border-[var(--secondary)]/50",
  };

  const iconColors = {
    primary: "text-[var(--primary)]",
    accent: "text-[var(--accent)]",
    secondary: "text-[var(--secondary)]",
  };

  return (
    <Link href={href}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className={cn(
          "flex flex-col items-center p-4",
          "border-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]",
          "cursor-pointer text-center",
          accentColors[accent]
        )}
      >
        <Icon name={icon} size="md" className={cn(iconColors[accent], "mb-2")} />
        <span className="font-pixel text-xs text-[var(--foreground)]">{label}</span>
        <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">{description}</span>
      </PixelMotion>
    </Link>
  );
}

/**
 * Session row component
 */
function SessionRow({
  session,
  onClick,
}: {
  session: SessionData;
  onClick: () => void;
}) {
  const statusColors: Record<SessionStatus, string> = {
    active: "bg-[var(--success)]",
    paused: "bg-[var(--warning)]",
    ended: "bg-[var(--foreground-muted)]",
  };

  return (
    <PixelMotion
      steps={4}
      duration="fast"
      whileHover={{ scale: 1.01 }}
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 p-3",
        "border border-[var(--foreground-muted)]/20",
        "hover:border-[var(--primary)]/50",
        "cursor-pointer"
      )}
    >
      <div className={cn("w-2 h-2", session.status && statusColors[session.status])} />
      <div className="flex-1 min-w-0">
        <span className="block font-pixel text-xs text-[var(--foreground)] truncate">
          {session.name}
        </span>
        <span className="block font-pixel text-[8px] text-[var(--foreground-muted)]">
          {session.worldName}
        </span>
      </div>
      <div className="text-right">
        <span className="block font-pixel text-[10px] text-[var(--foreground)]">
          {session.playerCount}/{session.maxPlayers}
        </span>
        <span className="block font-pixel text-[8px] text-[var(--foreground-muted)]">
          players
        </span>
      </div>
      {session.joinable && (
        <span className="font-pixel text-[8px] text-[var(--success)] px-2 py-1 bg-[var(--success)]/10 border border-[var(--success)]/30">
          JOIN
        </span>
      )}
    </PixelMotion>
  );
}

/**
 * Session skeleton
 */
function SessionSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 border border-[var(--foreground-muted)]/10">
      <div className="w-2 h-2 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
      <div className="flex-1">
        <div className="h-4 w-32 bg-[var(--foreground-muted)]/20 animate-pixel-pulse mb-1" />
        <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
      </div>
      <div className="w-12 h-8 bg-[var(--foreground-muted)]/10 animate-pixel-pulse" />
    </div>
  );
}

/**
 * Error state
 */
function ErrorState({ message }: { message: string }) {
  return (
    <div className="text-center py-6">
      <Icon name="ui-alert-triangle" size="md" className="mx-auto mb-2 text-[var(--destructive)]" />
      <p className="font-pixel text-[10px] text-[var(--destructive)]">{message}</p>
    </div>
  );
}

/**
 * Empty state
 */
function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="text-center py-6">
      <Icon name="ui-inbox" size="md" className="mx-auto mb-2 text-[var(--foreground-muted)]/50" />
      <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mb-2">{message}</p>
      {action && (
        <Link
          href={action.href}
          className="font-pixel text-[10px] text-[var(--primary)] hover:underline"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
