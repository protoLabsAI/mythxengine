"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { z } from "zod";
import {
  DiceRollCard,
  TestOutcomeCard,
  AttackResultCard,
  CharacterUpdateCard,
  StressChangeCard,
  ClockTickCard,
} from "@/components/game-events";
import type { OutcomeType, Position, EffectLevel } from "@/components/game/OutcomeBadge";

/**
 * Zod schema for DiceRollCard validation
 */
const DiceRollArgsSchema = z.object({
  expression: z.string(),
  rolls: z.union([z.array(z.number()), z.string()]),
  total: z.number(),
  critical: z.enum(["success", "failure"]).nullable().optional(),
});

/**
 * Parse an array parameter that may come as JSON string or actual array
 */
function parseArrayParam<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * useGameEventActions - Registers CopilotKit frontend actions for game events
 *
 * These actions allow the LangGraph agent to push structured game event
 * data to the UI for rich rendering. Instead of showing raw JSON tool
 * results, the agent can call these actions to display animated cards.
 *
 * Usage:
 * Call this hook in your session layout to register all game event actions.
 * The agent can then call actions like "showDiceRoll" or "showTestOutcome"
 * which will render the appropriate component in the chat.
 */
export function useGameEventActions() {
  // ============================================================================
  // Dice Roll Action
  // ============================================================================

  useCopilotAction({
    name: "showDiceRoll",
    description: "Display a dice roll result with animation in the chat",
    parameters: [
      {
        name: "expression",
        type: "string",
        description: "The dice expression (e.g., '2d6+3')",
        required: true,
      },
      {
        name: "rolls",
        type: "string",
        description: "Individual dice results as JSON array (e.g., '[3, 5]')",
        required: true,
      },
      {
        name: "total",
        type: "number",
        description: "Final total after modifiers",
        required: true,
      },
      {
        name: "critical",
        type: "string",
        description: "Critical result type: 'success', 'failure', or null",
        required: false,
      },
    ],
    render: ({ args, status }) => {
      // Validate args with Zod for runtime safety
      const parsed = DiceRollArgsSchema.safeParse(args);
      if (!parsed.success) {
        console.warn("[showDiceRoll] Invalid args:", parsed.error);
        return null;
      }
      const { expression, rolls, total, critical } = parsed.data;
      return (
        <DiceRollCard
          expression={expression}
          rolls={parseArrayParam<number>(rolls)}
          total={total}
          critical={critical ?? null}
          status={status as "complete" | "executing" | "inProgress"}
        />
      );
    },
  });

  // ============================================================================
  // Test Outcome Action
  // ============================================================================

  useCopilotAction({
    name: "showTestOutcome",
    description: "Display a skill/ability test outcome with position/effect and GM moves",
    parameters: [
      {
        name: "characterName",
        type: "string",
        description: "Name of the character making the test",
        required: true,
      },
      {
        name: "skill",
        type: "string",
        description: "Skill or ability being tested",
        required: true,
      },
      {
        name: "outcome",
        type: "string",
        description: "Outcome tier: critical_success, success, partial, failure, critical_failure",
        required: true,
      },
      {
        name: "margin",
        type: "number",
        description: "Margin (roll - difficulty)",
        required: true,
      },
      {
        name: "roll",
        type: "number",
        description: "The actual roll total",
        required: false,
      },
      {
        name: "difficulty",
        type: "number",
        description: "The target difficulty",
        required: false,
      },
      {
        name: "position",
        type: "string",
        description: "Position: controlled, risky, desperate",
        required: false,
      },
      {
        name: "effect",
        type: "string",
        description: "Effect level: limited, standard, great",
        required: false,
      },
      {
        name: "suggestedMoves",
        type: "string",
        description: "JSON array of suggested GM moves for failures/partials",
        required: false,
      },
    ],
    render: ({ args, status }) => (
      <TestOutcomeCard
        characterName={args.characterName as string}
        skill={args.skill as string}
        outcome={args.outcome as OutcomeType}
        margin={args.margin as number}
        roll={args.roll as number | undefined}
        difficulty={args.difficulty as number | undefined}
        position={args.position as Position | undefined}
        effect={args.effect as EffectLevel | undefined}
        suggestedMoves={args.suggestedMoves ? parseArrayParam<string>(args.suggestedMoves) : undefined}
        status={status as "complete" | "executing" | "inProgress"}
      />
    ),
  });

  // ============================================================================
  // Attack Result Action
  // ============================================================================

  useCopilotAction({
    name: "showAttackResult",
    description: "Display an attack result with damage and HP bar",
    parameters: [
      {
        name: "attackerName",
        type: "string",
        description: "Name of the attacker",
        required: true,
      },
      {
        name: "defenderName",
        type: "string",
        description: "Name of the defender",
        required: true,
      },
      {
        name: "hit",
        type: "boolean",
        description: "Whether the attack hit",
        required: true,
      },
      {
        name: "damage",
        type: "number",
        description: "Damage dealt (0 if miss)",
        required: true,
      },
      {
        name: "outcome",
        type: "string",
        description: "Outcome tier of the attack roll",
        required: true,
      },
      {
        name: "defenderHp",
        type: "number",
        description: "Defender's current HP after damage",
        required: true,
      },
      {
        name: "defenderMaxHp",
        type: "number",
        description: "Defender's maximum HP",
        required: true,
      },
      {
        name: "conditionsApplied",
        type: "string",
        description: "JSON array of conditions applied by the attack",
        required: false,
      },
      {
        name: "defeated",
        type: "boolean",
        description: "Whether the defender was defeated",
        required: false,
      },
    ],
    render: ({ args, status }) => (
      <AttackResultCard
        attackerName={args.attackerName as string}
        defenderName={args.defenderName as string}
        hit={args.hit as boolean}
        damage={args.damage as number}
        outcome={args.outcome as OutcomeType}
        defenderHp={args.defenderHp as number}
        defenderMaxHp={args.defenderMaxHp as number}
        conditionsApplied={args.conditionsApplied ? parseArrayParam<string>(args.conditionsApplied) : undefined}
        defeated={args.defeated as boolean | undefined}
        status={status as "complete" | "executing" | "inProgress"}
      />
    ),
  });

  // ============================================================================
  // Character Update Action
  // ============================================================================

  useCopilotAction({
    name: "showCharacterUpdate",
    description: "Display a character state change (HP, conditions, items)",
    parameters: [
      {
        name: "characterName",
        type: "string",
        description: "Name of the character",
        required: true,
      },
      {
        name: "changes",
        type: "string",
        description: "JSON array of changes that occurred",
        required: true,
      },
      {
        name: "hpChange",
        type: "number",
        description: "HP change amount (negative for damage, positive for healing)",
        required: false,
      },
      {
        name: "currentHp",
        type: "number",
        description: "Current HP after change",
        required: false,
      },
      {
        name: "maxHp",
        type: "number",
        description: "Maximum HP",
        required: false,
      },
      {
        name: "conditionsAdded",
        type: "string",
        description: "JSON array of conditions added",
        required: false,
      },
      {
        name: "conditionsRemoved",
        type: "string",
        description: "JSON array of conditions removed",
        required: false,
      },
      {
        name: "itemsAdded",
        type: "string",
        description: "JSON array of items added",
        required: false,
      },
      {
        name: "itemsRemoved",
        type: "string",
        description: "JSON array of items removed",
        required: false,
      },
    ],
    render: ({ args, status }) => (
      <CharacterUpdateCard
        characterName={args.characterName as string}
        changes={parseArrayParam<string>(args.changes)}
        hpChange={args.hpChange as number | undefined}
        currentHp={args.currentHp as number | undefined}
        maxHp={args.maxHp as number | undefined}
        conditionsAdded={args.conditionsAdded ? parseArrayParam<string>(args.conditionsAdded) : undefined}
        conditionsRemoved={args.conditionsRemoved ? parseArrayParam<string>(args.conditionsRemoved) : undefined}
        itemsAdded={args.itemsAdded ? parseArrayParam<string>(args.itemsAdded) : undefined}
        itemsRemoved={args.itemsRemoved ? parseArrayParam<string>(args.itemsRemoved) : undefined}
        status={status as "complete" | "executing" | "inProgress"}
      />
    ),
  });

  // ============================================================================
  // Stress Change Action
  // ============================================================================

  useCopilotAction({
    name: "showStressChange",
    description: "Display a stress change with bar animation and trauma warning",
    parameters: [
      {
        name: "characterName",
        type: "string",
        description: "Name of the character",
        required: true,
      },
      {
        name: "previousStress",
        type: "number",
        description: "Previous stress level",
        required: true,
      },
      {
        name: "newStress",
        type: "number",
        description: "New stress level",
        required: true,
      },
      {
        name: "maxStress",
        type: "number",
        description: "Maximum stress",
        required: true,
      },
      {
        name: "reason",
        type: "string",
        description: "Reason for stress change",
        required: true,
      },
      {
        name: "traumaTriggered",
        type: "boolean",
        description: "Whether trauma was triggered",
        required: false,
      },
      {
        name: "traumaType",
        type: "string",
        description: "Type of trauma if triggered",
        required: false,
      },
    ],
    render: ({ args, status }) => (
      <StressChangeCard
        characterName={args.characterName as string}
        previousStress={args.previousStress as number}
        newStress={args.newStress as number}
        maxStress={args.maxStress as number}
        reason={args.reason as string}
        traumaTriggered={args.traumaTriggered as boolean | undefined}
        traumaType={args.traumaType as string | undefined}
        status={status as "complete" | "executing" | "inProgress"}
      />
    ),
  });

  // ============================================================================
  // Clock Tick Action
  // ============================================================================

  useCopilotAction({
    name: "showClockTick",
    description: "Display a clock advancement with before/after visualization",
    parameters: [
      {
        name: "clockName",
        type: "string",
        description: "Name of the clock",
        required: true,
      },
      {
        name: "previousFilled",
        type: "number",
        description: "Previous segment count",
        required: true,
      },
      {
        name: "newFilled",
        type: "number",
        description: "New segment count",
        required: true,
      },
      {
        name: "totalSegments",
        type: "number",
        description: "Total segments in the clock",
        required: true,
      },
      {
        name: "type",
        type: "string",
        description: "Clock type: 'countdown' or 'progress'",
        required: true,
      },
      {
        name: "reason",
        type: "string",
        description: "Reason for the tick",
        required: false,
      },
      {
        name: "completed",
        type: "boolean",
        description: "Whether the clock completed",
        required: false,
      },
      {
        name: "triggerEffect",
        type: "string",
        description: "Effect triggered on completion",
        required: false,
      },
    ],
    render: ({ args, status }) => (
      <ClockTickCard
        clockName={args.clockName as string}
        previousFilled={args.previousFilled as number}
        newFilled={args.newFilled as number}
        totalSegments={args.totalSegments as number}
        type={args.type as "countdown" | "progress"}
        reason={args.reason as string | undefined}
        completed={args.completed as boolean | undefined}
        triggerEffect={args.triggerEffect as string | undefined}
        status={status as "complete" | "executing" | "inProgress"}
      />
    ),
  });
}
