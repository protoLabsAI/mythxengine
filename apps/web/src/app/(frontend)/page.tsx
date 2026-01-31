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
    <main className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold text-purple-400 mb-2">RPG MCP</h1>
          <p className="text-gray-400 text-lg">AI-Powered Game Master</p>
        </header>

        {/* Quick Start */}
        <section className="mb-12">
          <div className="bg-gray-800 rounded-lg p-6 text-center">
            <h2 className="text-xl font-semibold mb-4">Quick Start</h2>
            <p className="text-gray-400 mb-4">
              Create a new world with AI, or jump into an existing one.
            </p>
            <div className="flex gap-4 justify-center flex-wrap">
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-6 py-3 bg-purple-600 hover:bg-purple-700 rounded-lg font-semibold transition-colors flex items-center gap-2"
              >
                <SparklesIcon />
                Create New World
              </button>
              <button
                type="button"
                onClick={handleQuickStart}
                className="px-6 py-3 bg-gray-700 hover:bg-gray-600 rounded-lg font-semibold transition-colors"
              >
                Quick Play
              </button>
            </div>
          </div>
        </section>

        {/* World List */}
        <section>
          <h2 className="text-2xl font-semibold mb-6 text-purple-300">Available Worlds</h2>

          {loading ? (
            <div className="text-center py-8">
              <div className="animate-pulse text-gray-400">Loading worlds...</div>
            </div>
          ) : error ? (
            <div className="bg-gray-800 rounded-lg p-6 text-center">
              <p className="text-gray-400 mb-4">{error}</p>
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg transition-colors"
              >
                Create New World
              </button>
            </div>
          ) : worlds.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-6 text-center">
              <p className="text-gray-400 mb-4">No worlds found. Create your first world!</p>
              <button
                type="button"
                onClick={handleNewWorld}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg transition-colors"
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
      className="block bg-gray-800 rounded-lg p-5 hover:bg-gray-750 hover:ring-1 hover:ring-purple-500 transition-all"
    >
      <h3 className="text-lg font-semibold text-purple-300 mb-2">{world.name}</h3>
      {world.description && (
        <p className="text-gray-400 text-sm line-clamp-2">{world.description}</p>
      )}
      {world.tier && (
        <span className="inline-block mt-3 text-xs bg-gray-700 text-gray-300 px-2 py-1 rounded">
          {world.tier}
        </span>
      )}
    </Link>
  );
}
