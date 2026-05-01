"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { useSettingsHotkey } from "@/components/settings/SettingsHotkeyProvider";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { formatRelativeTime } from "@/lib/date-utils";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SessionCardSkeleton, type SessionData, type SessionStatus } from "@/components/play-hub";

/**
 * Zod schemas for API response validation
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
});

const SessionsResponseSchema = z.object({
  sessions: z.array(SessionApiSchema),
  total: z.number().optional(),
});

const WorldApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  genre: z.string().optional(),
  sessionsCount: z.number().optional(),
  updatedAt: z.string().optional(),
});

const WorldsResponseSchema = z.object({
  worlds: z.array(WorldApiSchema),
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
 * World data from API
 */
interface WorldData {
  id: string;
  name: string;
  genre: string;
  sessionsCount: number;
  lastModified: string;
}

/**
 * Stats data for display
 */
interface StatsData {
  sessions: number;
  characters: number;
  worlds: number;
  hoursPlayed: number;
}

/**
 * DashboardClient - Status Screen / Save Files
 *
 * Retro RPG-style dashboard showing player stats, recent adventures,
 * and quick actions. Uses GameMenuLayout for viewport constraints.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │  STATUS                      DAY 42 12:00│
 * ├──────────────────────────────────────────┤
 * │  ┌─────────────┐  ┌─────────────────────┐│
 * │  │ STATS       │  │ RECENT ADVENTURES   ││
 * │  │ Sessions: 5 │  │ > Dragon's Lair     ││
 * │  │ Worlds: 3   │  │   Misty Mountains   ││
 * │  │ Chars: 2    │  │   Dark Forest       ││
 * │  └─────────────┘  └─────────────────────┘│
 * │  ┌─────────────────────────────────────┐ │
 * │  │ QUICK ACTIONS                       │ │
 * │  │ [Continue]  [New Solo]  [Worlds]    │ │
 * │  └─────────────────────────────────────┘ │
 * └──────────────────────────────────────────┘
 * ```
 */
export function DashboardClient() {
  const { openSettings } = useSettingsHotkey();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatsData>({
    sessions: 0,
    characters: 0,
    worlds: 0,
    hoursPlayed: 0,
  });
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [worlds, setWorlds] = useState<WorldData[]>([]);

  // Fetch data from APIs
  useEffect(() => {
    const controller = new AbortController();

    const fetchData = async () => {
      try {
        // Fetch sessions
        const sessionsResponse = await fetch("/api/sessions", { signal: controller.signal });
        let sessionsList: SessionData[] = [];

        if (!sessionsResponse.ok) {
          console.error(
            "[Dashboard] Sessions API error:",
            sessionsResponse.status,
            sessionsResponse.statusText
          );
        } else {
          const sessionsJson = await sessionsResponse.json();
          const sessionsResult = SessionsResponseSchema.safeParse(sessionsJson);

          if (!sessionsResult.success) {
            console.error("[Dashboard] Sessions validation failed:", sessionsResult.error.issues);
          } else {
            sessionsList = sessionsResult.data.sessions.map((s) => ({
              id: s.id,
              name: s.name,
              worldName: s.worldName ?? "Unknown World",
              playerCount: s.playerCount ?? 0,
              maxPlayers: s.maxPlayers ?? 5,
              status: isValidSessionStatus(s.status) ? s.status : "active",
              lastActivity: s.lastActivity ?? "Unknown",
              joinable: s.joinable ?? false,
            }));
          }
        }

        if (!controller.signal.aborted) {
          setSessions(sessionsList);
        }

        // Fetch worlds
        const worldsResponse = await fetch("/api/worlds", { signal: controller.signal });
        let worldsList: WorldData[] = [];

        if (!worldsResponse.ok) {
          console.error(
            "[Dashboard] Worlds API error:",
            worldsResponse.status,
            worldsResponse.statusText
          );
        } else {
          const worldsJson = await worldsResponse.json();
          const worldsResult = WorldsResponseSchema.safeParse(worldsJson);

          if (!worldsResult.success) {
            console.error("[Dashboard] Worlds validation failed:", worldsResult.error.issues);
          } else {
            worldsList = worldsResult.data.worlds.map((w) => ({
              id: w.id,
              name: w.name,
              genre: w.genre ?? "fantasy",
              sessionsCount: w.sessionsCount ?? 0,
              lastModified: formatRelativeTime(w.updatedAt),
            }));
          }
        }

        if (!controller.signal.aborted) {
          setWorlds(worldsList);
          setStats({
            sessions: sessionsList.length,
            characters: 0, // TODO: Fetch from character API
            worlds: worldsList.length,
            hoursPlayed: 0, // TODO: Calculate from session data
          });
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        console.error("[Dashboard] Failed to fetch data:", err);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      controller.abort();
    };
  }, []);

  // Get most recent session for "Continue" button
  const recentSession = sessions[0];

  return (
    <GameMenuLayout useSettings>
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
            <Icon name="ui-home" size="sm" className="text-[var(--primary)]" />
            <span className="font-pixel text-[length:var(--typo-heading)] text-[var(--primary)]">
              STATUS
            </span>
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
              href="/play"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              PLAY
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
            <button
              onClick={() => openSettings()}
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
              aria-label="Open settings"
            >
              SETTINGS
            </button>
          </nav>
        </header>

        {/* Main Content */}
        <div className="flex-1 overflow-y-auto p-4" style={{ gap: "var(--spacing-3, 24px)" }}>
          <div
            className="grid grid-cols-1 md:grid-cols-2 h-full"
            style={{ gap: "var(--spacing-3, 24px)" }}
          >
            {/* Left Column - Stats & Quick Actions */}
            <div className="flex flex-col" style={{ gap: "var(--spacing-2, 16px)" }}>
              {/* Stats Panel */}
              <PixelWindow title="ADVENTURER STATS" variant="default">
                <div className="grid grid-cols-2 gap-4">
                  <StatItem
                    label="Sessions"
                    value={stats.sessions}
                    icon="ui-play"
                    loading={loading}
                  />
                  <StatItem label="Worlds" value={stats.worlds} icon="ui-globe" loading={loading} />
                  <StatItem
                    label="Characters"
                    value={stats.characters}
                    icon="ui-users"
                    loading={loading}
                  />
                  <StatItem
                    label="Hours"
                    value={stats.hoursPlayed}
                    icon="ui-clock"
                    loading={loading}
                  />
                </div>
              </PixelWindow>

              {/* Quick Actions */}
              <PixelWindow title="QUICK ACTIONS" variant="simple">
                <div className="flex flex-col" style={{ gap: "var(--spacing-2, 16px)" }}>
                  {recentSession && (
                    <QuickActionButton
                      href={`/solo/${recentSession.id}`}
                      icon="ui-play"
                      label="Continue"
                      description={recentSession.name}
                      accent="primary"
                    />
                  )}
                  <QuickActionButton
                    href="/solo/new"
                    icon="ui-user"
                    label="New Solo"
                    description="Start a new adventure"
                    accent="success"
                  />
                  <QuickActionButton
                    href="/generate"
                    icon="ui-star"
                    label="Create World"
                    description="Generate a new world"
                    accent="accent"
                  />
                </div>
              </PixelWindow>
            </div>

            {/* Right Column - Recent Adventures & Worlds */}
            <div className="flex flex-col" style={{ gap: "var(--spacing-2, 16px)" }}>
              {/* Recent Adventures */}
              <PixelWindow
                title="RECENT ADVENTURES"
                variant="default"
                className="flex-1 overflow-hidden"
              >
                <ScrollArea variant="pixel" className="max-h-48">
                  {loading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <SessionCardSkeleton key={i} />
                      ))}
                    </div>
                  ) : sessions.length > 0 ? (
                    <div className="space-y-2">
                      {sessions.slice(0, 4).map((session) => (
                        <SessionListItem key={session.id} session={session} />
                      ))}
                    </div>
                  ) : (
                    <EmptyState message="No adventures yet" href="/solo/new" />
                  )}
                </ScrollArea>
              </PixelWindow>

              {/* My Worlds */}
              <PixelWindow title="MY WORLDS" variant="simple" className="flex-1 overflow-hidden">
                <ScrollArea variant="pixel" className="max-h-48">
                  {loading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 2 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-12 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                        />
                      ))}
                    </div>
                  ) : worlds.length > 0 ? (
                    <div className="space-y-2">
                      {worlds.slice(0, 4).map((world) => (
                        <WorldListItem key={world.id} world={world} />
                      ))}
                    </div>
                  ) : (
                    <EmptyState message="No worlds created" href="/generate" />
                  )}
                </ScrollArea>
              </PixelWindow>
            </div>
          </div>
        </div>
      </div>
    </GameMenuLayout>
  );
}

/**
 * Stat item component
 */
function StatItem({
  label,
  value,
  icon,
  loading,
}: {
  label: string;
  value: number;
  icon: string;
  loading: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon name={icon} size="sm" className="text-[var(--foreground-muted)]" />
      <div>
        <span className={cn("block", typo.bodyPixel, "text-[var(--foreground-muted)]")}>
          {label}
        </span>
        {loading ? (
          <span className="block w-8 h-4 bg-[var(--foreground-muted)]/20 animate-pixel-pulse" />
        ) : (
          <span className="block font-pixel text-[length:var(--typo-title)] text-[var(--foreground)]">
            {value}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Quick action button
 */
function QuickActionButton({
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
  accent: "primary" | "success" | "accent";
}) {
  const accentColors = {
    primary: "hover:border-[var(--primary)]/50",
    success: "hover:border-[var(--success)]/50",
    accent: "hover:border-[var(--accent)]/50",
  };

  const iconColors = {
    primary: "text-[var(--primary)]",
    success: "text-[var(--success)]",
    accent: "text-[var(--accent)]",
  };

  return (
    <Link href={href}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.02 }}
        className={cn(
          "flex items-center gap-3 p-3",
          "border-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]",
          "cursor-pointer",
          accentColors[accent]
        )}
      >
        <Icon name={icon} size="sm" className={iconColors[accent]} />
        <div className="flex-1 min-w-0">
          <span className="block font-pixel text-[length:var(--typo-body)] text-[var(--foreground)]">
            {label}
          </span>
          <span className={cn("block", typo.bodyPixel, "text-[var(--foreground-muted)] truncate")}>
            {description}
          </span>
        </div>
        <Icon name="ui-chevron-right" size="xs" className="text-[var(--foreground-muted)]" />
      </PixelMotion>
    </Link>
  );
}

/**
 * Session list item
 */
function SessionListItem({ session }: { session: SessionData }) {
  const statusColors: Record<SessionStatus, string> = {
    active: "text-[var(--success)]",
    paused: "text-[var(--warning)]",
    ended: "text-[var(--foreground-muted)]",
  };

  return (
    <Link href={`/solo/${session.id}`}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.01 }}
        className={cn(
          "flex items-center gap-2 p-2",
          "border border-[var(--foreground-muted)]/20",
          "hover:border-[var(--primary)]/50",
          "cursor-pointer"
        )}
      >
        <div className={cn("w-2 h-2", session.status && statusColors[session.status])} />
        <div className="flex-1 min-w-0">
          <span className={cn("block", typo.bodyPixel, "text-[var(--foreground)] truncate")}>
            {session.name}
          </span>
          <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
            {session.worldName}
          </span>
        </div>
        <span className={cn(typo.secondary, "text-[var(--foreground-muted)]")}>
          {session.lastActivity}
        </span>
      </PixelMotion>
    </Link>
  );
}

/**
 * World list item
 */
function WorldListItem({ world }: { world: WorldData }) {
  return (
    <Link href={`/world/${world.id}`}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.01 }}
        className={cn(
          "flex items-center gap-2 p-2",
          "border border-[var(--foreground-muted)]/20",
          "hover:border-[var(--accent)]/50",
          "cursor-pointer"
        )}
      >
        <Icon name="ui-globe" size="xs" className="text-[var(--accent)]" />
        <div className="flex-1 min-w-0">
          <span className={cn("block", typo.bodyPixel, "text-[var(--foreground)] truncate")}>
            {world.name}
          </span>
          <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
            {world.genre} · {world.sessionsCount} sessions
          </span>
        </div>
      </PixelMotion>
    </Link>
  );
}

/**
 * Empty state component
 */
function EmptyState({ message, href }: { message: string; href: string }) {
  return (
    <div className="text-center py-4">
      <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)] mb-2")}>{message}</p>
      <Link href={href} className={cn(typo.bodyPixel, "text-[var(--primary)] hover:underline")}>
        Get started
      </Link>
    </div>
  );
}
