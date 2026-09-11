"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { PixelWindow } from "@/components/fantasy";
import { AppShell, AppBar } from "@/components/layouts";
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
 * Desktop: description/quick ideas beside size/style so the complete form
 * fits inside the game frame. Narrow containers stack; generation progress
 * replaces the form and can scroll when it needs more room.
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

/**
 * Body of `POST /api/generate/start`. The pending `/api/generate/run` call
 * replays this exact object (plus `packId`) instead of re-reading the form:
 * for demo installs, `/run` only proceeds when its (campaignSeed, tier,
 * settings) tuple hashes to the one `/start` stamped on the pack, so the two
 * requests must never be assembled separately.
 */
type StartInput = {
  campaignSeed: string;
  tier: Tier;
  settings?: WorldSettings;
};

export default function GeneratePageClient() {
  const router = useRouter();
  const [packId, setPackId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRunInput, setPendingRunInput] = useState<StartInput | null>(null);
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

  // Trigger run API when WebSocket connects and we have a pending start input
  useEffect(() => {
    if (!packId || !pendingRunInput || !isConnected || runTriggeredRef.current) {
      return;
    }

    runTriggeredRef.current = true;
    const input = pendingRunInput;

    const triggerRun = async () => {
      try {
        console.log("[GeneratePage] WebSocket connected, triggering generation:", packId);
        const runRes = await fetch("/api/generate/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ packId, ...input }),
        });

        if (!runRes.ok) {
          const data = await runRes.json();
          throw new Error(data.error || "Failed to start generation");
        }

        console.log("[GeneratePage] Generation started:", packId);
        setPendingRunInput(null);
      } catch (err) {
        console.error("[GeneratePage] Error triggering run:", err);
        setError(err instanceof Error ? err.message : "Failed to start generation");
        setIsStarting(false);
        setPackId(null);
        setPendingRunInput(null);
        runTriggeredRef.current = false;
      }
    };

    triggerRun();
  }, [packId, pendingRunInput, isConnected]);

  // Redirect to world page on completion
  useEffect(() => {
    if (progress.phase === "complete" && packId) {
      const timer = setTimeout(() => {
        router.push(`/world/${packId}`);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [progress.phase, packId, router]);

  // A plain function, not useCallback: neither GenerateInput nor
  // SuggestionBadges is memoized, so a stable identity buys nothing, while a
  // hand-kept dependency list (this repo doesn't lint exhaustive-deps) once
  // froze the submitted tier/settings at their defaults (#699).
  const handleGenerate = async (campaignSeed: string) => {
    if (!campaignSeed.trim() || isStarting) return;

    setIsStarting(true);
    setError(null);
    runTriggeredRef.current = false;

    const input: StartInput = {
      campaignSeed: campaignSeed.trim(),
      tier,
      ...(Object.keys(settings).length > 0 ? { settings } : {}),
    };

    try {
      const startRes = await fetch("/api/generate/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });

      if (!startRes.ok) {
        const data = await startRes.json();
        throw new Error(data.error || "Failed to start generation");
      }

      const { packId: newPackId } = await startRes.json();
      setPendingRunInput(input);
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
  };

  const updateSetting = <K extends keyof WorldSettings>(key: K, value: WorldSettings[K]) =>
    setSettings((current) => {
      const next = { ...current };
      // A deselected style is removed, never sent as an empty value the
      // /start schema would reject.
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    });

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
        {/* Fit the desktop frame with two independent columns. Narrow windows
          retain normal scrolling rather than clipping or shrinking controls. */}
        <main className="@container/forge flex-1 min-h-0 overflow-auto p-3">
          <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center gap-3">
            {/* Title + Input — hidden during generation */}
            {!isGenerating && (
              <>
                <div className="text-center">
                  <h1 className="font-pixel text-[length:var(--typo-title)] text-[var(--accent)] mb-1">
                    Create a New World
                  </h1>
                  <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
                    Describe a world, choose its size and style, then forge it.
                  </p>
                </div>

                <div className="grid min-w-0 gap-3 @min-[720px]/forge:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-2">
                    <PixelWindow title="WORLD DESCRIPTION" variant="ornate">
                      <GenerateInput
                        onSubmit={handleGenerate}
                        disabled={!!isGenerating}
                        placeholder="A dark fantasy kingdom where undead roam the countryside..."
                      />
                    </PixelWindow>

                    {!packId && status.phase === "idle" && !error && (
                      <PixelWindow title="QUICK IDEAS" variant="simple">
                        <SuggestionBadges
                          suggestions={SUGGESTIONS}
                          onSelect={handleSuggestionClick}
                          disabled={!!isGenerating}
                        />
                      </PixelWindow>
                    )}

                    {error && !packId && (
                      <PixelWindow variant="simple" className="border-[var(--destructive)]">
                        <div role="alert" className="space-y-2 break-words">
                          <div className="flex items-center gap-2 text-[var(--destructive)]">
                            <Icon name="ui-alert-triangle" size="md" />
                            <span className={typo.bodyPixel}>Could not start generation</span>
                          </div>
                          <p className={cn(typo.bodyPixel, "text-[var(--foreground-muted)]")}>
                            {error}
                          </p>
                          <button
                            type="button"
                            onClick={() => setError(null)}
                            className={cn(
                              "px-4 py-2 bg-[var(--destructive)] text-[var(--destructive-foreground)]",
                              typo.bodyPixel
                            )}
                          >
                            Try Again
                          </button>
                        </div>
                      </PixelWindow>
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-2">
                    {/* World Size */}
                    <PixelWindow title="WORLD SIZE" variant="simple">
                      <div className="flex gap-2">
                        {(["small", "medium", "large"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            aria-pressed={tier === t}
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
                    <PixelWindow title="WORLD STYLE" variant="simple">
                      <div className="space-y-2">
                        <SettingRow
                          label="Lethality"
                          value={settings.lethality}
                          options={["low", "medium", "high", "brutal"]}
                          onChange={(v) => updateSetting("lethality", v)}
                        />
                        <SettingRow
                          label="Magic"
                          value={settings.magicLevel}
                          options={["none", "rare", "common", "high"]}
                          onChange={(v) => updateSetting("magicLevel", v)}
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
                          onChange={(v) => updateSetting("technologyLevel", v)}
                        />
                        <SettingRow
                          label="Supernatural"
                          value={settings.supernaturalPresence}
                          options={["subtle", "common", "pervasive"]}
                          onChange={(v) => updateSetting("supernaturalPresence", v)}
                        />
                      </div>
                    </PixelWindow>
                  </div>
                </div>
              </>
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

            {packId && (
              <PixelWindow
                title="FORGING PROGRESS"
                variant="default"
                className="mx-auto w-full max-w-xl"
              >
                <GenerationProgress status={status} />
              </PixelWindow>
            )}
          </div>
        </main>
      </ConfigSetupGate>
    </AppShell>
  );
}

/** One style row; clicking the selected option again clears it (`undefined`). */
function SettingRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: readonly T[];
  onChange: (value: T | undefined) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <span className="font-pixel text-[9px] text-[var(--foreground-muted)] uppercase tracking-wider block mb-1">
        {label}
      </span>
      <div className="flex flex-wrap gap-1">
        {options.map((opt) => (
          <button
            key={opt}
            type="button"
            aria-pressed={value === opt}
            onClick={() => onChange(value === opt ? undefined : opt)}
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
