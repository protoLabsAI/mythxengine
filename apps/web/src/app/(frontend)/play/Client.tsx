"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { z } from "zod";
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
 * Pixel-perfect container styles using CSS variables (Tailwind v4 shorthand)
 */
const pixelSurface = "bg-(--surface) border-2 border-(--foreground-muted)/30";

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
          return; // Ignore abort errors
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
            <Icon name="ui-play" size="md" className="text-(--primary)" />
            <h1 className="font-pixel text-lg text-(--foreground)">Play</h1>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="font-pixel text-xs text-(--foreground-muted) hover:text-(--foreground)"
            >
              Dashboard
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
        {/* Quick Join Section */}
        <section className={cn(pixelSurface, "rounded-none p-6")}>
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1">
              <h2 className="font-pixel text-sm text-(--foreground) mb-2 flex items-center gap-2">
                <Icon name="ui-key" size="sm" className="text-(--primary)" aria-hidden />
                Quick Join
              </h2>
              <p className="text-[10px] font-pixel text-(--foreground-muted)">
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
                "hover:border-(--primary)/50"
              )}
            >
              <Icon name="ui-user" size="lg" className="text-(--primary) mb-3" />
              <h3 className="font-pixel text-sm text-(--foreground) mb-1">Solo Adventure</h3>
              <p className="text-[10px] font-pixel text-(--foreground-muted)">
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
                "hover:border-(--accent)/50"
              )}
            >
              <Icon name="ui-star" size="lg" className="text-(--accent) mb-3" />
              <h3 className="font-pixel text-sm text-(--foreground) mb-1">Create World</h3>
              <p className="text-[10px] font-pixel text-(--foreground-muted)">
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
                "hover:border-(--secondary)/50"
              )}
            >
              <Icon name="ui-globe" size="lg" className="text-(--secondary) mb-3" />
              <h3 className="font-pixel text-sm text-(--foreground) mb-1">Browse Worlds</h3>
              <p className="text-[10px] font-pixel text-(--foreground-muted)">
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
