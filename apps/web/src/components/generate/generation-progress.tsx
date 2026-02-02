"use client";

import React from "react";
import {
  PixelMotion,
  PixelButton,
  PixelStatusBar,
  PixelSpinner,
  PixelIcon,
} from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { GenerationStatus } from "@/types/generation";

interface GenerationProgressProps {
  status: GenerationStatus;
}

const PHASES = [
  { id: "seed", label: "World Seed", description: "Creating foundation" },
  { id: "wave1", label: "Core Content", description: "Archetypes, monsters, items, locations, NPCs" },
  { id: "wave2", label: "Narrative", description: "Situations and story arcs" },
  { id: "assembly", label: "Assembly", description: "Building world pack" },
  { id: "complete", label: "Complete", description: "World ready!" },
];

export function GenerationProgress({ status }: GenerationProgressProps) {
  const currentPhaseIndex = PHASES.findIndex((p) => p.id === status.phase);
  const overallProgress = status.progress ?? ((currentPhaseIndex + 1) / PHASES.length) * 100;

  if (status.phase === "error") {
    const isServiceUnavailable = status.error?.includes("unavailable") || status.error?.includes("not running");

    return (
      <PixelMotion
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-red-900/20 border border-red-700 rounded-lg p-6"
      >
        <div className="text-center mb-4">
          <div className="text-red-400 font-medium mb-2">Generation Failed</div>
          <div className="text-red-300 text-sm">{status.message}</div>
        </div>

        {isServiceUnavailable && (
          <div className="bg-gray-800/50 rounded-lg p-4 mb-4">
            <p className="text-gray-300 text-sm mb-2">
              To generate worlds, you need to start the LangGraph agent server:
            </p>
            <code className="block bg-gray-900 text-green-400 p-2 rounded text-xs font-mono">
              cd apps/agent && pnpm dev
            </code>
          </div>
        )}

        {status.error && !isServiceUnavailable && (
          <div className="text-gray-400 text-xs mb-4 text-center">
            {status.error}
          </div>
        )}

        <div className="text-center">
          <PixelButton
            variant="pixel"
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-red-700 text-sm"
          >
            Try Again
          </PixelButton>
        </div>
      </PixelMotion>
    );
  }

  return (
    <PixelMotion
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gray-800/50 border border-gray-700 rounded-xl p-6"
    >
      {/* Current Status */}
      <div className="text-center mb-6">
        <div className="flex items-center justify-center gap-3 mb-2">
          {status.phase !== "complete" && (
            <PixelIcon animation="pulse" intensity="strong">
              <span className="inline-flex rounded-full h-3 w-3 bg-purple-500" />
            </PixelIcon>
          )}
          <span className="text-lg font-medium text-purple-300">
            {status.message}
          </span>
        </div>
        {status.progress !== undefined && (
          <div className="text-sm text-gray-500">
            {Math.round(status.progress)}% complete
          </div>
        )}
      </div>

      {/* Overall progress bar */}
      <div className="mb-6">
        <PixelStatusBar
          value={overallProgress}
          max={100}
          variant="progress"
          fillColor="#a855f7"
          backgroundColor="rgba(0, 0, 0, 0.3)"
          className="h-2 rounded-full"
        />
      </div>

      {/* Phase Progress */}
      <div className="space-y-3">
        {PHASES.map((phase, index) => {
          // Treat "complete" phase as completed, not current (shows checkmark not spinner)
          const isComplete = index < currentPhaseIndex ||
            (status.phase === "complete" && phase.id === "complete");
          const isCurrent = phase.id === status.phase && status.phase !== "complete";
          const isPending = index > currentPhaseIndex && status.phase !== "complete";

          return (
            <PixelMotion
              key={phase.id}
              animate={{
                opacity: isPending ? 0.5 : 1,
                x: isCurrent ? 4 : 0,
              }}
              className={cn(
                "flex items-center gap-4 p-3 rounded-lg transition-colors",
                isComplete && "bg-green-900/20",
                isCurrent && "bg-purple-900/20"
              )}
            >
              {/* Status Icon */}
              <div className="flex-shrink-0">
                {isComplete ? (
                  <PixelMotion
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    steps={4}
                    duration="fast"
                  >
                    <CheckIcon className="w-5 h-5 text-green-400" />
                  </PixelMotion>
                ) : isCurrent ? (
                  <PixelSpinner className="w-5 h-5 text-purple-400" />
                ) : (
                  <CircleIcon className="w-5 h-5 text-gray-600" />
                )}
              </div>

              {/* Phase Info */}
              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    "font-medium",
                    isComplete && "text-green-300",
                    isCurrent && "text-purple-300",
                    isPending && "text-gray-500"
                  )}
                >
                  {phase.label}
                </div>
                <div className="text-xs text-gray-500 truncate">
                  {phase.description}
                </div>
              </div>
            </PixelMotion>
          );
        })}
      </div>

      {/* Success Message */}
      {status.phase === "complete" && (
        <PixelMotion
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="mt-6 text-center"
        >
          <div className="text-green-400 font-medium mb-2">
            World Created Successfully!
          </div>
          <div className="text-sm text-gray-400">
            Redirecting to your new world...
          </div>
        </PixelMotion>
      )}
    </PixelMotion>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function CircleIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
    </svg>
  );
}
