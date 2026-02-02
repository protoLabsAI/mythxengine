"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { z } from "zod";
import type { ReactNode } from "react";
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

/**
 * CopilotKit parameter type mapping
 */
type CopilotParamType = "string" | "number" | "boolean" | "object";

/**
 * Infer CopilotKit parameter type from Zod schema
 */
function zodToCopilotType(schema: z.ZodTypeAny): CopilotParamType {
  if (schema instanceof z.ZodString) return "string";
  if (schema instanceof z.ZodNumber) return "number";
  if (schema instanceof z.ZodBoolean) return "boolean";
  if (schema instanceof z.ZodEnum) return "string";
  if (schema instanceof z.ZodLiteral) {
    const value = schema._def.value;
    if (typeof value === "string") return "string";
    if (typeof value === "number") return "number";
    if (typeof value === "boolean") return "boolean";
  }
  // For union types (e.g., z.union([z.string(), z.array()])), default to string
  if (schema instanceof z.ZodUnion) return "string";
  // For nullable/optional, unwrap and check inner type
  if (schema instanceof z.ZodNullable || schema instanceof z.ZodOptional) {
    return zodToCopilotType(schema.unwrap());
  }
  // Default to string for complex types (arrays passed as JSON strings)
  return "string";
}

/**
 * Check if a Zod schema is optional
 */
function isOptionalSchema(schema: z.ZodTypeAny): boolean {
  return schema instanceof z.ZodOptional || schema instanceof z.ZodNullable;
}

// ============================================================================
// Validated Array Parser
// ============================================================================

/**
 * Parse an array parameter with Zod validation
 * Handles both JSON strings and actual arrays
 *
 * @param value - The value to parse (string or array)
 * @param itemSchema - Zod schema for validating individual items
 * @returns Validated array or empty array on failure
 */
function parseValidatedArray<T>(
  value: unknown,
  itemSchema: z.ZodType<T>
): T[] {
  // If already an array, validate each item
  if (Array.isArray(value)) {
    const arraySchema = z.array(itemSchema);
    const result = arraySchema.safeParse(value);
    if (result.success) {
      return result.data;
    }
    console.warn("[parseValidatedArray] Array validation failed:", result.error);
    return [];
  }

  // If string, try to parse as JSON then validate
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
// Validated Action Wrapper
// ============================================================================

/**
 * Configuration for a validated CopilotKit action
 */
interface ValidatedActionConfig<TSchema extends z.ZodObject<z.ZodRawShape>> {
  /** Action name */
  name: string;
  /** Action description */
  description: string;
  /** Zod schema for validating args */
  schema: TSchema;
  /** Parameter descriptions for CopilotKit */
  paramDescriptions: Partial<Record<keyof z.infer<TSchema>, string>>;
  /** Render function receiving validated args */
  render: (args: z.infer<TSchema>, status: RenderStatus) => ReactNode;
}

/**
 * Create a validated CopilotKit action
 *
 * This wrapper:
 * 1. Generates CopilotKit parameters from Zod schema
 * 2. Validates args at runtime before rendering
 * 3. Provides type-safe render function with validated data
 *
 * @param config - Action configuration
 * @returns Hook registration function
 */
function useValidatedAction<TSchema extends z.ZodObject<z.ZodRawShape>>(
  config: ValidatedActionConfig<TSchema>
): void {
  const { name, description, schema, paramDescriptions, render } = config;

  // Generate CopilotKit parameters from Zod schema
  const shape = schema.shape;
  const parameters = Object.entries(shape).map(([paramName, paramSchema]) => {
    const zodSchema = paramSchema as z.ZodTypeAny;
    return {
      name: paramName,
      type: zodToCopilotType(zodSchema),
      description: paramDescriptions[paramName as keyof z.infer<TSchema>] ?? paramName,
      required: !isOptionalSchema(zodSchema),
    };
  });

  useCopilotAction({
    name,
    description,
    parameters,
    render: ({ args, status }) => {
      // Validate args with Zod
      const result = schema.safeParse(args);
      if (!result.success) {
        console.warn(`[${name}] Invalid args:`, result.error.issues);
        return null;
      }
      return render(result.data, status as RenderStatus);
    },
  });
}

// ============================================================================
// Zod Schemas with JSON Array Transforms
// ============================================================================

/**
 * Transform that handles JSON string arrays
 */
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

/**
 * Schema for DiceRoll action args
 */
const DiceRollSchema = z.object({
  expression: z.string(),
  rolls: jsonArrayString(z.number()),
  total: z.number(),
  critical: z.enum(["success", "failure"]).nullable().optional(),
});

/**
 * Schema for TestOutcome action args
 */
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

/**
 * Schema for AttackResult action args
 */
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

/**
 * Schema for CharacterUpdate action args
 */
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

/**
 * Schema for StressChange action args
 */
const StressChangeSchema = z.object({
  characterName: z.string(),
  previousStress: z.number(),
  newStress: z.number(),
  maxStress: z.number(),
  reason: z.string(),
  traumaTriggered: z.boolean().optional(),
  traumaType: z.string().optional(),
});

/**
 * Schema for ClockTick action args
 */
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
// Hook Implementation
// ============================================================================

/**
 * useGameEventActions - Registers CopilotKit frontend actions for game events
 *
 * These actions allow the LangGraph agent to push structured game event
 * data to the UI for rich rendering. Instead of showing raw JSON tool
 * results, the agent can call these actions to display animated cards.
 *
 * All actions use Zod schemas for validation, ensuring type safety and
 * proper error handling when args are malformed.
 *
 * Usage:
 * Call this hook in your session layout to register all game event actions.
 * The agent can then call actions like "showDiceRoll" or "showTestOutcome"
 * which will render the appropriate component in the chat.
 */
export function useGameEventActions() {
  // Dice Roll Action
  useValidatedAction({
    name: "showDiceRoll",
    description: "Display a dice roll result with animation in the chat",
    schema: DiceRollSchema,
    paramDescriptions: {
      expression: "The dice expression (e.g., '2d6+3')",
      rolls: "Individual dice results as JSON array (e.g., '[3, 5]')",
      total: "Final total after modifiers",
      critical: "Critical result type: 'success', 'failure', or null",
    },
    render: (args, status) => (
      <DiceRollCard
        expression={args.expression}
        rolls={args.rolls}
        total={args.total}
        critical={args.critical ?? null}
        status={status}
      />
    ),
  });

  // Test Outcome Action
  useValidatedAction({
    name: "showTestOutcome",
    description: "Display a skill/ability test outcome with position/effect and GM moves",
    schema: TestOutcomeSchema,
    paramDescriptions: {
      characterName: "Name of the character making the test",
      skill: "Skill or ability being tested",
      outcome: "Outcome tier: critical_success, success, partial, failure, critical_failure",
      margin: "Margin (roll - difficulty)",
      roll: "The actual roll total",
      difficulty: "The target difficulty",
      position: "Position: controlled, risky, desperate",
      effect: "Effect level: limited, standard, great",
      suggestedMoves: "JSON array of suggested GM moves for failures/partials",
    },
    render: (args, status) => (
      <TestOutcomeCard
        characterName={args.characterName}
        skill={args.skill}
        outcome={args.outcome}
        margin={args.margin}
        roll={args.roll}
        difficulty={args.difficulty}
        position={args.position}
        effect={args.effect}
        suggestedMoves={args.suggestedMoves}
        status={status}
      />
    ),
  });

  // Attack Result Action
  useValidatedAction({
    name: "showAttackResult",
    description: "Display an attack result with damage and HP bar",
    schema: AttackResultSchema,
    paramDescriptions: {
      attackerName: "Name of the attacker",
      defenderName: "Name of the defender",
      hit: "Whether the attack hit",
      damage: "Damage dealt (0 if miss)",
      outcome: "Outcome tier of the attack roll",
      defenderHp: "Defender's current HP after damage",
      defenderMaxHp: "Defender's maximum HP",
      conditionsApplied: "JSON array of conditions applied by the attack",
      defeated: "Whether the defender was defeated",
    },
    render: (args, status) => (
      <AttackResultCard
        attackerName={args.attackerName}
        defenderName={args.defenderName}
        hit={args.hit}
        damage={args.damage}
        outcome={args.outcome}
        defenderHp={args.defenderHp}
        defenderMaxHp={args.defenderMaxHp}
        conditionsApplied={args.conditionsApplied}
        defeated={args.defeated}
        status={status}
      />
    ),
  });

  // Character Update Action
  useValidatedAction({
    name: "showCharacterUpdate",
    description: "Display a character state change (HP, conditions, items)",
    schema: CharacterUpdateSchema,
    paramDescriptions: {
      characterName: "Name of the character",
      changes: "JSON array of changes that occurred",
      hpChange: "HP change amount (negative for damage, positive for healing)",
      currentHp: "Current HP after change",
      maxHp: "Maximum HP",
      conditionsAdded: "JSON array of conditions added",
      conditionsRemoved: "JSON array of conditions removed",
      itemsAdded: "JSON array of items added",
      itemsRemoved: "JSON array of items removed",
    },
    render: (args, status) => (
      <CharacterUpdateCard
        characterName={args.characterName}
        changes={args.changes}
        hpChange={args.hpChange}
        currentHp={args.currentHp}
        maxHp={args.maxHp}
        conditionsAdded={args.conditionsAdded}
        conditionsRemoved={args.conditionsRemoved}
        itemsAdded={args.itemsAdded}
        itemsRemoved={args.itemsRemoved}
        status={status}
      />
    ),
  });

  // Stress Change Action
  useValidatedAction({
    name: "showStressChange",
    description: "Display a stress change with bar animation and trauma warning",
    schema: StressChangeSchema,
    paramDescriptions: {
      characterName: "Name of the character",
      previousStress: "Previous stress level",
      newStress: "New stress level",
      maxStress: "Maximum stress",
      reason: "Reason for stress change",
      traumaTriggered: "Whether trauma was triggered",
      traumaType: "Type of trauma if triggered",
    },
    render: (args, status) => (
      <StressChangeCard
        characterName={args.characterName}
        previousStress={args.previousStress}
        newStress={args.newStress}
        maxStress={args.maxStress}
        reason={args.reason}
        traumaTriggered={args.traumaTriggered}
        traumaType={args.traumaType}
        status={status}
      />
    ),
  });

  // Clock Tick Action
  useValidatedAction({
    name: "showClockTick",
    description: "Display a clock advancement with before/after visualization",
    schema: ClockTickSchema,
    paramDescriptions: {
      clockName: "Name of the clock",
      previousFilled: "Previous segment count",
      newFilled: "New segment count",
      totalSegments: "Total segments in the clock",
      type: "Clock type: 'countdown' or 'progress'",
      reason: "Reason for the tick",
      completed: "Whether the clock completed",
      triggerEffect: "Effect triggered on completion",
    },
    render: (args, status) => (
      <ClockTickCard
        clockName={args.clockName}
        previousFilled={args.previousFilled}
        newFilled={args.newFilled}
        totalSegments={args.totalSegments}
        type={args.type}
        reason={args.reason}
        completed={args.completed}
        triggerEffect={args.triggerEffect}
        status={status}
      />
    ),
  });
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
