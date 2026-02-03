"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/date-utils";
import {
  DashboardStats,
  DashboardTabs,
  TabContent,
  type StatCardData,
  type TabDefinition,
} from "@/components/dashboard";
import {
  SessionCard,
  SessionCardSkeleton,
  type SessionData,
} from "@/components/play-hub";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-(--surface) border-2 border-(--foreground-muted)/30";

/**
 * Dashboard tabs
 */
const DASHBOARD_TABS: TabDefinition[] = [
  { id: "sessions", label: "My Sessions", icon: "ui-play" },
  { id: "characters", label: "Characters", icon: "ui-users" },
  { id: "worlds", label: "My Worlds", icon: "ui-globe" },
];

/**
 * Character data from API
 */
interface CharacterData {
  id: string;
  name: string;
  archetype: string;
  level: number;
  worldName: string;
  lastPlayed?: string;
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
  return typeof status === "string" && VALID_SESSION_STATUSES.includes(status as SessionData["status"]);
}

/**
 * DashboardClient - User's personal hub (client component)
 *
 * Shows:
 * - Quick stats (sessions, characters, worlds, hours played)
 * - Tabbed content (sessions, characters, worlds)
 * - Quick actions (new session, new character)
 */
export function DashboardClient() {
  const [activeTab, setActiveTab] = useState("sessions");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatCardData[]>([]);
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [characters, setCharacters] = useState<CharacterData[]>([]);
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
          console.error("[Dashboard] Sessions API error:", sessionsResponse.status, sessionsResponse.statusText);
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
          console.error("[Dashboard] Worlds API error:", worldsResponse.status, worldsResponse.statusText);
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
        }

        // TODO: Fetch characters from API when endpoint exists
        // For now, characters remain empty until character management is implemented
        if (!controller.signal.aborted) {
          setCharacters([]);

          // Calculate stats from real data
          const calculatedStats: StatCardData[] = [
            { label: "Total Sessions", value: sessionsList.length, icon: "ui-play", accent: "primary" },
            { label: "Characters", value: 0, icon: "ui-users", accent: "success" },
            { label: "Worlds Created", value: worldsList.length, icon: "ui-globe", accent: "info" },
            { label: "Hours Played", value: 0, icon: "ui-clock", accent: "warning" },
          ];
          setStats(calculatedStats);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return; // Ignore abort errors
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

  return (
    <main className="min-h-screen bg-(--background)">
      {/* Header */}
      <header
        className={cn(
          "px-6 py-4",
          "border-b-2 border-(--foreground-muted)/30",
          "bg-(--surface)"
        )}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Icon name="ui-home" size="md" className="text-(--primary)" />
            <h1 className="font-pixel text-lg text-(--foreground)">Dashboard</h1>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/play"
              className="font-pixel text-xs text-(--foreground-muted) hover:text-(--foreground)"
            >
              Play
            </Link>
            <Link
              href="/worlds"
              className="font-pixel text-xs text-(--foreground-muted) hover:text-(--foreground)"
            >
              Worlds
            </Link>
          </nav>
        </div>
      </header>

      {/* Main content */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
        {/* Stats */}
        <section>
          <h2 className="font-pixel text-xs text-(--foreground-muted) mb-4">Overview</h2>
          <DashboardStats stats={stats} loading={loading} />
        </section>

        {/* Quick Actions */}
        <section className="grid gap-4 sm:grid-cols-3">
          <Link href="/play">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              className={cn(
                pixelSurface,
                "rounded-none p-4 cursor-pointer hover:border-(--primary)/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-play" size="md" className="text-(--primary)" />
                <div>
                  <h3 className="font-pixel text-sm text-(--foreground)">Find a Game</h3>
                  <p className="text-[10px] font-pixel text-(--foreground-muted)">
                    Browse or join sessions
                  </p>
                </div>
              </div>
            </PixelMotion>
          </Link>

          <Link href="/generate">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              className={cn(
                pixelSurface,
                "rounded-none p-4 cursor-pointer hover:border-(--accent)/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-star" size="md" className="text-(--accent)" />
                <div>
                  <h3 className="font-pixel text-sm text-(--foreground)">Create World</h3>
                  <p className="text-[10px] font-pixel text-(--foreground-muted)">
                    Generate a new world
                  </p>
                </div>
              </div>
            </PixelMotion>
          </Link>

          <Link href="/solo/new">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              className={cn(
                pixelSurface,
                "rounded-none p-4 cursor-pointer hover:border-(--success)/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-user" size="md" className="text-(--success)" />
                <div>
                  <h3 className="font-pixel text-sm text-(--foreground)">Solo Play</h3>
                  <p className="text-[10px] font-pixel text-(--foreground-muted)">
                    Adventure alone
                  </p>
                </div>
              </div>
            </PixelMotion>
          </Link>
        </section>

        {/* Tabbed Content */}
        <section>
          <DashboardTabs
            tabs={DASHBOARD_TABS}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          >
            {/* Sessions Tab */}
            <TabContent id="sessions" activeTab={activeTab}>
              {loading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <SessionCardSkeleton key={i} />
                  ))}
                </div>
              ) : sessions.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {sessions.map((session) => (
                    <SessionCard key={session.id} {...session} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon="ui-play"
                  message="No sessions yet"
                  action={{ label: "Find a Game", href: "/play" }}
                />
              )}
            </TabContent>

            {/* Characters Tab */}
            <TabContent id="characters" activeTab={activeTab}>
              {loading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
                      <div className="h-5 w-32 bg-(--foreground-muted)/20 rounded-none mb-2" />
                      <div className="h-3 w-24 bg-(--foreground-muted)/10 rounded-none" />
                    </div>
                  ))}
                </div>
              ) : characters.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {characters.map((char) => (
                    <CharacterListCard key={char.id} character={char} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon="ui-users"
                  message="No characters yet"
                  action={{ label: "Create Character", href: "/play" }}
                />
              )}
            </TabContent>

            {/* Worlds Tab */}
            <TabContent id="worlds" activeTab={activeTab}>
              {loading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className={cn(pixelSurface, "rounded-none p-4 animate-pulse")}>
                      <div className="h-5 w-32 bg-(--foreground-muted)/20 rounded-none mb-2" />
                      <div className="h-3 w-24 bg-(--foreground-muted)/10 rounded-none" />
                    </div>
                  ))}
                </div>
              ) : worlds.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {worlds.map((world) => (
                    <WorldListCard key={world.id} world={world} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon="ui-globe"
                  message="No worlds created"
                  action={{ label: "Create World", href: "/generate" }}
                />
              )}
            </TabContent>
          </DashboardTabs>
        </section>
      </div>
    </main>
  );
}

/**
 * Empty state component
 */
function EmptyState({
  icon,
  message,
  action,
}: {
  icon: string;
  message: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className={cn(pixelSurface, "rounded-none p-8 text-center")}>
      <Icon name={icon} size="lg" className="mx-auto mb-3 text-(--foreground-muted)/50" />
      <p className="font-pixel text-sm text-(--foreground-muted)">{message}</p>
      {action && (
        <Link
          href={action.href}
          className="mt-4 inline-block font-pixel text-xs text-(--primary) hover:underline"
        >
          {action.label} →
        </Link>
      )}
    </div>
  );
}

/**
 * Character list card - Non-interactive display card
 * (Character detail pages not yet implemented)
 */
function CharacterListCard({ character }: { character: CharacterData }) {
  return (
    <div className={cn(pixelSurface, "rounded-none p-4")}>
      <div className="flex items-start justify-between mb-2">
        <h3 className="font-pixel text-sm text-(--foreground)">{character.name}</h3>
        <span className="text-[8px] font-pixel px-2 py-0.5 rounded-none bg-(--primary)/20 text-(--primary)">
          Lv. {character.level}
        </span>
      </div>
      <p className="text-[10px] font-pixel text-(--foreground-muted) mb-2">
        {character.archetype} • {character.worldName}
      </p>
      {character.lastPlayed && (
        <p className="text-[10px] font-pixel text-(--foreground-muted)/70 flex items-center gap-1">
          <Icon name="ui-clock" size="xs" aria-hidden />
          {character.lastPlayed}
        </p>
      )}
    </div>
  );
}

/**
 * World list card
 */
function WorldListCard({ world }: { world: WorldData }) {
  return (
    <Link href={`/world/${world.id}`}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.01 }}
        className={cn(pixelSurface, "rounded-none p-4 cursor-pointer hover:border-(--primary)/50")}
      >
        <div className="flex items-start justify-between mb-2">
          <h3 className="font-pixel text-sm text-(--foreground)">{world.name}</h3>
          <span className="text-[8px] font-pixel px-2 py-0.5 rounded-none bg-(--info)/20 text-(--info)">
            {world.genre}
          </span>
        </div>
        <p className="text-[10px] font-pixel text-(--foreground-muted) mb-2">
          {world.sessionsCount} session{world.sessionsCount !== 1 ? "s" : ""}
        </p>
        <p className="text-[10px] font-pixel text-(--foreground-muted)/70 flex items-center gap-1">
          <Icon name="ui-clock" size="xs" aria-hidden />
          Modified {world.lastModified}
        </p>
      </PixelMotion>
    </Link>
  );
}
