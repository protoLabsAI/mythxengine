import React from "react";
import type { CharacterSnapshot, CombatSnapshot, TimeSnapshot, CombatantSnapshot } from "@rpg-mcp/types";
import type { Clock } from "../../apps/web/src/contexts/GameStateContext";

// Re-export Clock type for use in story files
export type { Clock };

/**
 * Mock data for View stories
 */

// Helper to create character snapshots
export const createCharacter = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  isPlayer: boolean,
  conditions: string[] = []
): CharacterSnapshot => ({
  id,
  name,
  hp,
  maxHp,
  conditions,
  isPlayer,
});

// Helper to create combatant snapshots
export const createCombatant = (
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

// Helper to create clocks
export const createClock = (
  id: string,
  name: string,
  segments: number,
  filled: number,
  type: "countdown" | "progress"
): Clock => ({
  id,
  name,
  segments,
  filled,
  type,
});

// ============ Mock Data ============

export const mockParty: CharacterSnapshot[] = [
  createCharacter("p1", "Elara the Swift", 65, 80, true, ["hasted"]),
  createCharacter("p2", "Theron the Bold", 80, 100, true, ["blessed"]),
  createCharacter("p3", "Grimrok the Wise", 40, 50, true, ["concentrating"]),
  createCharacter("p4", "Luna Shadowstep", 55, 70, true, ["invisible"]),
];

export const mockEnemies: CharacterSnapshot[] = [
  createCharacter("e1", "Orc Warlord", 85, 100, false, ["empowered"]),
  createCharacter("e2", "Orc Shaman", 40, 50, false),
  createCharacter("e3", "Orc Berserker", 60, 80, false),
  createCharacter("e4", "Orc Grunt", 0, 30, false), // Dead
];

export const mockNPCs: CharacterSnapshot[] = [
  createCharacter("n1", "Tavern Keeper Brynn", 30, 30, false),
  createCharacter("n2", "Sage Morrigan", 25, 25, false, ["protected"]),
  createCharacter("n3", "Captain of the Guard", 50, 50, false),
];

export const mockCombat: CombatSnapshot = {
  active: true,
  round: 3,
  currentTurnId: "p2",
  combatants: [
    createCombatant("p1", "Elara the Swift", 65, 80, 18, false),
    createCombatant("e1", "Orc Warlord", 85, 100, 16, true),
    createCombatant("p2", "Theron the Bold", 80, 100, 14, false),
    createCombatant("e2", "Orc Shaman", 40, 50, 12, true),
    createCombatant("p3", "Grimrok the Wise", 40, 50, 10, false),
    createCombatant("e3", "Orc Berserker", 60, 80, 8, true),
  ],
};

export const mockCombatInactive: CombatSnapshot = {
  active: false,
  round: 0,
  currentTurnId: null,
  combatants: [],
};

export const mockTime: TimeSnapshot = {
  day: 3,
  hour: 14,
  minute: 30,
  formatted: "Day 3, 14:30",
};

export const mockTimeEvening: TimeSnapshot = {
  day: 5,
  hour: 20,
  minute: 45,
  formatted: "Day 5, 20:45",
};

export const mockTimeNight: TimeSnapshot = {
  day: 7,
  hour: 2,
  minute: 15,
  formatted: "Day 7, 02:15",
};

export const mockClocks: Clock[] = [
  createClock("c1", "Ritual Countdown", 8, 5, "countdown"),
  createClock("c2", "Guards Alert", 4, 2, "countdown"),
  createClock("c3", "Gather Evidence", 6, 4, "progress"),
];

export const mockClocksComplete: Clock[] = [
  createClock("c1", "Ritual Complete", 8, 8, "countdown"),
  createClock("c2", "Evidence Gathered", 6, 6, "progress"),
];

// ============ Mock Chat Component ============

export const MockChat = ({ readonly = false }: { readonly?: boolean }) => (
  <div className="h-full flex flex-col bg-gray-800/50 rounded-lg border border-gray-700">
    <div className="flex-1 p-4 space-y-3 overflow-auto">
      <div className="text-sm">
        <span className="text-blue-400 font-medium">GM:</span>
        <span className="text-gray-300 ml-2">
          You enter the ancient ruins. Torchlight flickers against weathered stone walls.
        </span>
      </div>
      <div className="text-sm">
        <span className="text-green-400 font-medium">Elara:</span>
        <span className="text-gray-300 ml-2">
          I scout ahead, staying in the shadows.
        </span>
      </div>
      <div className="text-sm">
        <span className="text-blue-400 font-medium">GM:</span>
        <span className="text-gray-300 ml-2">
          Roll Stealth to move unseen.
        </span>
      </div>
      <div className="text-sm text-amber-400 bg-amber-500/10 p-2 rounded">
        🎲 Elara rolls Stealth: 18 vs DC 15 - Success!
      </div>
      <div className="text-sm">
        <span className="text-blue-400 font-medium">GM:</span>
        <span className="text-gray-300 ml-2">
          You slip past the first chamber undetected. Ahead, you hear guttural voices...
        </span>
      </div>
    </div>

    {!readonly && (
      <div className="p-3 border-t border-gray-700">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Type a message..."
            className="flex-1 px-3 py-2 bg-gray-900 border border-gray-600 rounded text-sm text-gray-200 placeholder-gray-500"
          />
          <button type="button" className="px-4 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700">
            Send
          </button>
        </div>
      </div>
    )}
  </div>
);

// ============ View Container ============

export const ViewContainer = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <div className="min-h-screen bg-gray-900">
    <div className="p-2 bg-gray-800 border-b border-gray-700">
      <span className="text-xs text-gray-400">{title}</span>
    </div>
    {children}
  </div>
);
