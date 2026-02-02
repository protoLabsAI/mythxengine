"use client";

import { PixelMotion, PixelCard } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import {
  OutcomeBadge,
  PositionBadge,
  EffectBadge,
  type OutcomeType,
  type Position,
  type EffectLevel,
  isSuccessful,
} from "./OutcomeBadge";
import { GMMovesSuggestion, type GMMove } from "./GMMovesSuggestion";
import { DiceRollInline } from "./DiceDisplay";

/**
 * Roll result data for display
 */
export interface RollResult {
  /** The dice expression rolled */
  expression: string;
  /** Individual dice results */
  rolls: number[];
  /** Total roll value */
  total: number;
  /** Modifier applied */
  modifier?: number;
  /** Natural roll (for critical detection) */
  natural?: number;
}

/**
 * Full test result for outcome display
 */
export interface TestOutcome {
  /** The outcome type */
  outcome: OutcomeType;
  /** The roll result */
  roll: RollResult;
  /** Target difficulty */
  difficulty: number;
  /** Margin (total - difficulty) */
  margin: number;
  /** Position used */
  position?: Position;
  /** Effect level */
  effectLevel?: EffectLevel;
  /** Skill/ability tested */
  skill?: string;
  /** Character who made the test */
  characterName?: string;
  /** Suggested GM moves */
  suggestedMoves?: GMMove[];
  /** Additional context */
  context?: string;
}

/**
 * Props for OutcomeDisplay component
 */
export interface OutcomeDisplayProps {
  /** The test outcome to display */
  outcome: TestOutcome;
  /** Visual variant */
  variant?: "default" | "compact" | "expanded";
  /** Show GM moves (GM only) */
  showGMMoves?: boolean;
  /** Show position/effect */
  showPositionEffect?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * OutcomeDisplay - Full outcome card showing test results
 *
 * Displays the complete result of a test including:
 * - Outcome badge (critical_success, success, partial, failure, critical_failure)
 * - Dice roll result
 * - Margin against difficulty
 * - Position and effect (if set)
 * - GM move suggestions (for failures/partials)
 *
 * @example
 * ```tsx
 * <OutcomeDisplay
 *   outcome={{
 *     outcome: "partial",
 *     roll: { expression: "d20", rolls: [12], total: 15, modifier: 3 },
 *     difficulty: 15,
 *     margin: 0,
 *     position: "risky",
 *     effectLevel: "standard",
 *     skill: "Stealth",
 *   }}
 *   showGMMoves
 * />
 * ```
 */
export function OutcomeDisplay({
  outcome,
  variant = "default",
  showGMMoves = false,
  showPositionEffect = true,
  className,
}: OutcomeDisplayProps) {
  const isSuccess = isSuccessful(outcome.outcome);

  if (variant === "compact") {
    return (
      <div
        className={cn(
          "flex items-center gap-2 p-2 rounded bg-gray-800/50",
          className
        )}
      >
        <OutcomeBadge outcome={outcome.outcome} variant="compact" />
        <DiceRollInline
          expression={outcome.roll.expression}
          total={outcome.roll.total}
        />
        <span className="text-xs text-gray-500">
          vs {outcome.difficulty} ({outcome.margin >= 0 ? "+" : ""}{outcome.margin})
        </span>
      </div>
    );
  }

  const cardContent = (
    <>
      {/* Header with outcome and character */}
      <div className="flex items-center justify-between mb-3">
        <div>
          {outcome.characterName && (
            <div className="text-xs text-gray-500 mb-1">
              {outcome.characterName}
              {outcome.skill && ` - ${outcome.skill}`}
            </div>
          )}
          <OutcomeBadge outcome={outcome.outcome} variant="default" />
        </div>
        {showPositionEffect && outcome.position && outcome.effectLevel && (
          <div className="flex items-center gap-1">
            <PositionBadge position={outcome.position} variant="compact" />
            <span className="text-gray-600">/</span>
            <EffectBadge effect={outcome.effectLevel} variant="compact" />
          </div>
        )}
      </div>

      {/* Roll details */}
      <div className="flex items-center gap-4 p-3 bg-gray-900/50 rounded mb-3">
        <div className="flex-1">
          <div className="text-xs text-gray-500 mb-1">Roll</div>
          <DiceRollInline
            expression={outcome.roll.expression}
            total={outcome.roll.total}
            className="text-lg"
          />
        </div>
        <div className="text-center">
          <div className="text-xs text-gray-500 mb-1">vs</div>
          <div className="text-lg font-bold text-gray-400">
            {outcome.difficulty}
          </div>
        </div>
        <div className="text-center">
          <div className="text-xs text-gray-500 mb-1">Margin</div>
          <div
            className={cn(
              "text-lg font-bold",
              outcome.margin >= 10
                ? "text-yellow-400"
                : outcome.margin >= 0
                  ? "text-green-400"
                  : outcome.margin >= -4
                    ? "text-amber-400"
                    : "text-red-400"
            )}
          >
            {outcome.margin >= 0 ? "+" : ""}{outcome.margin}
          </div>
        </div>
      </div>

      {/* Context if provided */}
      {outcome.context && (
        <div className="text-sm text-gray-400 mb-3 italic">
          {outcome.context}
        </div>
      )}

      {/* GM Moves for non-successes */}
      {showGMMoves && !isSuccess && outcome.position && (
        <GMMovesSuggestion
          outcome={outcome.outcome}
          position={outcome.position}
          moves={outcome.suggestedMoves}
          variant={variant === "expanded" ? "expanded" : "default"}
        />
      )}
    </>
  );

  if (variant === "expanded") {
    return (
      <PixelCard className={cn("p-4", className)}>
        {cardContent}
      </PixelCard>
    );
  }

  // Default variant
  return (
    <PixelMotion
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "p-4 rounded-lg border bg-gray-800/50",
        isSuccess ? "border-green-500/30" : "border-red-500/30",
        className
      )}
    >
      {cardContent}
    </PixelMotion>
  );
}

/**
 * OutcomeDisplayInline - Minimal inline outcome display
 */
export interface OutcomeDisplayInlineProps {
  outcome: OutcomeType;
  roll: number;
  difficulty: number;
  skill?: string;
  className?: string;
}

export function OutcomeDisplayInline({
  outcome,
  roll,
  difficulty,
  skill,
  className,
}: OutcomeDisplayInlineProps) {
  const margin = roll - difficulty;

  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {skill && <span className="text-gray-500">{skill}:</span>}
      <span className="font-mono">{roll}</span>
      <span className="text-gray-500">vs {difficulty}</span>
      <OutcomeBadge outcome={outcome} variant="mini" animate={false} />
      <span
        className={cn(
          "text-xs",
          margin >= 0 ? "text-green-400" : "text-red-400"
        )}
      >
        ({margin >= 0 ? "+" : ""}{margin})
      </span>
    </span>
  );
}
