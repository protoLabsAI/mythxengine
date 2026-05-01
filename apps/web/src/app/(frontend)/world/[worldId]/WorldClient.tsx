"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { GameMenuLayout } from "@/components/layouts";
import { WorldBrowser } from "@/components/world-browser/WorldBrowser";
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
        // Fetch world info and sessions
        const response = await fetch(`/api/worlds/${worldId}/sessions`);
        if (!response.ok) {
          throw new Error("Failed to fetch world data");
        }
        const data = await response.json();
        const worldData = data.world ?? { id: worldId, name: worldId, exists: false };
        setWorld(worldData);
        setSessions(data.sessions ?? []);

        // Check if world actually exists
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
    // Redirect to solo wizard with world pre-selected
    router.push(`/solo/new?worldId=${worldId}`);
  };

  return (
    <GameMenuLayout preset="retro" frameVariant="simple" screenEffect="vignette">
      <div className="h-full flex flex-col p-6 overflow-auto">
        <div className="max-w-4xl mx-auto w-full">
          {/* Breadcrumb */}
          <nav className="mb-6 font-pixel text-[length:var(--typo-body)] flex items-center gap-2">
            <Link href="/" className="text-[var(--foreground-muted)] hover:text-[var(--primary)]">
              Home
            </Link>
            <Icon name="ui-chevron-right" size="xs" className="text-[var(--foreground-muted)]" />
            <span className="text-[var(--foreground)]">{world?.name ?? worldId}</span>
          </nav>

          {/* Header */}
          <header className="mb-8">
            <h1 className="font-pixel text-2xl text-[var(--primary)] mb-2">
              {world?.name ?? "Loading..."}
            </h1>
            {world?.description && (
              <p className="text-sm text-[var(--foreground-secondary)]">{world.description}</p>
            )}
          </header>

          {/* New Session Button */}
          <section className="mb-8">
            {world?.exists === false ? (
              <div
                className={cn(
                  pixelSurface,
                  "rounded-none p-6 text-center border-[var(--destructive)]/50"
                )}
              >
                <Icon
                  name="ui-warning"
                  size="lg"
                  className="mx-auto mb-3 text-[var(--destructive)]"
                />
                <p className="font-pixel text-[length:var(--typo-heading)] text-[var(--destructive)] mb-2">
                  World Not Ready
                </p>
                <p className="text-xs text-[var(--foreground-muted)] mb-4">
                  {error || "This world pack has not been created yet."}
                </p>
                <PixelButton
                  onClick={() => router.push("/generate")}
                  variant="pixel"
                  className="px-4 py-2 font-pixel text-[length:var(--typo-heading)]"
                >
                  Create a New World
                </PixelButton>
              </div>
            ) : (
              <PixelButton
                onClick={handleNewSession}
                disabled={loading}
                variant="pixel"
                className="w-full px-6 py-3 font-pixel"
              >
                <Icon name="ui-play" size="sm" className="mr-2" />
                Start New Session
              </PixelButton>
            )}
          </section>

          {/* World Browser — explore & edit entities */}
          {world?.exists !== false && (
            <section className="mb-8">
              <WorldBrowser worldId={worldId} worldName={world?.name ?? worldId} />
            </section>
          )}

          {/* Sessions List */}
          <section className="flex-1">
            <h2 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)] mb-4 flex items-center gap-2">
              <Icon name="ui-clock" size="sm" className="text-[var(--foreground-muted)]" />
              Previous Sessions
            </h2>

            {loading ? (
              <div className="text-center py-8">
                <div className="animate-pixel-pulse font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
                  Loading sessions...
                </div>
              </div>
            ) : error && world?.exists !== false ? (
              <div className={cn(pixelSurface, "rounded-none p-4 text-center")}>
                <p className="font-pixel text-[length:var(--typo-body)] text-[var(--foreground-muted)]">
                  {error}
                </p>
              </div>
            ) : sessions.length === 0 ? (
              <div className={cn(pixelSurface, "rounded-none p-6 text-center")}>
                <Icon
                  name="ui-folder"
                  size="lg"
                  className="mx-auto mb-3 text-[var(--foreground-muted)]/50"
                />
                <p className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground-muted)]">
                  No previous sessions in this world.
                </p>
                <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]/70 mt-2")}>
                  Start a new session to begin your adventure!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => (
                  <SessionCard key={session.id} session={session} worldId={worldId} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </GameMenuLayout>
  );
}

function SessionCard({ session, worldId }: { session: Session; worldId: string }) {
  const displayId = `${session.id.slice(0, 8)}...`;

  return (
    <Link
      href={`/world/${worldId}/session/${session.id}`}
      className={cn(
        pixelSurface,
        "block rounded-none p-4",
        "hover:border-[var(--primary)]/50",
        "transition-none group"
      )}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground)] group-hover:text-[var(--primary)]">
            {session.name}
          </h3>
          <span className="font-mono text-[10px] text-[var(--foreground-muted)]">{displayId}</span>
        </div>
        <div className="flex items-center gap-2">
          {session.lastPlayed && (
            <span className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
              {new Date(session.lastPlayed).toLocaleDateString()}
            </span>
          )}
          <Icon
            name="ui-arrow-right"
            size="xs"
            className="text-[var(--primary)] opacity-0 group-hover:opacity-100"
          />
        </div>
      </div>
    </Link>
  );
}
