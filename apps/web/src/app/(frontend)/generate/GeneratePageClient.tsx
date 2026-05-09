"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { AppShell, AppBar } from "@/components/layouts";
import { ScrollArea } from "@/components/ui/scroll-area";
import { GenerateInput } from "@/components/generate/generate-input";
import { SuggestionBadges } from "@/components/generate/suggestion-badges";
import { GenerationProgress } from "@/components/generate/generation-progress";
import { ConfigSetupGate } from "@/components/settings";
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
 * Wrapped in AppShell + AppBar for the universal 4:3 chrome (#296).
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
type Tier = "small" | "medium" | "large";
type WorldSettings = {
  lethality?: "low" | "medium" | "high" | "brutal";
  magicLevel?: "none" | "rare" | "common" | "high";
  technologyLevel?:
    | "primitive"
    | "medieval"
    | "renaissance"
    | "industrial"
    | "modern"
    | "futuristic";
  supernaturalPresence?: "subtle" | "common" | "pervasive";
};

export default function GeneratePageClient() {
  const router = useRouter();
  const [packId, setPackId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingCampaignSeed, setPendingCampaignSeed] = useState<string | null>(null);
  const runTriggeredRef = useRef(false);
  const [tier, setTier] = useState<Tier>("medium");
  const [settings, setSettings] = useState<WorldSettings>({});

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
            tier,
            ...(Object.keys(settings).length > 0 ? { settings } : {}),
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
          body: JSON.stringify({
            campaignSeed: campaignSeed.trim(),
            tier,
            ...(Object.keys(settings).length > 0 ? { settings } : {}),
          }),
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
    <AppShell withSettings>
      <AppBar
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Worlds", href: "/worlds" },
          { label: "Generate" },
        ]}
      />
      <ConfigSetupGate requires="llm">
        {/* Main workspace — single-column form fills the remaining frame.
          The page is a wizard so there are no per-state actions in the
          AppBar; the body holds its own forge button. */}
        <main className="flex-1 min-h-0 overflow-hidden">
          <ScrollArea
            variant="pixel"
            className="h-full p-6 flex flex-col items-center justify-center"
          >
            <div className="w-full max-w-xl">
              {/* Title + Input — hidden during generation */}
              {!isGenerating && (
                <>
                  <div className="text-center mb-8">
                    <h1 className="font-pixel text-[length:var(--typo-title)] text-[var(--accent)] mb-2">
                      Create a New World
                    </h1>
                    <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
                      Describe your world and the AI will generate everything you need to play
                    </p>
                  </div>

                  <PixelWindow title="WORLD DESCRIPTION" variant="ornate" className="mb-4">
                    <GenerateInput
                      onSubmit={handleGenerate}
                      disabled={!!isGenerating}
                      placeholder="A dark fantasy kingdom where undead roam the countryside..."
                    />
                  </PixelWindow>

                  {/* World Size */}
                  <PixelWindow title="WORLD SIZE" variant="simple" className="mb-4">
                    <div className="flex gap-2">
                      {(["small", "medium", "large"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTier(t)}
                          className={cn(
                            "flex-1 px-3 py-2 font-pixel text-[9px] uppercase border rounded-none transition-colors",
                            tier === t
                              ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]"
                              : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground-muted)]/50"
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <p
                      className={cn(
                        typo.bodyPixel,
                        "text-[var(--foreground-muted)] mt-2 text-center text-[9px]"
                      )}
                    >
                      {tier === "small" && "6 classes, 4 locations, 6 monsters"}
                      {tier === "medium" && "6 classes, 6 locations, 10 monsters"}
                      {tier === "large" && "6 classes, 10 locations, 15 monsters"}
                    </p>
                  </PixelWindow>

                  {/* World Style */}
                  <PixelWindow title="WORLD STYLE" variant="simple" className="mb-6">
                    <div className="space-y-3">
                      <SettingRow
                        label="Lethality"
                        value={settings.lethality}
                        options={["low", "medium", "high", "brutal"]}
                        onChange={(v) =>
                          setSettings((s) => ({ ...s, lethality: v as WorldSettings["lethality"] }))
                        }
                      />
                      <SettingRow
                        label="Magic"
                        value={settings.magicLevel}
                        options={["none", "rare", "common", "high"]}
                        onChange={(v) =>
                          setSettings((s) => ({
                            ...s,
                            magicLevel: v as WorldSettings["magicLevel"],
                          }))
                        }
                      />
                      <SettingRow
                        label="Technology"
                        value={settings.technologyLevel}
                        options={[
                          "primitive",
                          "medieval",
                          "renaissance",
                          "industrial",
                          "modern",
                          "futuristic",
                        ]}
                        onChange={(v) =>
                          setSettings((s) => ({
                            ...s,
                            technologyLevel: v as WorldSettings["technologyLevel"],
                          }))
                        }
                      />
                      <SettingRow
                        label="Supernatural"
                        value={settings.supernaturalPresence}
                        options={["subtle", "common", "pervasive"]}
                        onChange={(v) =>
                          setSettings((s) => ({
                            ...s,
                            supernaturalPresence: v as WorldSettings["supernaturalPresence"],
                          }))
                        }
                      />
                    </div>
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
                    className={cn(
                      typo.bodyPixel,
                      "text-[var(--foreground-muted)] mb-4 text-center"
                    )}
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
        </main>
      </ConfigSetupGate>
    </AppShell>
  );
}

function SettingRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <span className="font-pixel text-[9px] text-[var(--foreground-muted)] uppercase tracking-wider block mb-1">
        {label}
      </span>
      <div className="flex flex-wrap gap-1">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(value === opt ? "" : opt)}
            className={cn(
              "px-2 py-1 font-pixel text-[8px] uppercase border rounded-none transition-colors",
              value === opt
                ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                : "border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]/60 hover:border-[var(--foreground-muted)]/40"
            )}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}
