"use client";

import { Card, CardContent } from "@mythxengine/glyphkit";
import { PixelMotion } from "@mythxengine/glyphkit/motion";
import { cn } from "@/lib/utils";
import { OutcomeBadge, isSuccessful } from "@mythxengine/glyphkit";
import { PositionBadge, EffectBadge } from "./OutcomeBadge";
import { GMMovesSuggestion } from "./GMMovesSuggestion";
import { DiceRollInline } from "./DiceDisplay";
import type { OutcomeType, Position, EffectLevel, GMMove } from "@mythxengine/types";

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
  roll?: RollResult;
  /** Target difficulty */
  difficulty?: number;
  /** Margin (total - difficulty) */
  margin?: number;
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
          "flex items-center gap-2 p-2 rounded-none bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30",
          className
        )}
      >
        <OutcomeBadge outcome={outcome.outcome} variant="compact" />
        {outcome.roll && (
          <DiceRollInline expression={outcome.roll.expression} total={outcome.roll.total} />
        )}
        {outcome.difficulty !== undefined && outcome.margin !== undefined && (
          <span className="text-[length:var(--typo-label)] font-mono text-[var(--foreground-muted)]">
            vs {outcome.difficulty} ({outcome.margin >= 0 ? "+" : ""}
            {outcome.margin})
          </span>
        )}
      </div>
    );
  }

  const cardContent = (
    <>
      {/* Header with outcome and character */}
      <div className="flex items-center justify-between mb-3">
        <div>
          {outcome.characterName && (
            <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
              {outcome.characterName}
              {outcome.skill && ` - ${outcome.skill}`}
            </div>
          )}
          <OutcomeBadge outcome={outcome.outcome} variant="default" />
        </div>
        {showPositionEffect && outcome.position && outcome.effectLevel && (
          <div className="flex items-center gap-1">
            <PositionBadge position={outcome.position} variant="compact" />
            <span className="text-[var(--foreground-muted)]">/</span>
            <EffectBadge effect={outcome.effectLevel} variant="compact" />
          </div>
        )}
      </div>

      {/* Roll details */}
      {outcome.roll && outcome.difficulty !== undefined && outcome.margin !== undefined && (
        <div className="flex items-center gap-4 p-3 bg-[var(--background)]/50 rounded-none border-2 border-[var(--foreground-muted)]/20 mb-3">
          <div className="flex-1">
            <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
              Roll
            </div>
            <DiceRollInline
              expression={outcome.roll.expression}
              total={outcome.roll.total}
              className="text-[length:var(--typo-title)]"
            />
          </div>
          <div className="text-center">
            <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
              vs
            </div>
            <div className="text-[length:var(--typo-title)] font-bold font-mono text-[var(--foreground-secondary)]">
              {outcome.difficulty}
            </div>
          </div>
          <div className="text-center">
            <div className="text-[length:var(--typo-body)] font-pixel text-[var(--foreground-muted)] mb-1">
              Margin
            </div>
            {/* Margin colors are semantic - indicate outcome tier */}
            <div
              className={cn(
                "text-[length:var(--typo-title)] font-bold font-mono",
                outcome.margin >= 10
                  ? "text-[var(--warning)]"
                  : outcome.margin >= 0
                    ? "text-[var(--success)]"
                    : outcome.margin >= -4
                      ? "text-[var(--warning)]"
                      : "text-[var(--error)]"
              )}
            >
              {outcome.margin >= 0 ? "+" : ""}
              {outcome.margin}
            </div>
          </div>
        </div>
      )}

      {/* Context if provided */}
      {outcome.context && (
        <div className="text-[length:var(--typo-body)] text-[var(--foreground-secondary)] mb-3 italic">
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
      <Card variant="default" className={className}>
        <CardContent>{cardContent}</CardContent>
      </Card>
    );
  }

  // Default variant - border colors are semantic (success/failure indication)
  return (
    <PixelMotion
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "p-4 rounded-none border-2 bg-[var(--surface)]",
        isSuccess ? "border-[var(--success)]/30" : "border-[var(--error)]/30",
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
      {skill && <span className="text-[var(--foreground-muted)] font-pixel">{skill}:</span>}
      <span className="font-mono">{roll}</span>
      <span className="text-[var(--foreground-muted)]">vs {difficulty}</span>
      <OutcomeBadge outcome={outcome} variant="mini" animate={false} />
      {/* Margin colors are semantic */}
      <span
        className={cn(
          "text-[length:var(--typo-label)] font-mono",
          margin >= 0 ? "text-[var(--success)]" : "text-[var(--error)]"
        )}
      >
        ({margin >= 0 ? "+" : ""}
        {margin})
      </span>
    </span>
  );
}
