"use client";

import React from "react";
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

// ============================================================================
// Types
// ============================================================================

/**
 * Render status from CopilotKit
 */
type RenderStatus = "complete" | "executing" | "inProgress";

// ============================================================================
// Validated Array Parser
// ============================================================================

/**
 * Parse an array parameter with Zod validation
 * Handles both JSON strings and actual arrays
 */
function parseValidatedArray<T>(
  value: unknown,
  itemSchema: z.ZodType<T>
): T[] {
  if (Array.isArray(value)) {
    const arraySchema = z.array(itemSchema);
    const result = arraySchema.safeParse(value);
    if (result.success) {
      return result.data;
    }
    console.warn("[parseValidatedArray] Array validation failed:", result.error);
    return [];
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (!Array.isArray(parsed)) {
        return [];
      }
      const arraySchema = z.array(itemSchema);
      const result = arraySchema.safeParse(parsed);
      if (result.success) {
        return result.data;
      }
      console.warn("[parseValidatedArray] Parsed array validation failed:", result.error);
      return [];
    } catch {
      return [];
    }
  }

  return [];
}

// ============================================================================
// Zod Schemas for Validation
// ============================================================================

const jsonArrayString = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z.preprocess(
    (val) => {
      if (Array.isArray(val)) return val;
      if (typeof val === "string") {
        try {
          const parsed = JSON.parse(val);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    },
    z.array(itemSchema)
  );

const DiceRollSchema = z.object({
  expression: z.string(),
  rolls: jsonArrayString(z.number()),
  total: z.number(),
  critical: z.enum(["success", "failure"]).nullable().optional(),
});

const TestOutcomeSchema = z.object({
  characterName: z.string(),
  skill: z.string(),
  outcome: z.enum(["critical_success", "success", "partial", "failure", "critical_failure"]),
  margin: z.number(),
  roll: z.number().optional(),
  difficulty: z.number().optional(),
  position: z.enum(["controlled", "risky", "desperate"]).optional(),
  effect: z.enum(["limited", "standard", "great"]).optional(),
  suggestedMoves: jsonArrayString(z.string()).optional(),
});

const AttackResultSchema = z.object({
  attackerName: z.string(),
  defenderName: z.string(),
  hit: z.boolean(),
  damage: z.number(),
  outcome: z.enum(["critical_success", "success", "partial", "failure", "critical_failure"]),
  defenderHp: z.number(),
  defenderMaxHp: z.number(),
  conditionsApplied: jsonArrayString(z.string()).optional(),
  defeated: z.boolean().optional(),
});

const CharacterUpdateSchema = z.object({
  characterName: z.string(),
  changes: jsonArrayString(z.string()),
  hpChange: z.number().optional(),
  currentHp: z.number().optional(),
  maxHp: z.number().optional(),
  conditionsAdded: jsonArrayString(z.string()).optional(),
  conditionsRemoved: jsonArrayString(z.string()).optional(),
  itemsAdded: jsonArrayString(z.string()).optional(),
  itemsRemoved: jsonArrayString(z.string()).optional(),
});

const StressChangeSchema = z.object({
  characterName: z.string(),
  previousStress: z.number(),
  newStress: z.number(),
  maxStress: z.number(),
  reason: z.string(),
  traumaTriggered: z.boolean().optional(),
  traumaType: z.string().optional(),
});

const ClockTickSchema = z.object({
  clockName: z.string(),
  previousFilled: z.number(),
  newFilled: z.number(),
  totalSegments: z.number(),
  type: z.enum(["countdown", "progress"]),
  reason: z.string().optional(),
  completed: z.boolean().optional(),
  triggerEffect: z.string().optional(),
});

// ============================================================================
// Configuration
// ============================================================================

/**
 * Toggle to disable all game event actions for debugging.
 * When false, actions are still registered (satisfying Rules of Hooks)
 * but render nothing and don't process.
 */
const GAME_EVENT_ACTIONS_ENABLED = false;

// ============================================================================
// Hook Implementation
// ============================================================================

/**
 * useGameEventActions - Registers CopilotKit frontend actions for game events
 *
 * These actions allow the LangGraph agent to push structured game event
 * data to the UI for rich rendering.
 */
export function useGameEventActions() {
  // Dice Roll Action
  useCopilotAction(
    {
      name: "showDiceRoll",
      description: "Display a dice roll result with animation in the chat",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "expression", type: "string", description: "The dice expression (e.g., '2d6+3')", required: true },
        { name: "rolls", type: "string", description: "Individual dice results as JSON array (e.g., '[3, 5]')", required: true },
        { name: "total", type: "number", description: "Final total after modifiers", required: true },
        { name: "critical", type: "string", description: "Critical result type: 'success', 'failure', or null", required: false },
      ],
      render: ({ args, status }) => {
        const result = DiceRollSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showDiceRoll] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <DiceRollCard
            expression={result.data.expression}
            rolls={result.data.rolls}
            total={result.data.total}
            critical={result.data.critical ?? null}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );

  // Test Outcome Action
  useCopilotAction(
    {
      name: "showTestOutcome",
      description: "Display a skill/ability test outcome with position/effect and GM moves",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "characterName", type: "string", description: "Name of the character making the test", required: true },
        { name: "skill", type: "string", description: "Skill or ability being tested", required: true },
        { name: "outcome", type: "string", description: "Outcome tier: critical_success, success, partial, failure, critical_failure", required: true },
        { name: "margin", type: "number", description: "Margin (roll - difficulty)", required: true },
        { name: "roll", type: "number", description: "The actual roll total", required: false },
        { name: "difficulty", type: "number", description: "The target difficulty", required: false },
        { name: "position", type: "string", description: "Position: controlled, risky, desperate", required: false },
        { name: "effect", type: "string", description: "Effect level: limited, standard, great", required: false },
        { name: "suggestedMoves", type: "string", description: "JSON array of suggested GM moves", required: false },
      ],
      render: ({ args, status }) => {
        const result = TestOutcomeSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showTestOutcome] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <TestOutcomeCard
            characterName={result.data.characterName}
            skill={result.data.skill}
            outcome={result.data.outcome}
            margin={result.data.margin}
            roll={result.data.roll}
            difficulty={result.data.difficulty}
            position={result.data.position}
            effect={result.data.effect}
            suggestedMoves={result.data.suggestedMoves}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );

  // Attack Result Action
  useCopilotAction(
    {
      name: "showAttackResult",
      description: "Display an attack result with damage and HP bar",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "attackerName", type: "string", description: "Name of the attacker", required: true },
        { name: "defenderName", type: "string", description: "Name of the defender", required: true },
        { name: "hit", type: "boolean", description: "Whether the attack hit", required: true },
        { name: "damage", type: "number", description: "Damage dealt (0 if miss)", required: true },
        { name: "outcome", type: "string", description: "Outcome tier of the attack roll", required: true },
        { name: "defenderHp", type: "number", description: "Defender's current HP after damage", required: true },
        { name: "defenderMaxHp", type: "number", description: "Defender's maximum HP", required: true },
        { name: "conditionsApplied", type: "string", description: "JSON array of conditions applied", required: false },
        { name: "defeated", type: "boolean", description: "Whether the defender was defeated", required: false },
      ],
      render: ({ args, status }) => {
        const result = AttackResultSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showAttackResult] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <AttackResultCard
            attackerName={result.data.attackerName}
            defenderName={result.data.defenderName}
            hit={result.data.hit}
            damage={result.data.damage}
            outcome={result.data.outcome}
            defenderHp={result.data.defenderHp}
            defenderMaxHp={result.data.defenderMaxHp}
            conditionsApplied={result.data.conditionsApplied}
            defeated={result.data.defeated}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );

  // Character Update Action
  useCopilotAction(
    {
      name: "showCharacterUpdate",
      description: "Display a character state change (HP, conditions, items)",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "characterName", type: "string", description: "Name of the character", required: true },
        { name: "changes", type: "string", description: "JSON array of changes that occurred", required: true },
        { name: "hpChange", type: "number", description: "HP change amount (negative for damage)", required: false },
        { name: "currentHp", type: "number", description: "Current HP after change", required: false },
        { name: "maxHp", type: "number", description: "Maximum HP", required: false },
        { name: "conditionsAdded", type: "string", description: "JSON array of conditions added", required: false },
        { name: "conditionsRemoved", type: "string", description: "JSON array of conditions removed", required: false },
        { name: "itemsAdded", type: "string", description: "JSON array of items added", required: false },
        { name: "itemsRemoved", type: "string", description: "JSON array of items removed", required: false },
      ],
      render: ({ args, status }) => {
        const result = CharacterUpdateSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showCharacterUpdate] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <CharacterUpdateCard
            characterName={result.data.characterName}
            changes={result.data.changes}
            hpChange={result.data.hpChange}
            currentHp={result.data.currentHp}
            maxHp={result.data.maxHp}
            conditionsAdded={result.data.conditionsAdded}
            conditionsRemoved={result.data.conditionsRemoved}
            itemsAdded={result.data.itemsAdded}
            itemsRemoved={result.data.itemsRemoved}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );

  // Stress Change Action
  useCopilotAction(
    {
      name: "showStressChange",
      description: "Display a stress change with bar animation and trauma warning",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "characterName", type: "string", description: "Name of the character", required: true },
        { name: "previousStress", type: "number", description: "Previous stress level", required: true },
        { name: "newStress", type: "number", description: "New stress level", required: true },
        { name: "maxStress", type: "number", description: "Maximum stress", required: true },
        { name: "reason", type: "string", description: "Reason for stress change", required: true },
        { name: "traumaTriggered", type: "boolean", description: "Whether trauma was triggered", required: false },
        { name: "traumaType", type: "string", description: "Type of trauma if triggered", required: false },
      ],
      render: ({ args, status }) => {
        const result = StressChangeSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showStressChange] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <StressChangeCard
            characterName={result.data.characterName}
            previousStress={result.data.previousStress}
            newStress={result.data.newStress}
            maxStress={result.data.maxStress}
            reason={result.data.reason}
            traumaTriggered={result.data.traumaTriggered}
            traumaType={result.data.traumaType}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );

  // Clock Tick Action
  useCopilotAction(
    {
      name: "showClockTick",
      description: "Display a clock advancement with before/after visualization",
      disabled: !GAME_EVENT_ACTIONS_ENABLED,
      parameters: [
        { name: "clockName", type: "string", description: "Name of the clock", required: true },
        { name: "previousFilled", type: "number", description: "Previous segment count", required: true },
        { name: "newFilled", type: "number", description: "New segment count", required: true },
        { name: "totalSegments", type: "number", description: "Total segments in the clock", required: true },
        { name: "type", type: "string", description: "Clock type: 'countdown' or 'progress'", required: true },
        { name: "reason", type: "string", description: "Reason for the tick", required: false },
        { name: "completed", type: "boolean", description: "Whether the clock completed", required: false },
        { name: "triggerEffect", type: "string", description: "Effect triggered on completion", required: false },
      ],
      render: ({ args, status }) => {
        const result = ClockTickSchema.safeParse(args);
        if (!result.success) {
          console.warn("[showClockTick] Invalid args:", result.error.issues);
          return <></>;
        }
        return (
          <ClockTickCard
            clockName={result.data.clockName}
            previousFilled={result.data.previousFilled}
            newFilled={result.data.newFilled}
            totalSegments={result.data.totalSegments}
            type={result.data.type}
            reason={result.data.reason}
            completed={result.data.completed}
            triggerEffect={result.data.triggerEffect}
            status={status as RenderStatus}
          />
        );
      },
    },
    []
  );
}

// ============================================================================
// Exports for testing
// ============================================================================

export {
  parseValidatedArray,
  DiceRollSchema,
  TestOutcomeSchema,
  AttackResultSchema,
  CharacterUpdateSchema,
  StressChangeSchema,
  ClockTickSchema,
};
