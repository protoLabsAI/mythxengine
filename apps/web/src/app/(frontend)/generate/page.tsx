"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { GameMenuLayout } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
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
  {
    label: "Post-Apocalypse",
    seed: "survivors in a post-apocalyptic wasteland with mutant creatures",
  },
  { label: "Space Station", seed: "crew of a deep space station encountering alien mysteries" },
];

/**
 * GeneratePage - World Forge
 *
 * Retro game-style world generation screen.
 * Uses GameMenuLayout for viewport constraints.
 *
 * Layout:
 * ```
 * ┌──────────────────────────────────────────┐
 * │  WORLD FORGE                             │
 * ├──────────────────────────────────────────┤
 * │                                          │
 * │  DESCRIBE YOUR WORLD:                    │
 * │  ┌─────────────────────────────────────┐ │
 * │  │ A dark fantasy realm where...      │ │
 * │  │                                     │ │
 * │  └─────────────────────────────────────┘ │
 * │                                          │
 * │  QUICK IDEAS:                            │
 * │  [Cyberpunk] [Medieval] [Space Opera]   │
 * │                                          │
 * │  FORGING PROGRESS:                       │
 * │  ████████░░░░░░░░░░░░  45%              │
 * │  Generating monsters...                  │
 * │                                          │
 * └──────────────────────────────────────────┘
 * ```
 */
export default function GeneratePage() {
  const router = useRouter();
  const [packId, setPackId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCampaignSeed, setPendingCampaignSeed] = useState<string | null>(null);
  const runTriggeredRef = useRef(false);

  const { progress, isConnected, connectionState } = useWorldGenProgress(packId ?? "");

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

  const handleGenerate = useCallback(
    async (campaignSeed: string) => {
      if (!campaignSeed.trim() || isStarting) return;

      setIsStarting(true);
      setError(null);
      runTriggeredRef.current = false;

      try {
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
        setPendingCampaignSeed(campaignSeed.trim());
        setPackId(newPackId);

        console.log(
          "[GeneratePage] Waiting for WebSocket connection before starting generation:",
          newPackId
        );
      } catch (err) {
        console.error("[GeneratePage] Error:", err);
        setError(err instanceof Error ? err.message : "Failed to start generation");
        setIsStarting(false);
        setPackId(null);
      }
    },
    [isStarting]
  );

  const handleSuggestionClick = (seed: string) => {
    handleGenerate(seed);
  };

  const isGenerating =
    isStarting ||
    (packId &&
      progress.phase !== "idle" &&
      progress.phase !== "error" &&
      progress.phase !== "complete");

  return (
    <GameMenuLayout preset="retro" frameVariant="ornate" screenEffect="vignette">
      <div className="h-full flex flex-col overflow-hidden">
        {/* Header Bar */}
        <header
          className={cn(
            "px-4 py-3 flex items-center justify-between",
            "border-b-4 border-[var(--accent)]",
            "bg-[var(--surface)]"
          )}
        >
          <div className="flex items-center gap-3">
            <Icon name="ui-star" size="sm" className="text-[var(--accent)]" />
            <span className="font-pixel text-[length:var(--typo-heading)] text-[var(--accent)]">
              WORLD FORGE
            </span>
          </div>
          <nav className="flex items-center gap-4">
            <Link
              href="/"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              MENU
            </Link>
            <Link
              href="/worlds"
              className={cn(
                typo.bodyPixel,
                "text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              )}
            >
              WORLDS
            </Link>
          </nav>
        </header>

        {/* Main Content */}
        <ScrollArea
          variant="pixel"
          className="flex-1 p-6 flex flex-col items-center justify-center"
        >
          <div className="w-full max-w-xl">
            {/* Title + Input — hidden during generation */}
            {!isGenerating && (
              <>
                <div className="text-center mb-8">
                  <h1 className="font-pixel text-2xl text-[var(--accent)] mb-2">
                    Create a New World
                  </h1>
                  <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
                    Describe your world and the AI will generate everything you need to play
                  </p>
                </div>

                <PixelWindow title="WORLD DESCRIPTION" variant="ornate" className="mb-6">
                  <GenerateInput
                    onSubmit={handleGenerate}
                    disabled={!!isGenerating}
                    placeholder="A dark fantasy kingdom where undead roam the countryside..."
                  />
                </PixelWindow>
              </>
            )}

            {/* Error Display */}
            {error && !packId && (
              <PixelWindow variant="simple" className="mb-6 border-[var(--destructive)]">
                <div className="text-center">
                  <Icon
                    name="ui-alert-triangle"
                    size="md"
                    className="mx-auto mb-2 text-[var(--destructive)]"
                  />
                  <div className="font-pixel text-[length:var(--typo-body)] text-[var(--destructive)] mb-2">
                    Error
                  </div>
                  <div className={cn(typo.bodyPixel, "text-[var(--foreground-muted)] mb-3")}>
                    {error}
                  </div>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    className={cn(
                      "px-4 py-2 bg-[var(--destructive)] hover:bg-[var(--destructive)]/80 text-[var(--destructive-foreground)]",
                      typo.bodyPixel
                    )}
                  >
                    Try Again
                  </button>
                </div>
              </PixelWindow>
            )}

            {/* Connection Status */}
            {packId && connectionState === "connecting" && (
              <div
                className={cn("mb-4 text-center text-[var(--foreground-muted)]", typo.bodyPixel)}
              >
                Connecting to progress updates...
              </div>
            )}
            {packId && connectionState === "error" && (
              <div className={cn("mb-4 text-center text-[var(--warning)]", typo.bodyPixel)}>
                Connection error - attempting to reconnect...
              </div>
            )}
            {packId &&
              connectionState === "disconnected" &&
              progress.phase !== "complete" &&
              progress.phase !== "error" && (
                <div className={cn("mb-4 text-center text-[var(--warning)]", typo.bodyPixel)}>
                  Reconnecting...
                </div>
              )}

            {/* Suggestions or Progress */}
            {!packId && status.phase === "idle" && !error ? (
              <PixelWindow title="QUICK IDEAS" variant="simple">
                <p
                  className={cn(typo.bodyPixel, "text-[var(--foreground-muted)] mb-4 text-center")}
                >
                  Try one of these:
                </p>
                <SuggestionBadges
                  suggestions={SUGGESTIONS}
                  onSelect={handleSuggestionClick}
                  disabled={!!isGenerating}
                />
              </PixelWindow>
            ) : packId ? (
              <PixelWindow title="FORGING PROGRESS" variant="default">
                <GenerationProgress status={status} />
              </PixelWindow>
            ) : null}
          </div>
        </ScrollArea>
      </div>
    </GameMenuLayout>
  );
}
