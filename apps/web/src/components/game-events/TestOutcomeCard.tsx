"use client";

import { PixelMotion } from "@rpg-mcp/mythx-theme/motion";
import { OutcomeDisplay, type TestOutcome } from "@/components/game/OutcomeDisplay";
import type { OutcomeType, Position, EffectLevel } from "@/components/game/OutcomeBadge";
import type { GMMove } from "@/components/game/GMMovesSuggestion";
import { cn } from "@/lib/utils";

/**
 * Valid GM move values for type guard
 */
const VALID_GM_MOVES: Set<string> = new Set([
  "reveal_unwelcome_truth",
  "show_signs_of_doom",
  "offer_hard_bargain",
  "tick_clock",
  "separate_party",
  "put_someone_in_spot",
  "use_their_flaw",
  "drain_resources",
  "turn_move_against_them",
  "inflict_harm",
]);

/**
 * Type guard for GMMove
 */
function isGMMove(value: string): value is GMMove {
  return VALID_GM_MOVES.has(value);
}

/**
 * Props for TestOutcomeCard component
 */
export interface TestOutcomeCardProps {
  /** Character who made the test */
  characterName: string;
  /** Skill/ability tested */
  skill: string;
  /** The outcome type (5-tier) */
  outcome: OutcomeType;
  /** Margin (roll - difficulty) */
  margin: number;
  /** Position used */
  position?: Position;
  /** Effect level */
  effect?: EffectLevel;
  /** Suggested GM moves for failures/partials */
  suggestedMoves?: string[];
  /** The actual roll total */
  roll?: number;
  /** The dice expression used */
  expression?: string;
  /** The target difficulty */
  difficulty?: number;
  /** Whether to show GM-only information */
  isGM?: boolean;
  /** Render status from CopilotKit */
  status?: "complete" | "executing" | "inProgress";
  /** Additional CSS classes */
  className?: string;
}

/**
 * TestOutcomeCard - Rendered by showTestOutcome CopilotKit action
 *
 * Displays a complete test result with position/effect and GM moves.
 */
export function TestOutcomeCard({
  characterName,
  skill,
  outcome,
  margin,
  position,
  effect,
  suggestedMoves,
  roll,
  expression = "d20",
  difficulty,
  isGM = true,
  status = "complete",
  className,
}: TestOutcomeCardProps) {
  const isLoading = status === "executing" || status === "inProgress";

  if (isLoading) {
    return (
      <PixelMotion
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={cn(
          "my-2 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none",
          className
        )}
      >
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-[var(--accent)] border-t-transparent rounded-none animate-pixel-spin" />
          <span className="text-sm font-pixel text-[var(--foreground-muted)]">
            {characterName} tests {skill}...
          </span>
        </div>
      </PixelMotion>
    );
  }

  // Filter and validate suggested moves using type guard
  const gmMoves: GMMove[] | undefined = suggestedMoves
    ?.filter(isGMMove);

  // Build the TestOutcome object for OutcomeDisplay
  // Only include roll object if we have actual roll data
  const testOutcome: TestOutcome = {
    outcome,
    roll: roll !== undefined
      ? {
          expression,
          rolls: [roll],
          total: roll,
        }
      : undefined,
    difficulty,
    margin,
    position,
    effectLevel: effect,
    skill,
    characterName,
    suggestedMoves: gmMoves && gmMoves.length > 0 ? gmMoves : undefined,
  };

  return (
    <PixelMotion
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("my-2", className)}
    >
      <OutcomeDisplay
        outcome={testOutcome}
        variant="default"
        showGMMoves={isGM && !!(suggestedMoves && suggestedMoves.length > 0)}
        showPositionEffect={!!(position && effect)}
      />
    </PixelMotion>
  );
}
