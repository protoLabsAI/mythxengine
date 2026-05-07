"use client";

import { cn } from "@/lib/utils";
import type { ScenePacingState, PacingStatus, SceneType } from "@/hooks/use-scene-pacing";

/**
 * Props for ScenePacingPanel
 */
export interface ScenePacingPanelProps {
  /** Pacing state from useScenePacing hook */
  pacing: ScenePacingState;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Color config for pacing status
 */
const PACING_COLORS: Record<
  PacingStatus,
  { bg: string; text: string; border: string; label: string }
> = {
  good: {
    bg: "bg-[var(--success)]/20",
    text: "text-[var(--success)]",
    border: "border-[var(--success)]/40",
    label: "Good",
  },
  dragging: {
    bg: "bg-[var(--error)]/20",
    text: "text-[var(--error)]",
    border: "border-[var(--error)]/40",
    label: "Dragging",
  },
  rushed: {
    bg: "bg-[var(--warning)]/20",
    text: "text-[var(--warning)]",
    border: "border-[var(--warning)]/40",
    label: "Rushed",
  },
};

/**
 * Scene type display config
 */
const SCENE_TYPE_CONFIG: Record<SceneType, { icon: string; label: string }> = {
  combat: { icon: "Sw", label: "Combat" },
  investigation: { icon: "?!", label: "Investigation" },
  conversation: { icon: "Npc", label: "Conversation" },
  travel: { icon: ">>", label: "Travel" },
  default: { icon: "--", label: "Scene" },
};

/**
 * Format minutes into a readable timer string
 */
function formatTimer(minutes: number): string {
  const mins = Math.floor(minutes);
  const secs = Math.floor((minutes - mins) * 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/**
 * Compute a progress percentage for the pacing bar
 */
function pacingProgress(minutes: number, thresholds: { normal: number; long: number }): number {
  if (minutes <= 0) return 0;
  if (minutes >= thresholds.long) return 100;
  return Math.min(100, (minutes / thresholds.long) * 100);
}

/**
 * ScenePacingPanel - Scene pacing indicator for GM view
 *
 * Displays real-time scene analysis:
 * - Pacing status indicator (green/amber/red)
 * - Scene timer
 * - Scene type badge
 * - Contextual suggestions when pacing is off
 *
 * Designed to fit compactly in a right sidebar.
 */
export function ScenePacingPanel({ pacing, className }: ScenePacingPanelProps) {
  const {
    sceneType,
    pacing: pacingStatus,
    minutesInScene,
    playerEnergy,
    suggestions,
    recommendation,
    thresholds,
    resetTimer,
  } = pacing;

  const colors = PACING_COLORS[pacingStatus];
  const sceneConfig = SCENE_TYPE_CONFIG[sceneType];
  const progress = pacingProgress(minutesInScene, thresholds);

  return (
    <div className={cn("flex flex-col", className)}>
      {/* Header */}
      <div className="px-3 py-2 border-b-2 border-[var(--foreground-muted)]/30 flex items-center justify-between">
        <h3 className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
          Scene Pacing
        </h3>
        <button
          type="button"
          onClick={resetTimer}
          className="text-[10px] font-pixel text-[var(--foreground-muted)] hover:text-[var(--foreground-secondary)]"
          title="Reset scene timer"
        >
          Reset
        </button>
      </div>

      {/* Status row: scene type + pacing indicator + timer */}
      <div className="px-3 py-2 flex items-center gap-2">
        {/* Scene type badge */}
        <span
          className={cn(
            "px-1.5 py-0.5 text-[10px] font-pixel font-bold uppercase",
            "border-2 border-[var(--foreground-muted)]/30 text-[var(--foreground-secondary)]"
          )}
          title={`Scene type: ${sceneConfig.label}`}
        >
          {sceneConfig.icon}
        </span>

        {/* Pacing status badge */}
        <span
          className={cn(
            "px-1.5 py-0.5 text-[10px] font-pixel font-bold uppercase",
            "border-2",
            colors.bg,
            colors.text,
            colors.border
          )}
        >
          {colors.label}
        </span>

        {/* Timer */}
        <span
          className="ml-auto text-[length:var(--typo-body)] font-mono text-[var(--foreground-primary)]"
          title="Time in scene"
        >
          {formatTimer(minutesInScene)}
        </span>
      </div>

      {/* Progress bar */}
      <div className="px-3 pb-2">
        <div className="h-1.5 w-full bg-[var(--foreground-muted)]/20 rounded-none overflow-hidden">
          <div
            className={cn(
              "h-full transition-[width] duration-200 [transition-timing-function:steps(8,end)]",
              pacingStatus === "good"
                ? "bg-[var(--success)]"
                : pacingStatus === "rushed"
                  ? "bg-[var(--warning)]"
                  : "bg-[var(--error)]"
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex justify-between mt-0.5">
          <span className="text-[9px] font-pixel text-[var(--foreground-muted)]">0</span>
          <span className="text-[9px] font-pixel text-[var(--foreground-muted)]">
            {thresholds.normal}m
          </span>
          <span className="text-[9px] font-pixel text-[var(--foreground-muted)]">
            {thresholds.long}m
          </span>
        </div>
      </div>

      {/* Player energy indicator */}
      <div className="px-3 pb-2 flex items-center gap-1.5">
        <span className="text-[10px] font-pixel text-[var(--foreground-muted)]">Energy:</span>
        <span
          className={cn(
            "text-[10px] font-pixel font-bold",
            playerEnergy === "high"
              ? "text-[var(--success)]"
              : playerEnergy === "medium"
                ? "text-[var(--warning)]"
                : "text-[var(--error)]"
          )}
        >
          {playerEnergy.toUpperCase()}
        </span>
      </div>

      {/* Suggestions (only when pacing is off) */}
      {suggestions.length > 0 && (
        <div className="px-3 pb-2 border-t-2 border-[var(--foreground-muted)]/30 pt-2">
          <h4 className="text-[10px] font-pixel text-[var(--foreground-secondary)] mb-1 uppercase">
            Suggestions
          </h4>
          <ul className="space-y-1">
            {suggestions.map((suggestion, i) => (
              <li
                key={i}
                className="text-[10px] font-pixel text-[var(--foreground-muted)] leading-tight pl-2 border-l-2 border-[var(--foreground-muted)]/30"
              >
                {suggestion}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Recommendation */}
      <div className="px-3 py-2 border-t-2 border-[var(--foreground-muted)]/30">
        <p className={cn("text-[10px] font-pixel italic", colors.text)}>{recommendation}</p>
      </div>
    </div>
  );
}
