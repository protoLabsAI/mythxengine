"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import type { OutcomeType, Position } from "./OutcomeBadge";

/**
 * GM Move types from the engine overhaul
 */
export type GMMove =
  | "reveal_unwelcome_truth"
  | "show_signs_of_doom"
  | "offer_hard_bargain"
  | "tick_clock"
  | "separate_party"
  | "put_someone_in_spot"
  | "use_their_flaw"
  | "drain_resources"
  | "turn_move_against_them"
  | "inflict_harm";

/**
 * GM Move configuration with descriptions and icons
 */
interface GMMoveConfig {
  label: string;
  description: string;
  icon: string;
  severity: "mild" | "moderate" | "severe";
}

const GM_MOVE_CONFIG: Record<GMMove, GMMoveConfig> = {
  reveal_unwelcome_truth: {
    label: "Reveal Unwelcome Truth",
    description: "Show them something they didn't want to know.",
    icon: "eye",
    severity: "mild",
  },
  show_signs_of_doom: {
    label: "Show Signs of Doom",
    description: "Foreshadow upcoming danger or threat escalation.",
    icon: "warning",
    severity: "mild",
  },
  offer_hard_bargain: {
    label: "Offer Hard Bargain",
    description: "Give them a choice with real costs on both sides.",
    icon: "scale",
    severity: "moderate",
  },
  tick_clock: {
    label: "Tick a Clock",
    description: "Advance a threat or countdown clock.",
    icon: "clock",
    severity: "moderate",
  },
  separate_party: {
    label: "Separate the Party",
    description: "Split them up physically or through circumstances.",
    icon: "arrows-split",
    severity: "moderate",
  },
  put_someone_in_spot: {
    label: "Put Someone in a Spot",
    description: "Create an immediate problem requiring action.",
    icon: "target",
    severity: "moderate",
  },
  use_their_flaw: {
    label: "Use Their Flaw",
    description: "Bring a character's weakness into play.",
    icon: "crack",
    severity: "moderate",
  },
  drain_resources: {
    label: "Drain Resources",
    description: "Deplete supplies, gear, or other assets.",
    icon: "droplet",
    severity: "moderate",
  },
  turn_move_against_them: {
    label: "Turn Move Against Them",
    description: "Their action backfires or creates new problems.",
    icon: "rotate",
    severity: "severe",
  },
  inflict_harm: {
    label: "Inflict Harm",
    description: "Deal damage or apply a negative condition.",
    icon: "heart-crack",
    severity: "severe",
  },
};

/**
 * GM Move matrix by outcome and position
 */
const GM_MOVE_MATRIX: Record<Position, Record<OutcomeType, GMMove[]>> = {
  controlled: {
    critical_success: [],
    success: [],
    partial: ["drain_resources", "reveal_unwelcome_truth"],
    failure: ["show_signs_of_doom", "offer_hard_bargain"],
    critical_failure: ["tick_clock", "separate_party"],
  },
  risky: {
    critical_success: [],
    success: [],
    partial: ["inflict_harm", "drain_resources", "offer_hard_bargain"],
    failure: ["inflict_harm", "put_someone_in_spot", "tick_clock"],
    critical_failure: ["inflict_harm", "use_their_flaw", "separate_party"],
  },
  desperate: {
    critical_success: [],
    success: [],
    partial: ["inflict_harm", "tick_clock"],
    failure: ["inflict_harm", "use_their_flaw", "show_signs_of_doom"],
    critical_failure: ["inflict_harm", "turn_move_against_them", "tick_clock"],
  },
};

/**
 * Get suggested GM moves for an outcome and position
 */
export function getSuggestedMoves(outcome: OutcomeType, position: Position): GMMove[] {
  return GM_MOVE_MATRIX[position]?.[outcome] ?? [];
}

/**
 * Props for GMMoveBadge component
 */
export interface GMMoveBadgeProps {
  /** The GM move to display */
  move: GMMove;
  /** Visual variant */
  variant?: "default" | "compact";
  /** Whether to show description on hover */
  showTooltip?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GMMoveBadge - Single GM move display
 * Severity colors are semantic - indicate consequence level
 */
export function GMMoveBadge({
  move,
  variant = "default",
  className,
}: GMMoveBadgeProps) {
  const config = GM_MOVE_CONFIG[move];

  // Semantic colors for severity levels
  const severityColors = {
    mild: "text-blue-400 bg-blue-500/10 border-blue-500/30",
    moderate: "text-amber-400 bg-amber-500/10 border-amber-500/30",
    severe: "text-red-400 bg-red-500/10 border-red-500/30",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-none border-2 font-pixel",
        variant === "default" ? "px-2 py-1 text-xs" : "px-1.5 py-0.5 text-[10px]",
        severityColors[config.severity],
        className
      )}
      title={config.description}
    >
      <span>{config.label}</span>
    </span>
  );
}

/**
 * Props for GMMovesSuggestion component
 */
export interface GMMovesSuggestionProps {
  /** The outcome that triggered suggestions */
  outcome: OutcomeType;
  /** The position/risk level */
  position: Position;
  /** Visual variant */
  variant?: "default" | "compact" | "expanded";
  /** Custom move list (overrides matrix lookup) */
  moves?: GMMove[];
  /** Show header */
  showHeader?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GMMovesSuggestion - Displays suggested GM moves based on outcome
 *
 * Shows relevant GM moves for failure/partial outcomes based on position.
 * Uses the FitD-inspired move matrix from the engine overhaul.
 *
 * @example
 * ```tsx
 * <GMMovesSuggestion outcome="partial" position="risky" />
 * ```
 */
export function GMMovesSuggestion({
  outcome,
  position,
  variant = "default",
  moves: customMoves,
  showHeader = true,
  className,
}: GMMovesSuggestionProps) {
  const moves = customMoves ?? getSuggestedMoves(outcome, position);

  // Don't show for successful outcomes
  if (moves.length === 0) {
    return null;
  }

  if (variant === "compact") {
    return (
      <div className={cn("flex flex-wrap gap-1", className)}>
        {moves.map((move) => (
          <GMMoveBadge key={move} move={move} variant="compact" />
        ))}
      </div>
    );
  }

  if (variant === "expanded") {
    return (
      <div className={cn("space-y-2", className)}>
        {showHeader && (
          <h4 className="text-xs font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
            Suggested GM Moves
          </h4>
        )}
        <div className="space-y-2">
          {moves.map((move) => {
            const config = GM_MOVE_CONFIG[move];
            // Semantic colors for severity
            const severityColors = {
              mild: "border-blue-500/30",
              moderate: "border-amber-500/30",
              severe: "border-red-500/30",
            };

            return (
              <PixelMotion
                key={move}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={cn(
                  "p-3 rounded-none bg-[var(--surface)] border-2",
                  severityColors[config.severity]
                )}
              >
                <div className="font-medium font-pixel text-sm text-[var(--foreground)]">{config.label}</div>
                <div className="text-xs text-[var(--foreground-secondary)] mt-1">
                  {config.description}
                </div>
              </PixelMotion>
            );
          })}
        </div>
      </div>
    );
  }

  // Default: badge list with header
  return (
    <div className={cn("space-y-2", className)}>
      {showHeader && (
        <h4 className="text-xs font-pixel text-[var(--foreground-muted)] uppercase tracking-wider">
          GM Moves
        </h4>
      )}
      <div className="flex flex-wrap gap-1.5">
        {moves.map((move) => (
          <GMMoveBadge key={move} move={move} variant="default" />
        ))}
      </div>
    </div>
  );
}

/**
 * GMGuidancePanel - Full GM guidance for an outcome
 */
export interface GMGuidancePanelProps {
  outcome: OutcomeType;
  position: Position;
  /** Custom narrative guidance text */
  guidance?: string;
  className?: string;
}

export function GMGuidancePanel({
  outcome,
  position,
  guidance,
  className,
}: GMGuidancePanelProps) {
  const moves = getSuggestedMoves(outcome, position);

  // Generate default guidance based on outcome
  const defaultGuidance = {
    critical_success: "Exceptional success! The player achieves their goal with style and may gain an additional benefit.",
    success: "The action succeeds as intended.",
    partial: "Mixed result. The player gets what they want, but there's a complication, cost, or reduced effect.",
    failure: "The action fails. Apply consequences appropriate to the position.",
    critical_failure: "Catastrophic failure. Apply severe consequences and complications.",
  };

  return (
    <div className={cn("p-4 rounded-none bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30", className)}>
      <div className="text-sm text-[var(--foreground)] mb-3">
        {guidance ?? defaultGuidance[outcome]}
      </div>
      {moves.length > 0 && (
        <GMMovesSuggestion
          outcome={outcome}
          position={position}
          moves={moves}
          variant="expanded"
        />
      )}
    </div>
  );
}
