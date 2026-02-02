"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import {
  JoinCodeInput,
  ActiveSessionsList,
  ActiveSessionsHeader,
  type SessionData,
} from "@/components/play-hub";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Mock data for demonstration
 * In production, this would come from API calls
 */
const MOCK_SESSIONS: SessionData[] = [
  {
    id: "dragon-lair-001",
    name: "The Dragon's Lair",
    worldName: "Fantasy Realms",
    playerCount: 3,
    maxPlayers: 4,
    status: "active",
    lastActivity: "2 min ago",
    joinable: true,
    joinCode: "DRAGON1",
  },
  {
    id: "space-station-002",
    name: "Station Omega",
    worldName: "Sci-Fi Frontier",
    playerCount: 2,
    maxPlayers: 5,
    status: "active",
    lastActivity: "Just now",
    joinable: true,
    joinCode: "OMEGA99",
  },
  {
    id: "haunted-manor-003",
    name: "Haunted Manor",
    worldName: "Gothic Horror",
    playerCount: 4,
    maxPlayers: 4,
    status: "active",
    lastActivity: "5 min ago",
    joinable: true,
  },
];

const MOCK_RECENT_SESSIONS: SessionData[] = [
  {
    id: "past-session-001",
    name: "Dungeon Delve",
    worldName: "Fantasy Realms",
    playerCount: 4,
    maxPlayers: 4,
    status: "ended",
    lastActivity: "Yesterday",
    joinable: false,
  },
  {
    id: "past-session-002",
    name: "Corporate Espionage",
    worldName: "Cyberpunk 2150",
    playerCount: 3,
    maxPlayers: 5,
    status: "paused",
    lastActivity: "2 days ago",
    joinable: false,
  },
];

/**
 * PlayPageClient - Session browser and quick join hub (client component)
 *
 * Main features:
 * - Quick join with session code
 * - Browse active/joinable sessions
 * - View recent sessions
 * - Quick actions to create new session
 */
export function PlayPageClient() {
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [recentSessions, setRecentSessions] = useState<SessionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();

  // Simulate API fetch
  useEffect(() => {
    const fetchSessions = async () => {
      try {
        // In production, fetch from API
        // const response = await fetch('/api/sessions/active');
        // const data = await response.json();
        await new Promise((resolve) => setTimeout(resolve, 500));
        setSessions(MOCK_SESSIONS);
        setRecentSessions(MOCK_RECENT_SESSIONS);
      } catch (err) {
        console.error("[PlayPage] Failed to load sessions:", err);
        setError("Failed to load sessions");
      } finally {
        setLoading(false);
      }
    };

    fetchSessions();
  }, []);

  const handleJoinCode = (code: string) => {
    console.log("[PlayHub] Join code submitted:", code);
  };

  const handleSessionClick = (sessionId: string) => {
    console.log("[PlayHub] Session clicked:", sessionId);
  };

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
            <Icon name="ui-play" size="md" className="text-[var(--primary)]" />
            <h1 className="font-pixel text-lg text-[var(--foreground)]">Play</h1>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="font-pixel text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              Dashboard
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
        {/* Quick Join Section */}
        <section className={cn(pixelSurface, "rounded-none p-6")}>
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1">
              <h2 className="font-pixel text-sm text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Icon name="ui-key" size="sm" className="text-[var(--primary)]" aria-hidden />
                Quick Join
              </h2>
              <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
                Enter a session code to join an existing game
              </p>
            </div>
            <div className="md:w-96">
              <JoinCodeInput onJoin={handleJoinCode} />
            </div>
          </div>
        </section>

        {/* Create New Section */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Solo Play */}
          <Link href="/solo/new">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={cn(
                pixelSurface,
                "rounded-none p-6",
                "cursor-pointer",
                "hover:border-[var(--primary)]/50"
              )}
            >
              <Icon name="ui-user" size="lg" className="text-[var(--primary)] mb-3" />
              <h3 className="font-pixel text-sm text-[var(--foreground)] mb-1">Solo Adventure</h3>
              <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
                Play solo with AI companions
              </p>
            </PixelMotion>
          </Link>

          {/* GM Session */}
          <Link href="/generate">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={cn(
                pixelSurface,
                "rounded-none p-6",
                "cursor-pointer",
                "hover:border-[var(--accent)]/50"
              )}
            >
              <Icon name="ui-star" size="lg" className="text-[var(--accent)] mb-3" />
              <h3 className="font-pixel text-sm text-[var(--foreground)] mb-1">Create World</h3>
              <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
                Generate a new world and GM a game
              </p>
            </PixelMotion>
          </Link>

          {/* Browse Worlds */}
          <Link href="/worlds">
            <PixelMotion
              steps={4}
              duration="fast"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className={cn(
                pixelSurface,
                "rounded-none p-6",
                "cursor-pointer",
                "hover:border-[var(--secondary)]/50"
              )}
            >
              <Icon name="ui-globe" size="lg" className="text-[var(--secondary)] mb-3" />
              <h3 className="font-pixel text-sm text-[var(--foreground)] mb-1">Browse Worlds</h3>
              <p className="text-[10px] font-pixel text-[var(--foreground-muted)]">
                Explore existing world packs
              </p>
            </PixelMotion>
          </Link>
        </section>

        {/* Active Sessions */}
        <section>
          <ActiveSessionsHeader
            title="Active Sessions"
            count={sessions.filter((s) => s.status === "active").length}
          />
          <ActiveSessionsList
            sessions={sessions}
            loading={loading}
            error={error}
            onSessionClick={handleSessionClick}
            emptyMessage="No active sessions available to join"
          />
        </section>

        {/* Recent Sessions */}
        {recentSessions.length > 0 && (
          <section>
            <ActiveSessionsHeader title="Recent Sessions" count={recentSessions.length} />
            <ActiveSessionsList
              sessions={recentSessions}
              onSessionClick={handleSessionClick}
            />
          </section>
        )}
      </div>
    </main>
  );
}
