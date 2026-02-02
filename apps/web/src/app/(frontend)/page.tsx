"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface WorldPack {
  id: string;
  name: string;
  description?: string;
  tier?: string;
}

export default function LandingPage() {
  const router = useRouter();
  const [worlds, setWorlds] = useState<WorldPack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleQuickStart = () => {
    const sessionId = crypto.randomUUID();
    router.push(`/world/quick-start/session/${sessionId}`);
  };

  const handleNewWorld = () => {
    router.push("/generate");
  };

  useEffect(() => {
    // Fetch available world packs from the agent API
    async function fetchWorlds() {
      try {
        // For now, we'll use a direct fetch to the langgraph agent
        // Later this will go through a proper API route
        const response = await fetch("/api/worlds");
        if (!response.ok) {
          throw new Error("Failed to fetch worlds");
        }
        const data = await response.json();
        setWorlds(data.worlds ?? []);
      } catch (err) {
        console.error("Failed to fetch worlds:", err);
        // Fallback: show instruction to load via agent
        setError("Could not load worlds. Start a session to create or load worlds.");
      } finally {
        setLoading(false);
      }
    }

    fetchWorlds();
  }, []);

  return (
    <main className="min-h-screen p-8 bg-[var(--background)]">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-pixel font-bold text-[var(--accent)] mb-2">RPG MCP</h1>
          <p className="text-[var(--foreground-muted)] text-lg">AI-Powered Game Master</p>
        </header>

        {/* Quick Start */}
        <section className="mb-12">
          <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none p-6 text-center">
            <h2 className="text-xl font-pixel font-semibold text-[var(--foreground)] mb-4">Quick Start</h2>
            <p className="text-[var(--foreground-muted)] mb-4">
              Create a new world with AI, or jump into an existing one.
            </p>
            <div className="flex gap-4 justify-center flex-wrap">
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-6 py-3 bg-[var(--primary)] hover:bg-[var(--primary)]/80 text-[var(--primary-foreground)] rounded-none font-pixel font-semibold transition-colors flex items-center gap-2 border-2 border-[var(--primary)]"
              >
                <SparklesIcon />
                Create New World
              </button>
              <button
                type="button"
                onClick={handleQuickStart}
                className="px-6 py-3 bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]/80 text-[var(--foreground)] rounded-none font-pixel font-semibold transition-colors border-2 border-[var(--foreground-muted)]/30"
              >
                Quick Play
              </button>
            </div>
          </div>
        </section>

        {/* World List */}
        <section>
          <h2 className="text-2xl font-pixel font-semibold mb-6 text-[var(--accent)]">Available Worlds</h2>

          {loading ? (
            <div className="text-center py-8">
              <div className="animate-pulse text-[var(--foreground-muted)] font-pixel">Loading worlds...</div>
            </div>
          ) : error ? (
            <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none p-6 text-center">
              <p className="text-[var(--foreground-muted)] mb-4">{error}</p>
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-4 py-2 bg-[var(--surface-elevated)] hover:bg-[var(--surface-elevated)]/80 rounded-none font-pixel transition-colors border-2 border-[var(--foreground-muted)]/30"
              >
                Create New World
              </button>
            </div>
          ) : worlds.length === 0 ? (
            <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none p-6 text-center">
              <p className="text-[var(--foreground-muted)] mb-4">No worlds found. Create your first world!</p>
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-4 py-2 bg-[var(--primary)] hover:bg-[var(--primary)]/80 text-[var(--primary-foreground)] rounded-none font-pixel transition-colors border-2 border-[var(--primary)]"
              >
                Create World
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {worlds.map((world) => (
                <WorldCard key={world.id} world={world} />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SparklesIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="w-5 h-5"
      aria-hidden="true"
    >
      <path d="M10.868 2.884c-.321-.772-1.415-.772-1.736 0l-1.83 4.401-4.753.381c-.833.067-1.171 1.107-.536 1.651l3.62 3.102-1.106 4.637c-.194.813.691 1.456 1.405 1.02L10 15.591l4.069 2.485c.713.436 1.598-.207 1.404-1.02l-1.106-4.637 3.62-3.102c.635-.544.297-1.584-.536-1.65l-4.752-.382-1.831-4.401z" />
    </svg>
  );
}

function WorldCard({ world }: { world: WorldPack }) {
  return (
    <Link
      href={`/world/${world.id}`}
      className="block bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none p-5 hover:bg-[var(--surface-elevated)] hover:border-[var(--accent)]/50 transition-all"
    >
      <h3 className="text-lg font-pixel font-semibold text-[var(--accent)] mb-2">{world.name}</h3>
      {world.description && (
        <p className="text-[var(--foreground-muted)] text-sm line-clamp-2">{world.description}</p>
      )}
      {world.tier && (
        <span className="inline-block mt-3 text-xs font-pixel bg-[var(--surface-elevated)] text-[var(--foreground-secondary)] px-2 py-1 rounded-none border border-[var(--foreground-muted)]/30">
          {world.tier}
        </span>
      )}
    </Link>
  );
}
