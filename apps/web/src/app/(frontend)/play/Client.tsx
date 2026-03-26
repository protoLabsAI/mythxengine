"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type SessionData, type SessionStatus } from "@/components/play-hub";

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
  return (
    typeof status === "string" && VALID_SESSION_STATUSES.includes(status as SessionData["status"])
  );
}

/**
 * PlayPageClient - Play Hub (solo/local)
 *
 * Hub screen for starting and resuming solo sessions.
 * Uses GameMenuLayout for viewport constraints.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │  PLAY HUB                                │
 * ├──────────────────────────────────────────┤
 * │  ┌─────────────────────────────────────┐ │
 * │  │ Solo Adventure | Create World | ... │ │
 * │  └─────────────────────────────────────┘ │
 * │                                          │
 * │  YOUR SESSIONS                           │
 * │  ├─ Dragon's Lair  (Hexburn)            │
 * │  ├─ Dark Corridor  (Bar Citizen)        │
 * │  └─ ...                                 │
 * └──────────────────────────────────────────┘
 * ```
 */
export function PlayPageClient() {
  const [allSessions, setAllSessions] = useState<SessionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();

  // Fetch all sessions from API (single request — solo/local app, no multiplayer status)
  useEffect(() => {
    const controller = new AbortController();

    const fetchSessions = async () => {
      try {
        const response = await fetch("/api/sessions", { signal: controller.signal });

        if (!response.ok) {
          const errorText = await response.text().catch(() => response.statusText);
          throw new Error(`Sessions API error (${response.status}): ${errorText}`);
        }

        const json = await response.json();
        const result = SessionsResponseSchema.safeParse(json);

        if (!result.success) {
          console.error("[PlayPage] Sessions validation failed:", result.error.issues);
        } else if (!controller.signal.aborted) {
          const sessionList: SessionData[] = result.data.sessions.map((s) => ({
            id: s.id,
            name: s.name,
            worldName: s.worldName ?? "Unknown World",
            playerCount: s.playerCount ?? 0,
            maxPlayers: s.maxPlayers ?? 5,
            status: isValidSessionStatus(s.status) ? s.status : "active",
            lastActivity: s.lastActivity ?? "Unknown",
            joinable: false,
          }));
          setAllSessions(sessionList);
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

  const [joinCode, setJoinCode] = useState("");

  const router = useRouter();
  const handleSessionClick = (sessionId: string) => {
    router.push(`/solo/${sessionId}`);
  };

  const handleJoinGame = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length === 6) {
      router.push(`/join?code=${code}`);
    }
  };

  return (
    <GameMenuLayout preset="retro" frameVariant="simple" screenEffect="none">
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
            <span className="font-pixel text-sm text-[var(--primary)]">PLAY HUB</span>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              MENU
            </Link>
            <Link
              href="/dashboard"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              STATUS
            </Link>
            <Link
              href="/worlds"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              WORLDS
            </Link>
          </nav>
        </header>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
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

          {/* Your Sessions */}
          <PixelWindow title="YOUR SESSIONS" variant="simple">
            <ScrollArea variant="pixel" className="max-h-72">
              {loading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <SessionSkeleton key={i} />
                  ))}
                </div>
              ) : error ? (
                <ErrorState message={error} />
              ) : allSessions.length > 0 ? (
                <div className="space-y-2">
                  {allSessions.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      onClick={() => handleSessionClick(session.id)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  message="No sessions yet"
                  action={{ label: "Start Solo Adventure", href: "/solo/new" }}
                />
              )}
            </ScrollArea>
          </PixelWindow>

          {/* Join Game */}
          <PixelWindow title="JOIN GAME" variant="simple">
            <div className="py-4 px-2">
              <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)] mb-3 text-center")}>
                Enter a code from your GM to join their session
              </p>
              <div className="flex gap-2 items-center justify-center">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.slice(0, 6))}
                  onKeyDown={(e) => e.key === "Enter" && handleJoinGame()}
                  placeholder="XXXXXX"
                  maxLength={6}
                  className={cn(
                    "font-pixel text-sm text-[var(--foreground)] text-center uppercase",
                    "bg-[var(--background)] border-2 border-[var(--foreground-muted)]/40",
                    "focus:border-[var(--primary)] focus:outline-none",
                    "w-28 px-2 py-1.5 tracking-widest"
                  )}
                />
                <button
                  onClick={handleJoinGame}
                  disabled={joinCode.trim().length !== 6}
                  className={cn(
                    "font-pixel text-xs px-4 py-1.5",
                    "border-2 border-[var(--primary)]",
                    "text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--background)]",
                    "disabled:opacity-40 disabled:cursor-not-allowed",
                    "transition-colors"
                  )}
                >
                  JOIN
                </button>
              </div>
            </div>
          </PixelWindow>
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
        <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>{description}</span>
      </PixelMotion>
    </Link>
  );
}

/**
 * Session row component
 */
function SessionRow({ session, onClick }: { session: SessionData; onClick: () => void }) {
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
        <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
          {session.worldName}
        </span>
      </div>
      {session.lastActivity && (
        <span className={cn(typo.secondary, "text-[var(--foreground-muted)] shrink-0")}>
          {session.lastActivity}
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
      <p className={cn(typo.bodyPixel, "text-[var(--destructive)]")}>{message}</p>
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
      <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)] mb-2")}>{message}</p>
      {action && (
        <Link
          href={action.href}
          className={cn(typo.bodyPixel, "text-[var(--primary)] hover:underline")}
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}
