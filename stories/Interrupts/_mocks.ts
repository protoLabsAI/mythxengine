/**
 * Mock data and helpers for interrupt form stories
 */
import type {
  InterruptRequest,
  InterruptType,
  SelectionOption,
} from "../../apps/web/src/contexts/InterruptContext";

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
    console.log("Form submitted:", response);
  },
  onCancel: () => {
    console.log("Form cancelled");
  },
};

// ============ Common Mock Data ============

/**
 * Mock selection options for SelectionForm
 */
export const mockSelectionOptions: SelectionOption[] = [
  { id: "attack", label: "Attack", description: "Make a melee or ranged attack" },
  { id: "defend", label: "Defend", description: "Take a defensive stance" },
  { id: "cast", label: "Cast Spell", description: "Cast a prepared spell" },
  { id: "flee", label: "Flee", description: "Attempt to escape" },
];

export const mockTargetOptions: SelectionOption[] = [
  { id: "goblin-1", label: "Goblin Scout" },
  { id: "goblin-2", label: "Goblin Archer" },
  { id: "orc-chief", label: "Orc Warlord", description: "The leader" },
];

export const mockItemOptions: SelectionOption[] = [
  { id: "potion-1", label: "Health Potion", description: "Restores 2d4+2 HP" },
  { id: "scroll-1", label: "Scroll of Fireball", description: "Single use" },
  { id: "sword", label: "Longsword +1", description: "Magical weapon" },
  { id: "rope", label: "Rope (50ft)", description: "Hemp rope" },
];

/**
 * Mock combat actions
 */
export const mockCombatActions: string[] = [
  "Attack",
  "Defend",
  "Move",
  "Use Ability",
  "Use Item",
  "Help",
];

// ============ Form-Specific Mock Contexts ============

/**
 * RollTestForm mock context
 */
export const mockRollTestContext = {
  skill: "Stealth",
  difficulty: 15,
};

/**
 * PositionEffectForm mock context
 */
export const mockPositionEffectContext = {
  action: "Sneaking past the guards",
  characterName: "Elara",
  suggestedPosition: "risky" as const,
  suggestedEffect: "standard" as const,
};

/**
 * PushRollForm mock context
 */
export const mockPushRollContext = {
  currentOutcome: "partial" as const,
  originalRoll: 13,
  difficulty: 15,
  skill: "Stealth",
  currentStress: 4,
  maxStress: 9,
  pushCost: 2,
  bonusDice: "1d6",
};

export const mockPushRollContextHighStress = {
  ...mockPushRollContext,
  currentStress: 7,
  currentOutcome: "failure" as const,
  originalRoll: 8,
};

export const mockPushRollContextLowStress = {
  ...mockPushRollContext,
  currentStress: 1,
  currentOutcome: "partial" as const,
  originalRoll: 14,
};

/**
 * ResistConsequenceForm mock context
 */
export const mockResistMinor = {
  consequence: "The guard spots you and raises the alarm",
  severity: "minor" as const,
  resistAbility: "reflexes" as const,
  currentStress: 3,
  maxStress: 9,
  resistCost: 1,
  abilityModifier: 3,
};

export const mockResistModerate = {
  consequence: "The trap springs, dealing 2d6 piercing damage",
  severity: "moderate" as const,
  resistAbility: "body" as const,
  currentStress: 5,
  maxStress: 9,
  resistCost: 2,
  abilityModifier: 2,
};

export const mockResistSevere = {
  consequence: "The dark magic corrupts your mind, dealing 3d8 psychic damage",
  severity: "severe" as const,
  resistAbility: "mind" as const,
  currentStress: 6,
  maxStress: 9,
  resistCost: 3,
  abilityModifier: 1,
};

// ============ Pre-built Interrupt Requests ============

export const interrupts = {
  confirmation: createMockInterrupt(
    "CONFIRMATION",
    "Are you sure you want to attack the sleeping dragon?",
    { defaultAnswer: false }
  ),

  confirmationDangerous: createMockInterrupt(
    "CONFIRMATION",
    "WARNING: This will trigger a self-destruct sequence. Continue?",
    { defaultAnswer: false }
  ),

  selection: createMockInterrupt(
    "SELECTION",
    "Choose your action",
    { options: mockSelectionOptions }
  ),

  selectionTargets: createMockInterrupt(
    "SELECTION",
    "Select a target for your attack",
    { options: mockTargetOptions }
  ),

  selectionItems: createMockInterrupt(
    "SELECTION",
    "Choose an item to use",
    { options: mockItemOptions }
  ),

  freeText: createMockInterrupt(
    "FREE_TEXT",
    "What do you say to the guard?"
  ),

  freeTextDescription: createMockInterrupt(
    "FREE_TEXT",
    "Describe how you attempt to pick the lock"
  ),

  playerAction: createMockInterrupt(
    "PROPOSE_ACTION",
    "What does your character do?"
  ),

  combatAction: createMockInterrupt(
    "CHOOSE_COMBAT_ACTION",
    "It's your turn in combat. Choose your action.",
    { actions: mockCombatActions }
  ),

  rollTest: createMockInterrupt(
    "ROLL_TEST",
    "Make a Stealth check to sneak past the guards",
    mockRollTestContext
  ),

  positionEffect: createMockInterrupt(
    "SET_POSITION_EFFECT",
    "Set the position and effect for this action",
    mockPositionEffectContext
  ),

  pushRoll: createMockInterrupt(
    "PUSH_ROLL",
    "Your roll was a partial success. Spend 2 stress to push the roll?",
    mockPushRollContext
  ),

  pushRollHighStress: createMockInterrupt(
    "PUSH_ROLL",
    "Your roll failed. Push the roll? (Warning: High stress!)",
    mockPushRollContextHighStress
  ),

  resistMinor: createMockInterrupt(
    "RESIST_CONSEQUENCE",
    "Resist this minor consequence?",
    mockResistMinor
  ),

  resistModerate: createMockInterrupt(
    "RESIST_CONSEQUENCE",
    "Resist this moderate consequence?",
    mockResistModerate
  ),

  resistSevere: createMockInterrupt(
    "RESIST_CONSEQUENCE",
    "Resist this severe consequence?",
    mockResistSevere
  ),
};
