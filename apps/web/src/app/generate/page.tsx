"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { CopilotKit } from "@copilotkit/react-core";
import { GenerateInput } from "@/components/generate/generate-input";
import { SuggestionBadges } from "@/components/generate/suggestion-badges";
import { GenerationProgress } from "@/components/generate/generation-progress";
import { useWorldGenAgent, type WorldGenState } from "@/hooks/use-world-gen-agent";

// Map WorldGenState to GenerationStatus for the progress component
export interface GenerationStatus {
  phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
  message: string;
  progress?: number;
  worldId?: string;
  error?: string;
}

function stateToStatus(state: WorldGenState | null | undefined): GenerationStatus {
  // Check for null, undefined, or empty object (no phase set yet)
  if (!state || !state.phase || state.phase === "idle") {
    return { phase: "idle", message: "" };
  }

  const messages: Record<string, string> = {
    idle: "",
    seed: "Creating world foundation...",
    wave1: "Generating core content...",
    wave2: "Building narrative elements...",
    assembly: "Assembling world pack...",
    complete: "World generation complete!",
    error: "Generation failed",
  };

  return {
    phase: state.phase,
    message: messages[state.phase] || "Generating...",
    progress: state.progress,
    worldId: state.worldId ?? undefined,
    error: state.error ?? undefined,
  };
}

const SUGGESTIONS = [
  { label: "Noir Detective", seed: "hardboiled noir detective in a rain-soaked 1940s city" },
  { label: "Cosmic Horror", seed: "cosmic horror investigators in a small New England town" },
  { label: "Steampunk", seed: "steampunk airship pirates in a world of floating islands" },
  { label: "Fantasy Heist", seed: "fantasy thieves guild planning an impossible heist" },
  { label: "Post-Apocalypse", seed: "survivors in a post-apocalyptic wasteland with mutant creatures" },
  { label: "Space Station", seed: "crew of a deep space station encountering alien mysteries" },
];

/**
 * Inner component that uses CopilotKit hooks
 * Must be rendered inside CopilotKit provider
 */
function GeneratePageContent() {
  const router = useRouter();
  const { state, generateWorld, isGenerating, isComplete } = useWorldGenAgent();
  const status = stateToStatus(state);

  // Redirect to world page on completion
  useEffect(() => {
    if (isComplete && state?.worldId) {
      const timer = setTimeout(() => {
        router.push(`/world/${state.worldId}`);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [isComplete, state?.worldId, router]);

  const handleGenerate = (campaignSeed: string) => {
    if (!campaignSeed.trim() || isGenerating) return;
    generateWorld(campaignSeed.trim());
  };

  const handleSuggestionClick = (seed: string) => {
    handleGenerate(seed);
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-8">
      <div className="w-full max-w-2xl">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold text-purple-400 mb-3">
            Create a New World
          </h1>
          <p className="text-gray-400 text-lg">
            Describe your world and the AI will generate everything you need to play
          </p>
        </header>

        {/* Main Input */}
        <div className="mb-8">
          <GenerateInput
            onSubmit={handleGenerate}
            disabled={isGenerating}
            placeholder="Describe your world... (e.g., 'cyberpunk megacity with corporate espionage')"
          />
        </div>

        {/* Suggestions or Progress */}
        {status.phase === "idle" ? (
          <div className="text-center">
            <p className="text-sm text-gray-500 mb-4">Try one of these:</p>
            <SuggestionBadges
              suggestions={SUGGESTIONS}
              onSelect={handleSuggestionClick}
              disabled={isGenerating}
            />
          </div>
        ) : (
          <GenerationProgress status={status} />
        )}

        {/* Back Link */}
        <div className="mt-12 text-center">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors"
          >
            &larr; Back to Home
          </button>
        </div>
      </div>
    </main>
  );
}

/**
 * Generate page with CopilotKit provider for worldGenAgent
 */
export default function GeneratePage() {
  const [mounted, setMounted] = useState(false);

  // Generate a stable thread ID for this session (only on client)
  const threadId = useMemo(() => {
    if (typeof crypto !== "undefined") {
      return crypto.randomUUID();
    }
    return "generate-session";
  }, []);

  // Wait for client-side mount before rendering CopilotKit
  useEffect(() => {
    setMounted(true);
  }, []);

  // Show loading state during SSR
  if (!mounted) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-8">
        <div className="w-full max-w-2xl text-center">
          <h1 className="text-4xl font-bold text-purple-400 mb-3">
            Create a New World
          </h1>
          <p className="text-gray-400 text-lg">Loading...</p>
        </div>
      </main>
    );
  }

  return (
    <CopilotKit
      runtimeUrl="/api/copilotkit"
      agent="worldGenAgent"
      threadId={threadId}
    >
      <GeneratePageContent />
    </CopilotKit>
  );
}
