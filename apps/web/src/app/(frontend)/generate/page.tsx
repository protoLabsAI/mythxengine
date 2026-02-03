"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { GenerateInput } from "@/components/generate/generate-input";
import { SuggestionBadges } from "@/components/generate/suggestion-badges";
import { GenerationProgress } from "@/components/generate/generation-progress";
import { useWorldGenProgress } from "@/hooks/useEventBus";
import type { GenerationStatus } from "@/types/generation";

const SUGGESTIONS = [
  { label: "Noir Detective", seed: "hardboiled noir detective in a rain-soaked 1940s city" },
  { label: "Cosmic Horror", seed: "cosmic horror investigators in a small New England town" },
  { label: "Steampunk", seed: "steampunk airship pirates in a world of floating islands" },
  { label: "Fantasy Heist", seed: "fantasy thieves guild planning an impossible heist" },
  { label: "Post-Apocalypse", seed: "survivors in a post-apocalyptic wasteland with mutant creatures" },
  { label: "Space Station", seed: "crew of a deep space station encountering alien mysteries" },
];

/**
 * Generate page using Event Bus for real-time progress updates
 */
export default function GeneratePage() {
  const router = useRouter();
  const [packId, setPackId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pending campaign seed - used to trigger run after WebSocket connects
  const [pendingCampaignSeed, setPendingCampaignSeed] = useState<string | null>(null);
  const runTriggeredRef = useRef(false);

  // Subscribe to WebSocket for progress updates when packId is set
  const { progress, isConnected, connectionState } = useWorldGenProgress(packId ?? "");

  // Convert WorldGenProgress to GenerationStatus for the component
  const status: GenerationStatus = packId
    ? {
        phase: progress.phase,
        message: progress.message,
        progress: progress.progress,
        worldId: progress.worldId,
        error: progress.error,
      }
    : { phase: "idle", message: "" };

  // Trigger run API when WebSocket connects and we have a pending seed
  useEffect(() => {
    if (!packId || !pendingCampaignSeed || !isConnected || runTriggeredRef.current) {
      return;
    }

    // Mark as triggered to prevent duplicate calls
    runTriggeredRef.current = true;
    const campaignSeed = pendingCampaignSeed;

    const triggerRun = async () => {
      try {
        console.log("[GeneratePage] WebSocket connected, triggering generation:", packId);
        const runRes = await fetch("/api/generate/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            packId,
            campaignSeed,
          }),
        });

        if (!runRes.ok) {
          const data = await runRes.json();
          throw new Error(data.error || "Failed to start generation");
        }

        console.log("[GeneratePage] Generation started:", packId);
        setPendingCampaignSeed(null);
      } catch (err) {
        console.error("[GeneratePage] Error triggering run:", err);
        setError(err instanceof Error ? err.message : "Failed to start generation");
        setIsStarting(false);
        setPackId(null);
        setPendingCampaignSeed(null);
        runTriggeredRef.current = false;
      }
    };

    triggerRun();
  }, [packId, pendingCampaignSeed, isConnected]);

  // Redirect to world page on completion
  useEffect(() => {
    if (progress.phase === "complete" && packId) {
      const timer = setTimeout(() => {
        router.push(`/world/${packId}`);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [progress.phase, packId, router]);

  const handleGenerate = useCallback(async (campaignSeed: string) => {
    if (!campaignSeed.trim() || isStarting) return;

    setIsStarting(true);
    setError(null);
    runTriggeredRef.current = false;

    try {
      // Step 1: Create the Worlds doc
      const startRes = await fetch("/api/generate/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignSeed: campaignSeed.trim() }),
      });

      if (!startRes.ok) {
        const data = await startRes.json();
        throw new Error(data.error || "Failed to start generation");
      }

      const { packId: newPackId } = await startRes.json();

      // Step 2: Set packId (triggers WebSocket connection) and pending seed
      // The run API will be called by the useEffect when WebSocket connects
      setPendingCampaignSeed(campaignSeed.trim());
      setPackId(newPackId);

      console.log("[GeneratePage] Waiting for WebSocket connection before starting generation:", newPackId);
    } catch (err) {
      console.error("[GeneratePage] Error:", err);
      setError(err instanceof Error ? err.message : "Failed to start generation");
      setIsStarting(false);
      setPackId(null);
    }
  }, [isStarting]);

  const handleSuggestionClick = (seed: string) => {
    handleGenerate(seed);
  };

  const isGenerating = isStarting || (packId && progress.phase !== "idle" && progress.phase !== "error" && progress.phase !== "complete");

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-8">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-pixel font-bold text-[var(--accent)] mb-3">
            Create a New World
          </h1>
          <p className="text-[var(--foreground-muted)] text-lg">
            Describe your world and the AI will generate everything you need to play
          </p>
        </header>

        {/* Main Input */}
        <div className="mb-8">
          <GenerateInput
            onSubmit={handleGenerate}
            disabled={!!isGenerating}
            placeholder="Describe your world... (e.g., 'cyberpunk megacity with corporate espionage')"
          />
        </div>

        {/* Error Display */}
        {error && !packId && (
          <div className="mb-8 bg-red-900/20 border-2 border-red-700/50 rounded-none p-4 text-center">
            <div className="text-red-400 font-pixel font-medium mb-2">Error</div>
            <div className="text-red-300 text-sm">{error}</div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="mt-3 px-4 py-2 bg-red-700 hover:bg-red-600 rounded-none font-pixel text-sm transition-colors"
            >
              Try Again
            </button>
          </div>
        )}

        {/* Connection Status */}
        {packId && connectionState === "connecting" && (
          <div className="mb-4 text-center text-[var(--foreground-muted)] font-pixel text-sm">
            Connecting to progress updates...
          </div>
        )}
        {packId && connectionState === "error" && (
          <div className="mb-4 text-center text-amber-400 font-pixel text-sm">
            Connection error - attempting to reconnect...
          </div>
        )}
        {packId && connectionState === "disconnected" && progress.phase !== "complete" && progress.phase !== "error" && (
          <div className="mb-4 text-center text-amber-400 font-pixel text-sm">
            Reconnecting...
          </div>
        )}

        {/* Suggestions or Progress */}
        {!packId && status.phase === "idle" && !error ? (
          <div className="text-center">
            <p className="text-sm font-pixel text-[var(--foreground-muted)] mb-4">Try one of these:</p>
            <SuggestionBadges
              suggestions={SUGGESTIONS}
              onSelect={handleSuggestionClick}
              disabled={!!isGenerating}
            />
          </div>
        ) : packId ? (
          <GenerationProgress status={status} />
        ) : null}

        {/* Back Link */}
        <div className="mt-12 text-center">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)] font-pixel text-sm transition-colors"
          >
            &larr; Back to Home
          </button>
        </div>
      </div>
    </main>
  );
}
