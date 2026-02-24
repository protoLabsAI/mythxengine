"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { DiceRollCard, type DiceRollCardProps } from "@/components/game-events/DiceRollCard";
import { TestOutcomeCard, type TestOutcomeCardProps } from "@/components/game-events/TestOutcomeCard";
import { AttackResultCard, type AttackResultCardProps } from "@/components/game-events/AttackResultCard";
import { CharacterUpdateCard, type CharacterUpdateCardProps } from "@/components/game-events/CharacterUpdateCard";
import { StressChangeCard, type StressChangeCardProps } from "@/components/game-events/StressChangeCard";
import { ClockTickCard, type ClockTickCardProps } from "@/components/game-events/ClockTickCard";
import { RestResultCard, type RestResultCardProps, type CharacterRestDisplay } from "@/components/game-events/RestResultCard";
import { InventoryChangeCard, type InventoryChangeCardProps } from "@/components/game-events/InventoryChangeCard";
import { ImageCard, type ImageCardProps } from "@/components/game-events/ImageCard";
import { GameInteractionActions } from "./use-game-interaction-actions";

/**
 * Hook to register showDiceRoll action
 */
function useShowDiceRoll() {
  useCopilotAction({
    name: "showDiceRoll",
    description: "Display a dice roll result card with animation",
    handler: async () => {},
    parameters: [
      { name: "expression", type: "string", description: "Dice expression (e.g., '2d6+3')", required: true },
      { name: "rolls", type: "string[]", description: "Individual roll results", required: true },
      { name: "total", type: "number", description: "Final total", required: true },
      { name: "critical", type: "string", description: "Critical result type ('success' or 'failure')", required: false },
    ],
    render: ({ args }) => {
      const props: DiceRollCardProps = {
        expression: args.expression as string,
        rolls: (args.rolls as string[]).map(Number),
        total: args.total as number,
        critical: args.critical as "success" | "failure" | null | undefined,
      };
      return <DiceRollCard {...props} />;
    },
  });
}

/**
 * Hook to register showTestOutcome action
 */
function useShowTestOutcome() {
  useCopilotAction({
    name: "showTestOutcome",
    description: "Display a skill test outcome with position/effect framing",
    handler: async () => {},
    parameters: [
      { name: "characterName", type: "string", description: "Character who made the test", required: true },
      { name: "skill", type: "string", description: "Skill/ability tested", required: true },
      { name: "outcome", type: "string", description: "Outcome type (critical_success, success, partial, failure, critical_failure)", required: true },
      { name: "margin", type: "number", description: "Roll margin (roll - difficulty)", required: true },
      { name: "position", type: "string", description: "Position used (controlled, risky, desperate)", required: false },
      { name: "effect", type: "string", description: "Effect level (limited, standard, great)", required: false },
      { name: "suggestedMoves", type: "string[]", description: "Suggested GM moves", required: false },
      { name: "roll", type: "number", description: "Actual roll total", required: false },
      { name: "expression", type: "string", description: "Dice expression used", required: false },
      { name: "difficulty", type: "number", description: "Target difficulty", required: false },
      { name: "isGM", type: "boolean", description: "Whether to show GM-only information", required: false },
    ],
    render: ({ args }) => {
      const props: TestOutcomeCardProps = {
        characterName: args.characterName as string,
        skill: args.skill as string,
        outcome: args.outcome as TestOutcomeCardProps["outcome"],
        margin: args.margin as number,
        position: args.position as TestOutcomeCardProps["position"],
        effect: args.effect as TestOutcomeCardProps["effect"],
        suggestedMoves: args.suggestedMoves as string[],
        roll: args.roll as number | undefined,
        expression: args.expression as string | undefined,
        difficulty: args.difficulty as number | undefined,
        isGM: args.isGM as boolean | undefined,
      };
      return <TestOutcomeCard {...props} />;
    },
  });
}

/**
 * Hook to register showAttackResult action
 */
function useShowAttackResult() {
  useCopilotAction({
    name: "showAttackResult",
    description: "Display an attack result with damage and HP changes",
    handler: async () => {},
    parameters: [
      { name: "attackerName", type: "string", description: "Name of the attacker", required: true },
      { name: "defenderName", type: "string", description: "Name of the defender", required: true },
      { name: "hit", type: "boolean", description: "Whether the attack hit", required: true },
      { name: "damage", type: "number", description: "Damage dealt (0 if miss)", required: true },
      { name: "outcome", type: "string", description: "Outcome type", required: true },
      { name: "defenderHp", type: "number", description: "Defender's current HP after damage", required: true },
      { name: "defenderMaxHp", type: "number", description: "Defender's maximum HP", required: true },
      { name: "conditionsApplied", type: "string[]", description: "Conditions applied by attack", required: false },
      { name: "defeated", type: "boolean", description: "Whether defender was defeated", required: false },
    ],
    render: ({ args }) => {
      const props: AttackResultCardProps = {
        attackerName: args.attackerName as string,
        defenderName: args.defenderName as string,
        hit: args.hit as boolean,
        damage: args.damage as number,
        outcome: args.outcome as AttackResultCardProps["outcome"],
        defenderHp: args.defenderHp as number,
        defenderMaxHp: args.defenderMaxHp as number,
        conditionsApplied: args.conditionsApplied as string[],
        defeated: args.defeated as boolean | undefined,
      };
      return <AttackResultCard {...props} />;
    },
  });
}

/**
 * Hook to register showCharacterUpdate action
 */
function useShowCharacterUpdate() {
  useCopilotAction({
    name: "showCharacterUpdate",
    description: "Display character state updates (HP, conditions, items)",
    handler: async () => {},
    parameters: [
      { name: "characterName", type: "string", description: "Name of the character", required: true },
      { name: "changes", type: "string[]", description: "List of changes that occurred", required: true },
      { name: "hpChange", type: "number", description: "HP change amount (negative for damage, positive for healing)", required: false },
      { name: "currentHp", type: "number", description: "Current HP after change", required: false },
      { name: "maxHp", type: "number", description: "Maximum HP", required: false },
      { name: "conditionsAdded", type: "string[]", description: "Conditions added", required: false },
      { name: "conditionsRemoved", type: "string[]", description: "Conditions removed", required: false },
      { name: "itemsAdded", type: "string[]", description: "Items added", required: false },
      { name: "itemsRemoved", type: "string[]", description: "Items removed", required: false },
    ],
    render: ({ args }) => {
      const props: CharacterUpdateCardProps = {
        characterName: args.characterName as string,
        changes: args.changes as string[],
        hpChange: args.hpChange as number | undefined,
        currentHp: args.currentHp as number | undefined,
        maxHp: args.maxHp as number | undefined,
        conditionsAdded: args.conditionsAdded as string[],
        conditionsRemoved: args.conditionsRemoved as string[],
        itemsAdded: args.itemsAdded as string[],
        itemsRemoved: args.itemsRemoved as string[],
      };
      return <CharacterUpdateCard {...props} />;
    },
  });
}

/**
 * Hook to register showStressChange action
 */
function useShowStressChange() {
  useCopilotAction({
    name: "showStressChange",
    description: "Display stress changes with bar animation and trauma warnings",
    handler: async () => {},
    parameters: [
      { name: "characterName", type: "string", description: "Name of the character", required: true },
      { name: "previousStress", type: "number", description: "Previous stress level", required: true },
      { name: "newStress", type: "number", description: "New stress level", required: true },
      { name: "maxStress", type: "number", description: "Maximum stress", required: true },
      { name: "reason", type: "string", description: "Reason for stress change", required: true },
      { name: "traumaTriggered", type: "boolean", description: "Whether trauma was triggered", required: false },
      { name: "traumaType", type: "string", description: "Trauma type if triggered", required: false },
    ],
    render: ({ args }) => {
      const props: StressChangeCardProps = {
        characterName: args.characterName as string,
        previousStress: args.previousStress as number,
        newStress: args.newStress as number,
        maxStress: args.maxStress as number,
        reason: args.reason as string,
        traumaTriggered: args.traumaTriggered as boolean | undefined,
        traumaType: args.traumaType as string | undefined,
      };
      return <StressChangeCard {...props} />;
    },
  });
}

/**
 * Hook to register showClockTick action
 */
function useShowClockTick() {
  useCopilotAction({
    name: "showClockTick",
    description: "Display clock advancement with before/after visualization",
    handler: async () => {},
    parameters: [
      { name: "clockName", type: "string", description: "Clock name", required: true },
      { name: "previousFilled", type: "number", description: "Previous segment count", required: true },
      { name: "newFilled", type: "number", description: "New segment count", required: true },
      { name: "totalSegments", type: "number", description: "Total segments", required: true },
      { name: "type", type: "string", description: "Clock type (countdown or progress)", required: true },
      { name: "reason", type: "string", description: "Reason for the tick", required: false },
      { name: "completed", type: "boolean", description: "Whether the clock completed", required: false },
      { name: "triggerEffect", type: "string", description: "Effect triggered on completion", required: false },
    ],
    render: ({ args }) => {
      const props: ClockTickCardProps = {
        clockName: args.clockName as string,
        previousFilled: args.previousFilled as number,
        newFilled: args.newFilled as number,
        totalSegments: args.totalSegments as number,
        type: args.type as "countdown" | "progress",
        reason: args.reason as string | undefined,
        completed: args.completed as boolean | undefined,
        triggerEffect: args.triggerEffect as string | undefined,
      };
      return <ClockTickCard {...props} />;
    },
  });
}

/**
 * Hook to register showRestResult action
 */
function useShowRestResult() {
  useCopilotAction({
    name: "showRestResult",
    description: "Display rest recovery results showing per-character HP and stress recovery",
    handler: async () => {},
    parameters: [
      { name: "restType", type: "string", description: "Type of rest (short, long, camp)", required: true },
      { name: "durationHours", type: "number", description: "Duration in hours", required: true },
      { name: "results", type: "object[]", description: "Per-character recovery results. Each object has: characterName (string), hpRecovered (number), hpBefore (number), hpAfter (number), hpMax (number), stressRecovered (number), stressBefore (number), stressAfter (number), conditionsCleared (string[])", required: true },
      { name: "timeAdvanced", type: "number", description: "Time advanced in minutes", required: true },
      { name: "message", type: "string", description: "Flavor message about the rest", required: false },
    ],
    render: ({ args }) => {
      const results = (args.results as Record<string, unknown>[])?.map((r): CharacterRestDisplay => ({
        characterName: r.characterName as string,
        hpRecovered: r.hpRecovered as number,
        hpBefore: r.hpBefore as number,
        hpAfter: r.hpAfter as number,
        hpMax: r.hpMax as number,
        stressRecovered: r.stressRecovered as number,
        stressBefore: r.stressBefore as number,
        stressAfter: r.stressAfter as number,
        conditionsCleared: (r.conditionsCleared as string[]) ?? [],
      })) ?? [];

      const props: RestResultCardProps = {
        restType: args.restType as RestResultCardProps["restType"],
        durationHours: args.durationHours as number,
        results,
        timeAdvanced: args.timeAdvanced as number,
        message: args.message as string | undefined,
      };
      return <RestResultCard {...props} />;
    },
  });
}

/**
 * Hook to register showInventoryChange action
 */
function useShowInventoryChange() {
  useCopilotAction({
    name: "showInventoryChange",
    description: "Display item acquisition or sale with gold change",
    handler: async () => {},
    parameters: [
      { name: "characterName", type: "string", description: "Character who gained/lost the item", required: true },
      { name: "itemName", type: "string", description: "Item name", required: true },
      { name: "acquired", type: "boolean", description: "True if acquired, false if sold/lost", required: true },
      { name: "quantity", type: "number", description: "Quantity changed", required: true },
      { name: "goldChange", type: "number", description: "Gold spent (if buying) or earned (if selling)", required: false },
      { name: "currentGold", type: "number", description: "Current gold after transaction", required: false },
    ],
    render: ({ args }) => {
      const props: InventoryChangeCardProps = {
        characterName: args.characterName as string,
        itemName: args.itemName as string,
        acquired: args.acquired as boolean,
        quantity: args.quantity as number,
        goldChange: args.goldChange as number | undefined,
        currentGold: args.currentGold as number | undefined,
      };
      return <InventoryChangeCard {...props} />;
    },
  });
}

/**
 * Hook to register showSceneImage action
 */
function useShowSceneImage() {
  useCopilotAction({
    name: "showSceneImage",
    description: "Display a generated scene image inline in chat",
    handler: async () => {},
    parameters: [
      { name: "imageUrl", type: "string", description: "URL of the generated image", required: true },
      { name: "caption", type: "string", description: "Scene description caption", required: false },
      { name: "entityName", type: "string", description: "Location name", required: false },
    ],
    render: ({ args, status }) => {
      const props: ImageCardProps = {
        imageUrl: args.imageUrl as string,
        caption: args.caption as string | undefined,
        entityName: args.entityName as string | undefined,
        imageType: "scene",
        status,
      };
      return <ImageCard {...props} />;
    },
  });
}

/**
 * Hook to register showPortrait action
 */
function useShowPortrait() {
  useCopilotAction({
    name: "showPortrait",
    description: "Display a generated NPC portrait inline in chat",
    handler: async () => {},
    parameters: [
      { name: "imageUrl", type: "string", description: "URL of the generated portrait", required: true },
      { name: "caption", type: "string", description: "Portrait description", required: false },
      { name: "entityName", type: "string", description: "NPC name", required: false },
    ],
    render: ({ args, status }) => {
      const props: ImageCardProps = {
        imageUrl: args.imageUrl as string,
        caption: args.caption as string | undefined,
        entityName: args.entityName as string | undefined,
        imageType: "portrait",
        status,
      };
      return <ImageCard {...props} />;
    },
  });
}

/**
 * Hook to register showItemArt action
 */
function useShowItemArt() {
  useCopilotAction({
    name: "showItemArt",
    description: "Display generated item art inline in chat",
    handler: async () => {},
    parameters: [
      { name: "imageUrl", type: "string", description: "URL of the generated item art", required: true },
      { name: "caption", type: "string", description: "Item description", required: false },
      { name: "entityName", type: "string", description: "Item name", required: false },
    ],
    render: ({ args, status }) => {
      const props: ImageCardProps = {
        imageUrl: args.imageUrl as string,
        caption: args.caption as string | undefined,
        entityName: args.entityName as string | undefined,
        imageType: "item",
        status,
      };
      return <ImageCard {...props} />;
    },
  });
}

/**
 * Wrapper component that registers all game event display actions
 *
 * Mount this inside the CopilotKit provider to enable all display actions
 * and interactive actions.
 */
export function GameEventActions() {
  useShowDiceRoll();
  useShowTestOutcome();
  useShowAttackResult();
  useShowCharacterUpdate();
  useShowStressChange();
  useShowClockTick();
  useShowRestResult();
  useShowInventoryChange();
  useShowSceneImage();
  useShowPortrait();
  useShowItemArt();

  return <GameInteractionActions />;
}
