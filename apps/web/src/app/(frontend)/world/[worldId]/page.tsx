"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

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

export default function WorldPage() {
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
          setError("This world does not exist yet. It may still be generating, or generation may have failed.");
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
    const sessionId = crypto.randomUUID();
    router.push(`/world/${worldId}/session/${sessionId}`);
  };

  return (
    <main className="min-h-screen p-8">
      <div className="max-w-4xl mx-auto">
        {/* Breadcrumb */}
        <nav className="mb-6 text-sm">
          <Link href="/" className="text-gray-400 hover:text-purple-400">
            Home
          </Link>
          <span className="mx-2 text-gray-600">/</span>
          <span className="text-gray-300">{world?.name ?? worldId}</span>
        </nav>

        {/* Header */}
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-purple-400 mb-2">
            {world?.name ?? "Loading..."}
          </h1>
          {world?.description && (
            <p className="text-gray-400">{world.description}</p>
          )}
        </header>

        {/* New Session Button */}
        <section className="mb-8">
          {world?.exists === false ? (
            <div className="bg-red-900/20 border border-red-700 rounded-lg p-4 text-center">
              <p className="text-red-400 font-medium mb-2">World Not Ready</p>
              <p className="text-red-300 text-sm mb-4">
                {error || "This world pack has not been created yet."}
              </p>
              <button
                type="button"
                onClick={() => router.push("/generate")}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm transition-colors"
              >
                Create a New World
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleNewSession}
              disabled={loading}
              className="w-full py-4 bg-purple-600 hover:bg-purple-700 rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Start New Session
            </button>
          )}
        </section>

        {/* Sessions List */}
        <section>
          <h2 className="text-xl font-semibold mb-4 text-gray-300">
            Previous Sessions
          </h2>

          {loading ? (
            <div className="text-center py-8">
              <div className="animate-pixel-pulse text-gray-400">Loading sessions...</div>
            </div>
          ) : error ? (
            <div className="bg-gray-800 rounded-lg p-4 text-center">
              <p className="text-gray-500 text-sm">{error}</p>
            </div>
          ) : sessions.length === 0 ? (
            <div className="bg-gray-800 rounded-lg p-6 text-center">
              <p className="text-gray-400">No previous sessions in this world.</p>
              <p className="text-gray-500 text-sm mt-2">
                Start a new session to begin your adventure!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((session) => (
                <SessionCard
                  key={session.id}
                  session={session}
                  worldId={worldId}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function SessionCard({
  session,
  worldId,
}: {
  session: Session;
  worldId: string;
}) {
  const displayId = `${session.id.slice(0, 8)}...`;

  return (
    <Link
      href={`/world/${worldId}/session/${session.id}`}
      className="block bg-gray-800 rounded-lg p-4 hover:bg-gray-750 hover:ring-1 hover:ring-purple-500 transition-all"
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium text-gray-200">{session.name}</h3>
          <span className="text-xs text-gray-500 font-mono">{displayId}</span>
        </div>
        {session.lastPlayed && (
          <span className="text-xs text-gray-500">
            Last played: {new Date(session.lastPlayed).toLocaleDateString()}
          </span>
        )}
      </div>
    </Link>
  );
}
