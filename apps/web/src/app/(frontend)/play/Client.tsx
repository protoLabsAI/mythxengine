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
 * API response type for sessions
 */
interface SessionApiResponse {
  id: string;
  name: string;
  worldName?: string;
  playerCount?: number;
  maxPlayers?: number;
  status?: string;
  lastActivity?: string;
  joinable?: boolean;
  joinCode?: string;
}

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

  // Fetch sessions from API
  useEffect(() => {
    const fetchSessions = async () => {
      try {
        // Fetch active sessions
        const activeResponse = await fetch("/api/sessions?status=active");
        if (activeResponse.ok) {
          const activeData = await activeResponse.json();
          const activeSessions: SessionData[] = ((activeData.sessions ?? []) as SessionApiResponse[]).map((s) => ({
            id: s.id,
            name: s.name,
            worldName: s.worldName ?? "Unknown World",
            playerCount: s.playerCount ?? 0,
            maxPlayers: s.maxPlayers ?? 5,
            status: (s.status as SessionData["status"]) ?? "active",
            lastActivity: s.lastActivity ?? "Unknown",
            joinable: s.joinable ?? false,
            joinCode: s.joinCode,
          }));
          setSessions(activeSessions);
        }

        // Fetch recent (paused/completed) sessions
        const recentResponse = await fetch("/api/sessions?status=paused");
        if (recentResponse.ok) {
          const recentData = await recentResponse.json();
          const recentSessionsList: SessionData[] = ((recentData.sessions ?? []) as SessionApiResponse[]).map((s) => ({
            id: s.id,
            name: s.name,
            worldName: s.worldName ?? "Unknown World",
            playerCount: s.playerCount ?? 0,
            maxPlayers: s.maxPlayers ?? 5,
            status: (s.status as SessionData["status"]) ?? "paused",
            lastActivity: s.lastActivity ?? "Unknown",
            joinable: false,
          }));
          setRecentSessions(recentSessionsList);
        }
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
