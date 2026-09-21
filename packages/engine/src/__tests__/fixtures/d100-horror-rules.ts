/**
 * The d100 roll-under horror test world (#790): four stats and three saves
 * on a 0–100 scale, replacing the default STR/AGI/WIT/CON.
 *
 * Generic on purpose. The tables here were written for this fixture; no
 * published game's name, text or tables appear in it, and none should be
 * added — the shape is what's under test, not anyone's numbers.
 *
 * Two worlds, one ability set:
 *
 * - `D100_HORROR_RULES` is the ability set alone, over otherwise-default
 *   mechanics. It's what a test wants when only the abilities matter.
 * - `D100_HORROR_FULL_RULES` is the whole thing — roll-under, criticals,
 *   stress, panic, wounds, armor that breaks, FitD off — the world the
 *   end-to-end tests play. `@mythxengine/engine/test-fixtures` exports it
 *   so the tools and MCP tests play the same world rather than a copy of
 *   it that drifts.
 *
 * **This file is a published entry point, not just a test.** The export
 * above resolves to `dist/__tests__/fixtures/`, which exists only because
 * this package's `tsc` build emits tests. Adding a tsconfig `exclude` for
 * the test directories to slim the build — an ordinary-looking change —
 * would take the MCP end-to-end tests with it. They fail loudly if it
 * happens; move this to `src/fixtures/` if that trade stops being worth
 * it.
 */

import type { AbilityDefinition, WorldRulesConfig } from "@mythxengine/types";

const score = (
  id: string,
  name: string,
  category: "stat" | "save",
  usage?: AbilityDefinition["usage"]
): AbilityDefinition => ({
  id,
  name,
  description: `${name} (0–100)`,
  minValue: 0,
  maxValue: 100,
  defaultValue: 30,
  category,
  usage,
});

export const D100_HORROR_ABILITIES: AbilityDefinition[] = [
  score("STR", "Strength", "stat", { meleeAttack: true }),
  score("SPD", "Speed", "stat", { initiative: true }),
  score("INT", "Intellect", "stat", { defaultTest: true }),
  score("CMB", "Combat", "stat", { rangedAttack: true }),
  score("SAN", "Sanity", "save"),
  score("FEAR", "Fear", "save"),
  score("BODY", "Body", "save"),
];

export const D100_HORROR_RULES: WorldRulesConfig = {
  abilities: { replace: D100_HORROR_ABILITIES },
};

/** A character sheet with every d100-horror score set. */
export function d100HorrorScores(overrides: Record<string, number> = {}): Record<string, number> {
  return {
    STR: 35,
    SPD: 40,
    INT: 45,
    CMB: 30,
    SAN: 25,
    FEAR: 30,
    BODY: 28,
    ...overrides,
  };
}

/**
 * Placeholder panic rows, read off the panic check's own d20 — a worse
 * roll is a worse result, and the table costs no extra dice.
 */
const PANIC_ROWS = [
  {
    range: [1, 5] as [number, number],
    description: "Jumpy — the next noise gets a weapon pointed at it",
    effects: [{ type: "MODIFY_STRESS" as const, amount: 1 }],
  },
  {
    range: [6, 11] as [number, number],
    description: "Shaking — the hands won't hold steady",
    effects: [
      {
        type: "ADD_CONDITION" as const,
        condition: {
          id: "shaking",
          name: "Shaking",
          description: "Disadvantage on anything needing a steady hand",
          duration: 3,
        },
      },
    ],
  },
  {
    range: [12, 17] as [number, number],
    description: "Frozen — the body simply stops",
    effects: [
      {
        type: "ADD_CONDITION" as const,
        condition: { id: "frozen", name: "Frozen", description: "Can't act", duration: 1 },
      },
    ],
  },
  {
    range: [18, 20] as [number, number],
    description: "Something gives, and doesn't come back",
    effects: [{ type: "MODIFY_MIN_STRESS" as const, amount: 1 }],
  },
];

/** Placeholder wound rows by damage type, each covering the whole d10. */
const WOUND_TABLES = {
  blunt: {
    entries: [
      { min: 1, max: 4, result: "Winded — a rib grinds" },
      { min: 5, max: 8, result: "Cracked — something is broken inside" },
      { min: 9, max: 10, result: "Crushed — the limb won't answer", deathSave: true },
    ],
  },
  bleeding: {
    entries: [
      { min: 1, max: 4, result: "Opened — a shallow red line" },
      { min: 5, max: 8, result: "Torn — it won't stop on its own" },
      { min: 9, max: 10, result: "Arterial — minutes, not hours", deathSave: true },
    ],
  },
  gunshot: {
    entries: [
      { min: 1, max: 4, result: "Grazed — a burn along the skin" },
      { min: 5, max: 8, result: "Through — in one side and out the other" },
      { min: 9, max: 10, result: "Lodged — it stays where it landed", deathSave: true },
    ],
  },
  fire: {
    entries: [
      { min: 1, max: 4, result: "Scorched — the smell arrives first" },
      { min: 5, max: 8, result: "Seared — skin goes tight and white" },
      { min: 9, max: 10, result: "Cooked — it will not heal clean", deathSave: true },
    ],
  },
};

/**
 * The whole world: every axis M0–M10 added, turned on at once.
 *
 * Three of the settings below are written out although they match an
 * engine default, because in a d100 world each fails **silently** — no
 * error, just a game that plays wrong:
 *
 * - `criticals.successOn` defaults to `[20]`, a d20's critical. Left
 *   alone, an unremarkable 20 on a d100 reads as a critical hit. This
 *   world crits on doubles instead, so the list is emptied.
 * - `damage.addAbility` defaults on, adding the attacking ability to
 *   damage. A d20 world adds +3; a d100 world adds a CMB of 30, and the
 *   symptom is a character who one-shots everything.
 * - `outcomeThresholds.partial` closes the partial band by *equalling*
 *   `success`, not by sitting below it. A lower number opens a band that
 *   swallows every failure — and a world whose failures all read "partial"
 *   never gains stress on one.
 *
 * The equipment parser needs no such note: the ability set above carries
 * `usage` flags, and the parser follows them (melee STR, ranged CMB). A
 * world that sets none falls back to its default *test* ability, which is
 * safe, quiet, and wrong wherever fighting is its own stat.
 */
export const D100_HORROR_FULL_RULES: WorldRulesConfig = {
  abilities: { replace: D100_HORROR_ABILITIES },

  mechanics: {
    // M2: the die is a d100 read 00–99, and a check comes in *under* the
    // ability rather than over a difficulty
    rollUnder: { enabled: true, dice: "d100", zeroBased: true },

    // M3: doubles are critical — of whichever kind the check already was —
    // and the top of the die always fails however good the character is
    criticals: {
      successOn: [],
      failureOn: [],
      doubles: true,
      alwaysFail: [[90, 99]],
      damageMultiplier: 2,
      autoSuccess: false,
      autoFailure: false,
    },

    // A check succeeds or it doesn't. `criticalSuccess` sits past the die
    // on purpose, so a critical here is only ever a fact about the roll,
    // never a wide margin
    outcomeThresholds: { criticalSuccess: 101, success: 0, partial: 0 },

    // M9: an attack is an ordinary check on the world's own die, and turn
    // order comes out of a SPD check
    combat: {
      attack: "check",
      defense: "none",
      initiative: "check",
      initiativeAbility: "SPD",
    },

    // M5: stress is a penalty that climbs on failure, never a currency
    stressConfig: {
      model: "penalty",
      startingStress: 2,
      startingMinimum: 2,
      maxStress: 20,
      gainOnFailure: 1,
      overflow: "reduce_ability",
    },

    // M10: none of the Forged-in-the-Dark layer — no position and effect,
    // no stress spends, so no Push and no Flashback
    fitd: {
      positionEffect: false,
      gmMoves: false,
      stressSpends: false,
      clockAutoTick: false,
    },

    // M7: Health first, then Wounds, then a save against dying
    health: {
      model: "health_wounds",
      maxWounds: 2,
      woundDice: "d10",
      defaultDamageType: "blunt",
      deathSaveTestId: "death-save",
      woundTables: WOUND_TABLES,
    },

    // M8: armor is a threshold that breaks, and damage is the weapon alone
    damage: {
      armorBreaks: true,
      addAbility: false,
      subtractArmor: false,
      minimumDamage: 0,
      grazeMultiplier: 0.5,
    },
  },

  // M6: a critical failure sets off a panic check, and the last Wound
  // leaves a character rolling to stay alive
  customTests: {
    tests: [
      {
        id: "panic",
        name: "Panic Check",
        description: "Hold it together, or don't",
        // Rolled over, not under: you hold on by beating your own stress
        triggers: ["critical_failure", "manual"],
        roll: { dice: "d20", difficultyFormula: "{STRESS} + 1" },
        outcomes: {
          success: { description: "Holds — barely" },
          failure: {
            description: "Panics",
            table: { useCheckRoll: true, entries: PANIC_ROWS },
          },
        },
      },
      {
        id: "death-save",
        name: "Death Save",
        description: "At the last Wound, whether the body keeps going",
        triggers: ["manual"],
        roll: { dice: "d100", underAbility: "BODY" },
        outcomes: {
          success: { description: "Still breathing" },
          failure: { description: "Gone" },
        },
      },
    ],
  },
};
