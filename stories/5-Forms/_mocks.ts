/**
 * Mock data and helpers for interrupt form stories
 *
 * Uses current types from @/components/interrupts/types
 */
import type {
  InterruptRequest,
  InterruptType,
  SelectionOption,
} from "@/components/interrupts/types";

let idCounter = 0;

/**
 * Create a mock interrupt request
 */
export function createMockInterrupt(
  type: InterruptType,
  prompt: string,
  context: Record<string, unknown> = {}
): InterruptRequest {
  return {
    id: `mock-interrupt-${++idCounter}`,
    type,
    prompt,
    context,
    timestamp: Date.now(),
  };
}

/**
 * Mock form props for stories
 */
export const mockFormProps = {
  onSubmit: (response: unknown) => {
    console.log("[Story] Form submitted:", response);
  },
  onCancel: () => {
    console.log("[Story] Form cancelled");
  },
};

// ============ Pre-built Interrupts ============

const selectionOptions: SelectionOption[] = [
  { id: "attack", label: "Attack", description: "Strike the enemy with your weapon" },
  { id: "defend", label: "Defend", description: "Take a defensive stance" },
  { id: "flee", label: "Flee", description: "Attempt to escape the encounter" },
  { id: "negotiate", label: "Negotiate", description: "Try to reason with them" },
];

const targetOptions: SelectionOption[] = [
  { id: "goblin1", label: "Goblin Scout" },
  { id: "goblin2", label: "Goblin Archer" },
  { id: "goblin3", label: "Goblin Shaman" },
];

const itemOptions: SelectionOption[] = [
  { id: "potion", label: "Potion of Healing", description: "Restore 2d4+2 HP" },
  { id: "scroll", label: "Scroll of Fireball", description: "8d6 fire damage" },
  { id: "bomb", label: "Alchemist's Fire", description: "1d4 fire damage per turn" },
];

export const interrupts = {
  selection: createMockInterrupt("SELECTION", "What do you do?", {
    options: selectionOptions,
  }),
  selectionTargets: createMockInterrupt("SELECTION", "Choose your target", {
    options: targetOptions,
  }),
  selectionItems: createMockInterrupt("SELECTION", "Which item do you use?", {
    options: itemOptions,
  }),
  combatAction: createMockInterrupt("CHOOSE_COMBAT_ACTION", "Your turn! Choose your action", {
    actions: ["Attack", "Cast Spell", "Use Item", "Defend", "Move", "Dash"],
  }),
  confirmation: createMockInterrupt("CONFIRMATION", "Are you sure you want to proceed?", {
    defaultAnswer: false,
  }),
  playerAction: createMockInterrupt("PROPOSE_ACTION", "What does your character do?", {
    skill: "Athletics",
    difficulty: 15,
  }),
};
