"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout, PageHeader } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type SessionData, type SessionStatus } from "@/components/play-hub";
import { flags } from "@/lib/flags";

// ─── API Schemas ────────────────────────────────────────────────────────────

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

const WorldApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  genre: z.string().optional(),
  sessionsCount: z.number().optional(),
});

const WorldsResponseSchema = z.object({ worlds: z.array(WorldApiSchema) });

// ─── Types ──────────────────────────────────────────────────────────────────

interface WorldData {
  id: string;
  name: string;
  genre: string;
  sessionsCount: number;
}

const VALID_STATUSES: SessionStatus[] = ["active", "paused", "ended"];
function isValidStatus(s: unknown): s is SessionStatus {
  return typeof s === "string" && VALID_STATUSES.includes(s as SessionStatus);
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function PlayClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [worlds, setWorlds] = useState<WorldData[]>([]);
  const [joinCode, setJoinCode] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    const fetchData = async () => {
      try {
        const requests: Promise<Response>[] = [
          fetch("/api/sessions", { signal: controller.signal }),
        ];
        if (flags.dev) {
          requests.push(fetch("/api/worlds", { signal: controller.signal }));
        }
        const [sessRes, worldsRes] = await Promise.all(requests);

        if (sessRes.ok) {
          const json = await sessRes.json();
          const result = SessionsResponseSchema.safeParse(json);
          if (result.success) {
            setSessions(
              result.data.sessions.map((s) => ({
                id: s.id,
                name: s.name,
                worldName: s.worldName ?? "Unknown World",
                playerCount: s.playerCount ?? 0,
                maxPlayers: s.maxPlayers ?? 5,
                status: isValidStatus(s.status) ? s.status : "active",
                lastActivity: s.lastActivity ?? "Unknown",
                joinable: false,
              }))
            );
          }
        }

        if (worldsRes?.ok) {
          const json = await worldsRes.json();
          const result = WorldsResponseSchema.safeParse(json);
          if (result.success) {
            setWorlds(
              result.data.worlds.map((w) => ({
                id: w.id,
                name: w.name,
                genre: w.genre ?? "",
                sessionsCount: w.sessionsCount ?? 0,
              }))
            );
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name !== "AbortError") {
          console.error("[PlayHub] Fetch error:", err);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchData();
    return () => controller.abort();
  }, []);

  const recentSession = sessions[0];

  const handleJoinGame = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length === 6) router.push(`/join?code=${code}`);
  };

  return (
    <GameMenuLayout preset="retro" frameVariant="simple" screenEffect="none">
      <div className="h-full flex flex-col overflow-hidden">
        <PageHeader
          title="PLAY"
          icon="ui-play"
          nav={[
            { label: "MENU", href: "/" },
            ...(flags.dev ? [{ label: "WORLDS", href: "/worlds" }] : []),
          ]}
        />

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Continue + New */}
          <div className="flex gap-3">
            {recentSession && (
              <Link href={`/solo/${recentSession.id}`} className="flex-1">
                <PixelMotion
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  className={cn(
                    "flex items-center gap-3 p-3",
                    "border-2 border-[var(--primary)]/40 bg-[var(--surface)]",
                    "hover:border-[var(--primary)] cursor-pointer"
                  )}
                >
                  <Icon name="ui-play" size="sm" className="text-[var(--primary)]" />
                  <div className="flex-1 min-w-0">
                    <span className={cn("block", typo.bodyPixel, "text-[var(--foreground)]")}>
                      Continue
                    </span>
                    <span
                      className={cn(
                        "block truncate",
                        typo.secondary,
                        "text-[var(--foreground-muted)]"
                      )}
                    >
                      {recentSession.name}
                    </span>
                  </div>
                  <Icon
                    name="ui-chevron-right"
                    size="xs"
                    className="text-[var(--foreground-muted)]"
                  />
                </PixelMotion>
              </Link>
            )}
            <Link href="/solo/new" className={recentSession ? "" : "flex-1"}>
              <PixelMotion
                steps={4}
                duration="fast"
                whileHover={{ scale: 1.02 }}
                className={cn(
                  "flex items-center gap-3 p-3 h-full",
                  "border-2 border-[var(--success)]/40 bg-[var(--surface)]",
                  "hover:border-[var(--success)] cursor-pointer"
                )}
              >
                <Icon name="ui-user" size="sm" className="text-[var(--success)]" />
                <div>
                  <span className={cn("block", typo.bodyPixel, "text-[var(--foreground)]")}>
                    New Adventure
                  </span>
                  <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
                    Solo with AI
                  </span>
                </div>
              </PixelMotion>
            </Link>
            {flags.multiplayer && (
              <Link href="/multiplayer/new">
                <PixelMotion
                  steps={4}
                  duration="fast"
                  whileHover={{ scale: 1.02 }}
                  className={cn(
                    "flex items-center gap-3 p-3 h-full",
                    "border-2 border-[var(--accent)]/40 bg-[var(--surface)]",
                    "hover:border-[var(--accent)] cursor-pointer"
                  )}
                >
                  <Icon name="ui-users" size="sm" className="text-[var(--accent)]" />
                  <div>
                    <span className={cn("block", typo.bodyPixel, "text-[var(--foreground)]")}>
                      Multiplayer
                    </span>
                    <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
                      Play with friends
                    </span>
                  </div>
                </PixelMotion>
              </Link>
            )}
          </div>

          {/* Sessions (and Worlds when dev flag is on) */}
          <div className={cn("grid grid-cols-1 gap-3", flags.dev && "md:grid-cols-2")}>
            {/* Sessions */}
            <PixelWindow title="YOUR SESSIONS" variant="simple">
              <ScrollArea variant="pixel" className="max-h-48">
                {loading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-10 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                      />
                    ))}
                  </div>
                ) : sessions.length > 0 ? (
                  <div className="space-y-1">
                    {sessions.map((session) => (
                      <SessionRow
                        key={session.id}
                        session={session}
                        onClick={() => router.push(`/solo/${session.id}`)}
                      />
                    ))}
                  </div>
                ) : (
                  <p
                    className={cn(
                      typo.secondary,
                      "text-[var(--foreground-muted)] text-center py-4"
                    )}
                  >
                    No sessions yet
                  </p>
                )}
              </ScrollArea>
            </PixelWindow>

            {/* Worlds — dev-only */}
            {flags.dev && (
              <PixelWindow title="MY WORLDS" variant="simple">
                <ScrollArea variant="pixel" className="max-h-48">
                  {loading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 2 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-10 bg-[var(--foreground-muted)]/10 animate-pixel-pulse"
                        />
                      ))}
                    </div>
                  ) : worlds.length > 0 ? (
                    <div className="space-y-1">
                      {worlds.map((world) => (
                        <WorldRow key={world.id} world={world} />
                      ))}
                    </div>
                  ) : (
                    <Link
                      href="/generate"
                      className={cn(
                        typo.secondary,
                        "text-[var(--foreground-muted)] text-center py-4 block hover:text-[var(--accent)]"
                      )}
                    >
                      Create your first world
                    </Link>
                  )}
                </ScrollArea>
              </PixelWindow>
            )}
          </div>

          {/* Join Game */}
          {flags.multiplayer && (
            <PixelWindow title="JOIN GAME" variant="simple">
              <div className="py-2 px-2 flex items-center justify-center gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.slice(0, 6))}
                  onKeyDown={(e) => e.key === "Enter" && handleJoinGame()}
                  placeholder="XXXXXX"
                  maxLength={6}
                  className={cn(
                    typo.bodyPixel,
                    "text-[var(--foreground)] text-center uppercase",
                    "bg-[var(--background)] border-2 border-[var(--foreground-muted)]/40",
                    "focus:border-[var(--primary)] focus:outline-none",
                    "w-24 px-2 py-1 tracking-widest"
                  )}
                />
                <button
                  onClick={handleJoinGame}
                  disabled={joinCode.trim().length !== 6}
                  className={cn(
                    typo.label,
                    "px-3 py-1 border-2 border-[var(--primary)] text-[var(--primary)]",
                    "hover:bg-[var(--primary)] hover:text-white",
                    "disabled:opacity-30 disabled:cursor-not-allowed"
                  )}
                >
                  JOIN
                </button>
              </div>
            </PixelWindow>
          )}
        </div>
      </div>
    </GameMenuLayout>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function SessionRow({ session, onClick }: { session: SessionData; onClick: () => void }) {
  return (
    <PixelMotion
      steps={4}
      duration="fast"
      whileHover={{ scale: 1.01 }}
      onClick={onClick}
      className="flex items-center gap-2 p-2 border border-[var(--foreground-muted)]/20 hover:border-[var(--primary)]/50 cursor-pointer"
    >
      <div className="flex-1 min-w-0">
        <span className={cn("block truncate", typo.bodyPixel, "text-[var(--foreground)]")}>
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

function WorldRow({ world }: { world: WorldData }) {
  return (
    <Link href={`/world/${world.id}`}>
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.01 }}
        className="flex items-center gap-2 p-2 border border-[var(--foreground-muted)]/20 hover:border-[var(--accent)]/50 cursor-pointer"
      >
        <Icon name="ui-globe" size="xs" className="text-[var(--foreground-muted)]" />
        <div className="flex-1 min-w-0">
          <span className={cn("block truncate", typo.bodyPixel, "text-[var(--foreground)]")}>
            {world.name}
          </span>
          <span className={cn("block", typo.secondary, "text-[var(--foreground-muted)]")}>
            {world.genre}
            {world.sessionsCount > 0 ? ` · ${world.sessionsCount} sessions` : ""}
          </span>
        </div>
      </PixelMotion>
    </Link>
  );
}
