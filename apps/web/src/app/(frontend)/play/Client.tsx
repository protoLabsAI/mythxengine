"use client";

/**
 * Continue — the save-file screen.
 *
 * This route was the March-era multiplayer lobby: Quick Join with a code
 * field, a JOIN GAME panel, and a link to `/multiplayer/new`. Multiplayer
 * has been deferred indefinitely since May and those panels sat behind
 * `flags.multiplayer` (default off), so the lobby was mostly invisible
 * chrome around a session list. February's word for this screen was
 * "save files", and that is what it is now: your runs, as slots, with
 * enough state on each to remember which one you were in the middle of.
 *
 * The multiplayer code is deleted rather than left flag-guarded, per
 * CLAUDE.md's greenfield rule — git history has it.
 *
 * See handoffs/036-feb-vision-restoration.md (WS-A).
 */

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { z } from "zod";
import { PixelMotion } from "@mythxengine/glyphkit/motion";
import { PixelHealthBar, PixelSegmentBar } from "@mythxengine/glyphkit/motion";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { AppShell, AppBar } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { sessionPlayHref } from "@/lib/flags";

// ─── API Schemas ────────────────────────────────────────────────────────────

/** Save-slot summary the sessions endpoint projects from persisted state. */
const RunSchema = z.object({
  turn: z.number(),
  characterName: z.string().nullable(),
  hp: z.number().nullable(),
  maxHp: z.number().nullable(),
  stress: z.number().nullable(),
  maxStress: z.number().nullable(),
  locationId: z.string().nullable(),
});

const SessionApiSchema = z.object({
  id: z.string(),
  name: z.string(),
  worldName: z.string().optional(),
  lastActivity: z.string().optional(),
  run: RunSchema.nullable().optional(),
});

const SessionsResponseSchema = z.object({
  sessions: z.array(SessionApiSchema),
  total: z.number().optional(),
});

type Run = z.infer<typeof RunSchema>;
type SessionRow = z.infer<typeof SessionApiSchema>;

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Location ids are slugs (`location:the-cinder-exchange`). The list
 * endpoint summarises state and does not load world packs, so the slug is
 * humanised here rather than paying a pack read per session.
 */
function locationLabel(locationId: string | null): string | null {
  if (!locationId) return null;
  const slug = locationId.includes(":") ? locationId.split(":").slice(1).join(":") : locationId;
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const playHref = sessionPlayHref;

// ─── Slot ───────────────────────────────────────────────────────────────────

function SaveSlot({ session }: { session: SessionRow }) {
  const run: Run | null = session.run ?? null;
  const where = locationLabel(run?.locationId ?? null);

  return (
    <Link
      href={playHref(session.id)}
      className="block border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-3 transition-colors hover:border-[var(--primary)]"
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate font-pixel text-[11px] uppercase text-[var(--foreground)]">
          {run?.characterName ?? session.name}
        </span>
        {run && run.turn > 0 && (
          <span className="flex-shrink-0 font-pixel text-[8px] tracking-widest text-[var(--foreground-muted)]">
            TURN {run.turn}
          </span>
        )}
      </div>

      <div className="mt-1 truncate font-mono text-[11px] text-[var(--foreground-muted)]">
        {session.worldName ?? "Unknown World"}
      </div>

      {run && run.hp !== null && run.maxHp !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="flex items-center gap-2">
            <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">HP</span>
            <PixelHealthBar
              value={run.hp}
              max={run.maxHp}
              fillColor="var(--success)"
              className="h-2 w-28 border border-black/50"
            />
            <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">
              {run.hp}/{run.maxHp}
            </span>
          </div>

          {run.stress !== null && run.maxStress !== null && (
            <div className="flex items-center gap-2 text-[var(--error)]">
              <span className="font-pixel text-[8px] text-[var(--foreground-muted)]">ST</span>
              <PixelSegmentBar
                value={run.stress}
                max={run.maxStress}
                gap={2}
                className="[&>div]:!h-2 [&>div]:!w-2"
              />
            </div>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 font-mono text-[10px] text-[var(--foreground-muted)]">
        <span className="truncate">{where ?? ""}</span>
        <span className="flex-shrink-0">{session.lastActivity ?? ""}</span>
      </div>
    </Link>
  );
}

// ─── Screen ─────────────────────────────────────────────────────────────────

export function PlayClient() {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loadGeneration = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++loadGeneration.current;
    const isCurrent = () => !controller.signal.aborted && loadGeneration.current === generation;
    setLoading(true);
    setLoadError(false);

    fetch("/api/sessions", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`sessions HTTP ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((json) => {
        if (!isCurrent()) return;
        const result = SessionsResponseSchema.safeParse(json);
        if (!result.success) throw new Error("invalid sessions response");
        if (!isCurrent()) return;
        setSessions(result.data.sessions);
      })
      .catch((err) => {
        if (isCurrent() && err instanceof Error && err.name !== "AbortError") {
          console.error("[Continue] session fetch failed:", err);
          setLoadError(true);
        }
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });

    return () => controller.abort();
  }, [attempt]);

  return (
    <AppShell withSettings>
      <div className="flex h-full flex-col overflow-hidden">
        <AppBar breadcrumbs={[{ label: "Home", href: "/" }, { label: "Continue" }]} />

        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <PixelWindow title="RUNS" variant="simple" fillContent>
            {loading ? (
              <div className="flex h-full items-center justify-center">
                <span
                  className={cn(
                    typo.label,
                    "animate-pixel-pulse text-[var(--foreground-muted)] uppercase tracking-widest"
                  )}
                >
                  Loading…
                </span>
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="flex h-full flex-col items-center justify-center gap-4 text-center"
              >
                <p className="font-pixel text-[11px] uppercase tracking-widest text-[var(--error)]">
                  Runs could not be loaded
                </p>
                <button
                  type="button"
                  className="border-pixel border-[var(--error)] px-3 py-2 font-pixel text-[9px] uppercase tracking-widest text-[var(--error)]"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  Retry
                </button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                <p className="font-pixel text-[11px] uppercase tracking-widest text-[var(--foreground-muted)]">
                  No runs yet
                </p>
                <p className="max-w-xs font-mono text-[11px] leading-relaxed text-[var(--foreground-muted)]">
                  Start a new game to pick a world and make a character. Your runs appear here.
                </p>
              </div>
            ) : (
              <ScrollArea className="h-full">
                <PixelMotion className="flex flex-col gap-2 pr-2">
                  {sessions.map((s) => (
                    <SaveSlot key={s.id} session={s} />
                  ))}
                </PixelMotion>
              </ScrollArea>
            )}
          </PixelWindow>

          <Link
            href="/solo/new"
            className="flex-shrink-0 border-pixel border-[var(--primary)] bg-[var(--surface)] p-3 text-center font-pixel text-[10px] uppercase tracking-widest text-[var(--primary)]"
          >
            New Game
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
