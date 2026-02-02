import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  CombatStatus,
  CombatStatusCompact,
} from "../../apps/web/src/components/game/CombatStatus";
import type { CombatSnapshot, CombatantSnapshot } from "@rpg-mcp/types";

/**
 * CombatStatus shows combat tracker with initiative order and turn indicator.
 * Uses combatVariants for turn change animations.
 */
const meta: Meta<typeof CombatStatus> = {
  title: "Game/CombatStatus",
  component: CombatStatus,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof CombatStatus>;

// Helper to create combatant snapshots
const createCombatant = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  initiative: number,
  isEnemy: boolean
): CombatantSnapshot => ({
  id,
  name,
  hp,
  maxHp,
  initiative,
  isEnemy,
});

// Helper to create combat snapshot
const createCombat = (
  combatants: CombatantSnapshot[],
  round: number = 1,
  currentTurnId: string | null = null,
  active: boolean = true
): CombatSnapshot => ({
  active,
  round,
  currentTurnId,
  combatants,
});

/**
 * Default combat tracker
 */
export const Default: Story = {
  args: {
    combat: createCombat(
      [
        createCombatant("1", "Elara", 80, 80, 18, false),
        createCombatant("2", "Goblin Chief", 45, 55, 15, true),
        createCombatant("3", "Theron", 75, 100, 12, false),
        createCombatant("4", "Goblin Archer", 15, 20, 10, true),
      ],
      1,
      "1"
    ),
    variant: "default",
  },
};

/**
 * Active combat with turn indicator
 */
export const ActiveCombat: Story = {
  args: {
    combat: createCombat(
      [
        createCombatant("1", "Elara the Swift", 80, 80, 18, false),
        createCombatant("2", "Orc Warlord", 85, 100, 15, true),
        createCombatant("3", "Theron the Bold", 65, 100, 12, false),
        createCombatant("4", "Orc Berserker", 45, 60, 10, true),
        createCombatant("5", "Grimrok the Wise", 40, 40, 8, false),
      ],
      2,
      "2" // Orc Warlord's turn
    ),
  },
};

/**
 * Combat with wounded combatants
 */
export const WoundedCombatants: Story = {
  args: {
    combat: createCombat(
      [
        createCombatant("1", "Elara", 25, 80, 18, false), // Low HP
        createCombatant("2", "Goblin Chief", 45, 55, 15, true),
        createCombatant("3", "Theron", 10, 100, 12, false), // Critical
        createCombatant("4", "Goblin Archer", 0, 20, 10, true), // Dead
      ],
      3,
      "1"
    ),
  },
};

/**
 * No active combat
 */
export const NoCombat: Story = {
  args: {
    combat: createCombat([], 0, null, false),
  },
};

/**
 * Combat variants
 */
export const Variants: Story = {
  render: () => {
    const combat = createCombat(
      [
        createCombatant("1", "Elara", 80, 80, 18, false),
        createCombatant("2", "Goblin", 15, 20, 12, true),
        createCombatant("3", "Theron", 75, 100, 10, false),
      ],
      1,
      "1"
    );

    return (
      <div className="space-y-6">
        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <CombatStatus combat={combat} variant="default" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <CombatStatus combat={combat} variant="compact" />
        </div>
      </div>
    );
  },
};

/**
 * Interactive turn advancement
 */
export const InteractiveTurns: Story = {
  render: () => {
    const combatants = [
      createCombatant("1", "Elara (Init: 18)", 80, 80, 18, false),
      createCombatant("2", "Orc Warlord (Init: 15)", 85, 100, 15, true),
      createCombatant("3", "Theron (Init: 12)", 65, 100, 12, false),
      createCombatant("4", "Orc Grunt (Init: 8)", 30, 40, 8, true),
    ];

    const [round, setRound] = useState(1);
    const [turnIndex, setTurnIndex] = useState(0);

    const sortedCombatants = [...combatants].sort(
      (a, b) => b.initiative - a.initiative
    );
    const currentTurnId = sortedCombatants[turnIndex].id;

    const nextTurn = () => {
      if (turnIndex >= sortedCombatants.length - 1) {
        setTurnIndex(0);
        setRound((r) => r + 1);
      } else {
        setTurnIndex((i) => i + 1);
      }
    };

    const reset = () => {
      setRound(1);
      setTurnIndex(0);
    };

    return (
      <div className="w-80">
        <CombatStatus
          combat={createCombat(combatants, round, currentTurnId)}
        />

        <div className="flex gap-2 mt-3">
          <button type="button"
            onClick={nextTurn}
            className="flex-1 px-3 py-2 text-sm bg-amber-600 text-white rounded hover:bg-amber-700"
          >
            Next Turn
          </button>
          <button type="button"
            onClick={reset}
            className="px-3 py-2 text-sm bg-gray-600 text-white rounded hover:bg-gray-700"
          >
            Reset
          </button>
        </div>
      </div>
    );
  },
};

/**
 * Selectable combatants
 */
export const SelectableCombatants: Story = {
  render: () => {
    const [selectedId, setSelectedId] = useState<string | undefined>();

    const combat = createCombat(
      [
        createCombatant("1", "Elara", 80, 80, 18, false),
        createCombatant("2", "Goblin Chief", 45, 55, 15, true),
        createCombatant("3", "Theron", 75, 100, 12, false),
        createCombatant("4", "Goblin Archer", 15, 20, 10, true),
      ],
      1,
      "1"
    );

    return (
      <div className="w-80">
        <CombatStatus
          combat={combat}
          selectedId={selectedId}
          onCombatantClick={(c) => setSelectedId(c.id)}
        />
        <div className="text-xs text-gray-400 mt-2">
          Selected: {selectedId ? combat.combatants.find((c) => c.id === selectedId)?.name : "none"}
        </div>
      </div>
    );
  },
};

/**
 * Large battle with many combatants
 */
export const LargeBattle: Story = {
  args: {
    combat: createCombat(
      [
        createCombatant("p1", "Elara", 80, 80, 20, false),
        createCombatant("e1", "Orc Warlord", 120, 150, 18, true),
        createCombatant("p2", "Theron", 100, 100, 16, false),
        createCombatant("e2", "Orc Shaman", 45, 60, 15, true),
        createCombatant("p3", "Grimrok", 50, 50, 14, false),
        createCombatant("e3", "Orc Berserker", 0, 80, 12, true), // Dead
        createCombatant("p4", "Luna", 60, 70, 11, false),
        createCombatant("e4", "Orc Grunt 1", 30, 40, 10, true),
        createCombatant("e5", "Orc Grunt 2", 25, 40, 8, true),
        createCombatant("e6", "Orc Grunt 3", 40, 40, 6, true),
      ],
      4,
      "p2"
    ),
  },
};

// ============ Compact Display Stories ============

/**
 * Compact combat status
 */
export const CompactStatus: Story = {
  render: () => {
    const combat = createCombat(
      [
        createCombatant("1", "Elara", 80, 80, 18, false),
        createCombatant("2", "Goblin", 15, 20, 12, true),
      ],
      3,
      "1"
    );

    return (
      <div className="space-y-4">
        <h3 className="text-sm text-gray-400">Compact Combat Status</h3>
        <CombatStatusCompact combat={combat} />
        <p className="text-xs text-gray-500">
          Minimal display for headers or status bars
        </p>
      </div>
    );
  },
};

/**
 * Multi-party combat
 */
export const MultiPartyCombat: Story = {
  render: () => {
    const combat = createCombat(
      [
        // Party 1 (Blue team)
        createCombatant("b1", "Blue Knight", 80, 100, 18, false),
        createCombatant("b2", "Blue Mage", 40, 50, 14, false),
        // Party 2 (Red team)
        createCombatant("r1", "Red Assassin", 60, 70, 20, true),
        createCombatant("r2", "Red Berserker", 90, 120, 12, true),
        // Neutral
        createCombatant("n1", "Dragon", 200, 200, 16, true),
      ],
      1,
      "r1"
    );

    return (
      <div className="w-80">
        <div className="text-xs text-gray-400 mb-2">Multi-Faction Battle</div>
        <CombatStatus combat={combat} />
      </div>
    );
  },
};

/**
 * Combat tracker in GM panel context
 */
export const GMPanelContext: Story = {
  render: () => {
    const combat = createCombat(
      [
        createCombatant("1", "Elara the Swift", 80, 80, 18, false),
        createCombatant("2", "Orc Warlord", 85, 100, 15, true),
        createCombatant("3", "Theron the Bold", 35, 100, 12, false),
        createCombatant("4", "Orc Grunt", 0, 40, 8, true),
      ],
      3,
      "3"
    );

    return (
      <div className="p-4 bg-gray-900 rounded-lg w-96">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-medium text-gray-200">Combat Tracker</h2>
          <div className="flex gap-2">
            <button type="button" className="px-2 py-1 text-xs bg-green-600 text-white rounded">
              Start
            </button>
            <button type="button" className="px-2 py-1 text-xs bg-red-600 text-white rounded">
              End
            </button>
          </div>
        </div>

        <CombatStatus combat={combat} />

        <div className="mt-4 pt-4 border-t border-gray-700">
          <div className="flex gap-2">
            <button type="button" className="flex-1 px-3 py-2 text-sm bg-amber-600 text-white rounded">
              Next Turn
            </button>
            <button type="button" className="px-3 py-2 text-sm bg-blue-600 text-white rounded">
              Add Combatant
            </button>
          </div>
        </div>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Combat tracker as it might appear in a GM control panel.",
      },
    },
  },
};

/**
 * Player view (limited info)
 */
export const PlayerView: Story = {
  render: () => {
    // In player view, enemy HP might be hidden or shown as categories
    const combat = createCombat(
      [
        createCombatant("1", "You (Elara)", 80, 80, 18, false),
        createCombatant("2", "Mysterious Figure", 50, 100, 15, true), // Enemy with hidden HP
        createCombatant("3", "Theron", 75, 100, 12, false),
        createCombatant("4", "Dark Cultist", 20, 40, 10, true),
      ],
      2,
      "1"
    );

    return (
      <div className="w-72">
        <div className="text-xs text-gray-400 mb-2">Player Combat View</div>
        <CombatStatus combat={combat} />
      </div>
    );
  },
};
