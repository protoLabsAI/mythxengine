"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GenerateInput } from "@/components/generate/generate-input";
import { SuggestionBadges } from "@/components/generate/suggestion-badges";
import { GenerationProgress } from "@/components/generate/generation-progress";

export interface GenerationStatus {
  phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
  message: string;
  progress?: number;
  worldId?: string;
  error?: string;
}

const SUGGESTIONS = [
  { label: "Noir Detective", seed: "hardboiled noir detective in a rain-soaked 1940s city" },
  { label: "Cosmic Horror", seed: "cosmic horror investigators in a small New England town" },
  { label: "Steampunk", seed: "steampunk airship pirates in a world of floating islands" },
  { label: "Fantasy Heist", seed: "fantasy thieves guild planning an impossible heist" },
  { label: "Post-Apocalypse", seed: "survivors in a post-apocalyptic wasteland with mutant creatures" },
  { label: "Space Station", seed: "crew of a deep space station encountering alien mysteries" },
];

export default function GeneratePage() {
  const router = useRouter();
  const [status, setStatus] = useState<GenerationStatus>({ phase: "idle", message: "" });
  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerate = async (campaignSeed: string) => {
    if (!campaignSeed.trim() || isGenerating) return;

    setIsGenerating(true);
    setStatus({ phase: "seed", message: "Creating world foundation..." });

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignSeed: campaignSeed.trim() }),
      });

      if (!response.ok) {
        throw new Error("Generation failed");
      }

      // Stream the generation progress
      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("No response stream");
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              setStatus(data);

              if (data.phase === "complete" && data.worldId) {
                // Redirect to the world page after a brief delay
                setTimeout(() => {
                  router.push(`/world/${data.worldId}`);
                }, 1000);
              }
            } catch {
              // Ignore parse errors
            }
          }
        }
      }
    } catch (error) {
      setStatus({
        phase: "error",
        message: "Generation failed",
        error: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsGenerating(false);
    }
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
