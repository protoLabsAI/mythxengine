"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PixelButton } from "@mythxengine/glyphkit/motion";
import { Icon } from "@mythxengine/glyphkit";
import { AppShell, AppBar } from "@/components/layouts";
import dynamic from "next/dynamic";

/**
 * `WorldBrowser` reads `useLocalStorage` (its read-only-mode toggle),
 * and that hook throws outright when `window` is undefined rather than
 * degrading. "use client" still server-renders on the first request, so
 * the component has to opt out of SSR entirely or the route 500s.
 *
 * This was invisible while `/world/[worldId]` sat behind `flags.dev`;
 * making the Forge a real menu destination surfaced it.
 */
const WorldBrowser = dynamic(
  () => import("@/components/world-browser/WorldBrowser").then((m) => m.WorldBrowser),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center p-8">
        <span className="animate-pixel-pulse font-pixel text-[10px] uppercase tracking-widest text-[var(--foreground-muted)]">
          Loading world…
        </span>
      </div>
    ),
  }
);
import { pixelSurface, typo } from "@/lib/styles";
import { cn } from "@/lib/utils";

interface Session {
  id: string;
  name: string;
  createdAt?: string;
  lastPlayed?: string;
}

interface WorldInfo {
  id: string;
  name: string;
  description?: string;
  exists?: boolean;
}

export default function WorldClient() {
  const params = useParams();
  const router = useRouter();
  const worldId = params.worldId as string;

  const [world, setWorld] = useState<WorldInfo | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const response = await fetch(`/api/worlds/${worldId}/sessions`);
        if (!response.ok) throw new Error("Failed to fetch world data");
        const data = await response.json();
        const worldData = data.world ?? { id: worldId, name: worldId, exists: false };
        setWorld(worldData);
        setSessions(data.sessions ?? []);
        if (!worldData.exists) {
          setError(
            "This world does not exist yet. It may still be generating, or generation may have failed."
          );
        }
      } catch (err) {
        console.error("Failed to fetch world data:", err);
        setWorld({ id: worldId, name: worldId, exists: false });
        setError("Could not load world data. The world may not exist.");
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [worldId]);

  const handleNewSession = () => {
    router.push(`/solo/new?worldId=${worldId}`);
  };

  const exists = world?.exists !== false;

  return (
    <AppShell withSettings>
      <AppBar
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Worlds", href: "/worlds" },
          { label: world?.name ?? worldId },
        ]}
        actions={
          <>
            {exists && sessions.length > 0 && (
              <SessionsMenu sessions={sessions} worldId={worldId} />
            )}
            {exists && (
              <PixelButton
                onClick={handleNewSession}
                disabled={loading}
                variant="pixel"
                className="px-3 py-1.5 font-pixel text-[length:var(--typo-body)]"
              >
                <Icon name="ui-play" size="xs" className="mr-1.5" />
                Start Session
              </PixelButton>
            )}
          </>
        }
      />
      {/* Main workspace — WorldBrowser fills the remaining frame.
          When the world doesn't exist yet, show an inline empty
          state instead so we don't hand the WorldBrowser an
          undefined pack id. */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {!exists ? (
          <WorldNotReady error={error} onCreate={() => router.push("/generate")} />
        ) : (
          <WorldBrowser worldId={worldId} worldName={world?.name ?? worldId} />
        )}
      </main>
    </AppShell>
  );
}

function WorldNotReady({ error, onCreate }: { error: string | null; onCreate: () => void }) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div
        className={cn(
          pixelSurface,
          "rounded-none p-6 text-center border-(--destructive)/50 max-w-md"
        )}
      >
        <Icon name="ui-warning" size="lg" className="mx-auto mb-3 text-(--destructive)" />
        <p className="font-pixel text-[length:var(--typo-heading)] text-(--destructive) mb-2">
          World Not Ready
        </p>
        <p className="text-[length:var(--typo-label)] text-(--foreground-muted) mb-4">
          {error ?? "This world pack has not been created yet."}
        </p>
        <PixelButton
          onClick={onCreate}
          variant="pixel"
          className="px-4 py-2 font-pixel text-[length:var(--typo-heading)]"
        >
          Create a New World
        </PixelButton>
      </div>
    </div>
  );
}

/**
 * Sessions popover triggered from the AppBar actions. The list of
 * past sessions used to be a full section under the page hero — that
 * stole vertical space the WorldBrowser needs. Demoting it to a
 * popover keeps the entry points discoverable without competing
 * with the workspace.
 */
function SessionsMenu({ sessions, worldId }: { sessions: Session[]; worldId: string }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Close on outside click — typical popover dismiss behavior.
  // Click-inside is detected via composedPath so clicking the trigger
  // doesn't immediately re-close on the same event.
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const path = e.composedPath();
      if (containerRef.current && !path.includes(containerRef.current)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex items-center gap-1.5 px-2.5 py-1.5 font-pixel text-[length:var(--typo-body)]",
          "border border-(--foreground-muted)/30 text-(--foreground-muted)",
          "hover:bg-(--primary)/10 hover:text-(--foreground) hover:border-(--primary)/40",
          "rounded-none transition-none"
        )}
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Icon name="ui-clock" size="xs" />
        <span>Sessions</span>
        <span className="font-mono text-(--foreground-muted)/70 tabular-nums">
          ({sessions.length})
        </span>
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute right-0 top-[calc(100%+2px)] z-30 min-w-[260px]",
            "border-2 border-(--foreground-muted)/30 bg-(--surface) shadow-lg",
            "max-h-[60vh] overflow-y-auto"
          )}
        >
          <div className="px-3 py-2 border-b border-(--foreground-muted)/20">
            <span className="font-pixel text-[8px] uppercase tracking-wider text-(--foreground-muted)">
              Previous Sessions
            </span>
          </div>
          <ul className="divide-y divide-(--foreground-muted)/10">
            {sessions.map((session) => (
              <li key={session.id}>
                <Link
                  href={`/world/${worldId}/session/${session.id}`}
                  className="block px-3 py-2 hover:bg-(--primary)/5"
                  onClick={() => setOpen(false)}
                >
                  <div className="font-pixel text-[length:var(--typo-body)] text-(--foreground)">
                    {session.name}
                  </div>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="font-mono text-[9px] text-(--foreground-muted)">
                      {session.id.slice(0, 8)}…
                    </span>
                    {session.lastPlayed && (
                      <span className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
                        {new Date(session.lastPlayed).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
