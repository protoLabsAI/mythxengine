"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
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
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Dashboard tabs
 */
const DASHBOARD_TABS: TabDefinition[] = [
  { id: "sessions", label: "My Sessions", icon: "ui-play" },
  { id: "characters", label: "Characters", icon: "ui-users" },
  { id: "worlds", label: "My Worlds", icon: "ui-globe" },
];

/**
 * Mock character data
 */
interface CharacterData {
  id: string;
  name: string;
  archetype: string;
  level: number;
  worldName: string;
  lastPlayed?: string;
}

const MOCK_CHARACTERS: CharacterData[] = [
  {
    id: "char-001",
    name: "Thorne Ironheart",
    archetype: "Warrior",
    level: 5,
    worldName: "Fantasy Realms",
    lastPlayed: "Yesterday",
  },
  {
    id: "char-002",
    name: "Lyra Shadowmend",
    archetype: "Rogue",
    level: 3,
    worldName: "Fantasy Realms",
    lastPlayed: "3 days ago",
  },
  {
    id: "char-003",
    name: "Dr. Elena Chen",
    archetype: "Scientist",
    level: 2,
    worldName: "Sci-Fi Frontier",
    lastPlayed: "1 week ago",
  },
];

/**
 * Mock world data
 */
interface WorldData {
  id: string;
  name: string;
  genre: string;
  sessionsCount: number;
  lastModified: string;
}

const MOCK_WORLDS: WorldData[] = [
  {
    id: "world-001",
    name: "Fantasy Realms",
    genre: "fantasy",
    sessionsCount: 8,
    lastModified: "Today",
  },
  {
    id: "world-002",
    name: "Sci-Fi Frontier",
    genre: "scifi",
    sessionsCount: 3,
    lastModified: "Last week",
  },
];

const MOCK_SESSIONS: SessionData[] = [
  {
    id: "session-001",
    name: "The Dragon's Keep",
    worldName: "Fantasy Realms",
    playerCount: 4,
    maxPlayers: 4,
    status: "paused",
    lastActivity: "Yesterday",
    joinable: false,
  },
  {
    id: "session-002",
    name: "Station Alpha",
    worldName: "Sci-Fi Frontier",
    playerCount: 2,
    maxPlayers: 5,
    status: "active",
    lastActivity: "2 hours ago",
    joinable: true,
  },
];

const MOCK_STATS: StatCardData[] = [
  { label: "Total Sessions", value: 12, icon: "ui-play", accent: "primary", trend: "up", trendValue: "+3" },
  { label: "Characters", value: 5, icon: "ui-users", accent: "success" },
  { label: "Worlds Created", value: 2, icon: "ui-globe", accent: "info" },
  { label: "Hours Played", value: 48, icon: "ui-clock", accent: "warning", trend: "up", trendValue: "+8h" },
];

/**
 * DashboardPage - User's personal hub
 *
 * Shows:
 * - Quick stats (sessions, characters, worlds, hours played)
 * - Tabbed content (sessions, characters, worlds)
 * - Quick actions (new session, new character)
 */
export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState("sessions");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatCardData[]>([]);
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [characters, setCharacters] = useState<CharacterData[]>([]);
  const [worlds, setWorlds] = useState<WorldData[]>([]);

  // Simulate API fetch
  useEffect(() => {
    const fetchData = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      setStats(MOCK_STATS);
      setSessions(MOCK_SESSIONS);
      setCharacters(MOCK_CHARACTERS);
      setWorlds(MOCK_WORLDS);
      setLoading(false);
    };

    fetchData();
  }, []);

  return (
    <main className="min-h-screen bg-[var(--background)]">
      {/* Header */}
      <header
        className={cn(
          "px-6 py-4",
          "border-b-2 border-[var(--foreground-muted)]/30",
          "bg-[var(--surface)]"
        )}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Icon name="ui-home" size="md" className="text-[var(--primary)]" />
            <h1 className="font-pixel text-lg text-[var(--foreground)]">Dashboard</h1>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/play"
              className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              Play
            </Link>
            <Link
              href="/worlds"
              className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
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
          <h2 className="font-pixel text-xs text-[var(--foreground-muted)] mb-4">Overview</h2>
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
                "rounded-none p-4 cursor-pointer hover:border-[var(--primary)]/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-play" size="md" className="text-[var(--primary)]" />
                <div>
                  <h3 className="font-pixel text-sm text-[var(--foreground)]">Find a Game</h3>
                  <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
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
                "rounded-none p-4 cursor-pointer hover:border-[var(--accent)]/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-star" size="md" className="text-[var(--accent)]" />
                <div>
                  <h3 className="font-pixel text-sm text-[var(--foreground)]">Create World</h3>
                  <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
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
                "rounded-none p-4 cursor-pointer hover:border-[var(--success)]/50"
              )}
            >
              <div className="flex items-center gap-3">
                <Icon name="ui-user" size="md" className="text-[var(--success)]" />
                <div>
                  <h3 className="font-pixel text-sm text-[var(--foreground)]">Solo Play</h3>
                  <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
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
                      <div className="h-5 w-32 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
                      <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none" />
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
                      <div className="h-5 w-32 bg-[var(--foreground-muted)]/20 rounded-none mb-2" />
                      <div className="h-3 w-24 bg-[var(--foreground-muted)]/10 rounded-none" />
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
      <Icon name={icon} size="lg" className="mx-auto mb-3 text-[var(--foreground-muted)]/50" />
      <p className="font-pixel text-sm text-[var(--foreground-muted)]">{message}</p>
      {action && (
        <Link
          href={action.href}
          className="mt-4 inline-block font-pixel text-xs text-[var(--primary)] hover:underline"
        >
          {action.label} →
        </Link>
      )}
    </div>
  );
}

/**
 * Character list card
 */
function CharacterListCard({ character }: { character: CharacterData }) {
  return (
    <PixelMotion
      steps={4}
      duration="fast"
      whileHover={{ scale: 1.01 }}
      className={cn(pixelSurface, "rounded-none p-4 cursor-pointer hover:border-[var(--primary)]/50")}
    >
      <div className="flex items-start justify-between mb-2">
        <h3 className="font-pixel text-sm text-[var(--foreground)]">{character.name}</h3>
        <span className="text-[8px] font-pixel px-2 py-0.5 rounded-none bg-[var(--primary)]/20 text-[var(--primary)]">
          Lv. {character.level}
        </span>
      </div>
      <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mb-2">
        {character.archetype} • {character.worldName}
      </p>
      {character.lastPlayed && (
        <p className="text-[10px] font-pixel text-[var(--foreground-muted)]/70 flex items-center gap-1">
          <Icon name="ui-clock" size="xs" aria-hidden />
          {character.lastPlayed}
        </p>
      )}
    </PixelMotion>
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
        className={cn(pixelSurface, "rounded-none p-4 cursor-pointer hover:border-[var(--primary)]/50")}
      >
        <div className="flex items-start justify-between mb-2">
          <h3 className="font-pixel text-sm text-[var(--foreground)]">{world.name}</h3>
          <span className="text-[8px] font-pixel px-2 py-0.5 rounded-none bg-[var(--info)]/20 text-[var(--info)]">
            {world.genre}
          </span>
        </div>
        <p className="text-[10px] font-pixel text-[var(--foreground-muted)] mb-2">
          {world.sessionsCount} session{world.sessionsCount !== 1 ? "s" : ""}
        </p>
        <p className="text-[10px] font-pixel text-[var(--foreground-muted)]/70 flex items-center gap-1">
          <Icon name="ui-clock" size="xs" aria-hidden />
          Modified {world.lastModified}
        </p>
      </PixelMotion>
    </Link>
  );
}
