import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  CharacterCard,
  CharacterCardList,
} from "../../apps/web/src/components/game/CharacterCard";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * CharacterCard displays character info with HP bar and conditions.
 * Uses PixelCard for hover/select animations.
 */
const meta: Meta<typeof CharacterCard> = {
  title: "Game/CharacterCard",
  component: CharacterCard,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact", "mini"],
    },
    isCurrentTurn: {
      control: "boolean",
    },
    isSelected: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof CharacterCard>;

// Helper to create character snapshots
const createCharacter = (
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

/**
 * Default character card
 */
export const Default: Story = {
  args: {
    character: createCharacter("1", "Theron the Bold", 75, 100, true, ["blessed"]),
    variant: "default",
    isCurrentTurn: false,
    isSelected: false,
  },
};

/**
 * Player character card
 */
export const PlayerCharacter: Story = {
  args: {
    character: createCharacter("1", "Elara the Swift", 85, 100, true, ["hasted"]),
    variant: "default",
  },
};

/**
 * NPC character card
 */
export const NPCCharacter: Story = {
  args: {
    character: createCharacter("2", "Goblin Scout", 25, 30, false),
    variant: "default",
  },
};

/**
 * Card variants (default, compact, mini)
 */
export const Variants: Story = {
  render: () => {
    const character = createCharacter("1", "Theron", 65, 100, true, ["blessed"]);

    return (
      <div className="space-y-4">
        <div>
          <div className="text-xs text-gray-400 mb-2">Default</div>
          <CharacterCard character={character} variant="default" />
        </div>
        <div>
          <div className="text-xs text-gray-400 mb-2">Compact</div>
          <CharacterCard character={character} variant="compact" />
        </div>
        <div className="w-48">
          <div className="text-xs text-gray-400 mb-2">Mini</div>
          <CharacterCard character={character} variant="mini" />
        </div>
      </div>
    );
  },
};

/**
 * Character with current turn indicator
 */
export const CurrentTurn: Story = {
  args: {
    character: createCharacter("1", "Theron the Bold", 75, 100, true),
    isCurrentTurn: true,
    variant: "default",
  },
  parameters: {
    docs: {
      description: {
        story: "Yellow ring indicates the character has the current turn in combat.",
      },
    },
  },
};

/**
 * Selected character
 */
export const Selected: Story = {
  args: {
    character: createCharacter("1", "Elara the Swift", 85, 100, true, ["invisible"]),
    isSelected: true,
    variant: "default",
  },
};

/**
 * Character with multiple conditions
 */
export const WithConditions: Story = {
  args: {
    character: createCharacter("1", "Wounded Warrior", 35, 100, true, [
      "poisoned",
      "frightened",
      "prone",
    ]),
    variant: "default",
  },
};

/**
 * Low HP character
 */
export const LowHP: Story = {
  args: {
    character: createCharacter("1", "Barely Standing", 12, 100, true, ["exhausted"]),
    variant: "default",
  },
};

/**
 * Dead character
 */
export const Dead: Story = {
  args: {
    character: createCharacter("1", "Fallen Hero", 0, 100, true, ["unconscious"]),
    variant: "default",
  },
  parameters: {
    docs: {
      description: {
        story: "Dead characters (HP ≤ 0) are shown with reduced opacity and grayscale.",
      },
    },
  },
};

/**
 * Clickable character card
 */
export const Clickable: Story = {
  render: () => {
    const [selected, setSelected] = useState<string | null>(null);
    const character = createCharacter("1", "Theron", 75, 100, true, ["blessed"]);

    return (
      <div className="space-y-4">
        <CharacterCard
          character={character}
          isSelected={selected === character.id}
          onClick={() => setSelected(selected === character.id ? null : character.id)}
        />
        <div className="text-xs text-gray-400">
          {selected ? "Selected!" : "Click to select"}
        </div>
      </div>
    );
  },
};

/**
 * Party of player characters
 */
export const PartyDisplay: Story = {
  render: () => {
    const party: CharacterSnapshot[] = [
      createCharacter("1", "Theron the Bold", 75, 100, true, ["blessed"]),
      createCharacter("2", "Elara the Swift", 45, 80, true, ["hasted", "poisoned"]),
      createCharacter("3", "Grimrok the Wise", 60, 60, true),
      createCharacter("4", "Luna Shadowstep", 35, 70, true, ["invisible"]),
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm font-medium text-gray-200 mb-3">Party</h3>
        <div className="space-y-2">
          {party.map((char) => (
            <CharacterCard key={char.id} character={char} variant="compact" />
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Enemy group
 */
export const EnemyGroup: Story = {
  render: () => {
    const enemies: CharacterSnapshot[] = [
      createCharacter("e1", "Goblin Chief", 45, 55, false, ["empowered"]),
      createCharacter("e2", "Goblin Archer", 15, 20, false),
      createCharacter("e3", "Goblin Shaman", 25, 30, false, ["concentrating"]),
      createCharacter("e4", "Goblin Warrior", 0, 20, false), // Dead
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm font-medium text-red-400 mb-3">Enemies</h3>
        <div className="space-y-2">
          {enemies.map((char) => (
            <CharacterCard key={char.id} character={char} variant="compact" />
          ))}
        </div>
      </div>
    );
  },
};

// ============ CharacterCardList Stories ============

/**
 * CharacterCardList component
 */
export const CharacterListDefault: Story = {
  render: () => {
    const characters: CharacterSnapshot[] = [
      createCharacter("1", "Theron the Bold", 75, 100, true, ["blessed"]),
      createCharacter("2", "Elara the Swift", 85, 80, true, ["hasted"]),
      createCharacter("3", "Goblin Scout", 12, 20, false),
    ];

    return (
      <div className="w-72">
        <CharacterCardList
          characters={characters}
          currentTurnId="2"
        />
      </div>
    );
  },
};

/**
 * Selectable character list
 */
export const SelectableList: Story = {
  render: () => {
    const [selectedId, setSelectedId] = useState<string | undefined>("1");
    const characters: CharacterSnapshot[] = [
      createCharacter("1", "Theron the Bold", 75, 100, true, ["blessed"]),
      createCharacter("2", "Elara the Swift", 85, 80, true),
      createCharacter("3", "Grimrok the Wise", 60, 60, true),
    ];

    return (
      <div className="w-72">
        <CharacterCardList
          characters={characters}
          selectedId={selectedId}
          onCharacterClick={(char) => setSelectedId(char.id)}
        />
        <div className="text-xs text-gray-400 mt-2">
          Selected: {characters.find((c) => c.id === selectedId)?.name || "none"}
        </div>
      </div>
    );
  },
};

/**
 * Combat tracker with character cards
 */
export const CombatTracker: Story = {
  render: () => {
    const [currentTurn, setCurrentTurn] = useState("1");
    const characters: CharacterSnapshot[] = [
      createCharacter("1", "Elara (Init: 18)", 85, 80, true, ["hasted"]),
      createCharacter("2", "Goblin Chief (Init: 15)", 45, 55, false),
      createCharacter("3", "Theron (Init: 12)", 75, 100, true),
      createCharacter("4", "Goblin Archer (Init: 10)", 15, 20, false),
    ];

    const nextTurn = () => {
      const currentIndex = characters.findIndex((c) => c.id === currentTurn);
      const nextIndex = (currentIndex + 1) % characters.length;
      setCurrentTurn(characters[nextIndex].id);
    };

    return (
      <div className="p-4 bg-gray-800 rounded-lg w-80">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-gray-200">Initiative Order</h3>
          <span className="text-xs bg-red-500/20 text-red-400 px-2 py-0.5 rounded">
            Round 1
          </span>
        </div>

        <CharacterCardList
          characters={characters}
          currentTurnId={currentTurn}
          variant="compact"
        />

        <button
          onClick={nextTurn}
          className="w-full mt-3 px-3 py-2 text-sm bg-amber-600 text-white rounded hover:bg-amber-700"
        >
          Next Turn
        </button>
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Example combat tracker showing turn order with character cards.",
      },
    },
  },
};

/**
 * Empty state
 */
export const EmptyList: Story = {
  render: () => (
    <div className="w-72">
      <CharacterCardList characters={[]} />
    </div>
  ),
};

/**
 * Mini cards in a horizontal layout
 */
export const MiniHorizontal: Story = {
  render: () => {
    const characters: CharacterSnapshot[] = [
      createCharacter("1", "Theron", 75, 100, true),
      createCharacter("2", "Elara", 85, 80, true),
      createCharacter("3", "Grimrok", 60, 60, true),
      createCharacter("4", "Luna", 35, 70, true),
    ];

    return (
      <div className="p-4 bg-gray-800 rounded-lg">
        <h3 className="text-sm text-gray-400 mb-2">Party Status</h3>
        <div className="flex gap-2">
          {characters.map((char) => (
            <div key={char.id} className="w-32">
              <CharacterCard character={char} variant="mini" />
            </div>
          ))}
        </div>
      </div>
    );
  },
};

/**
 * Full character panel
 */
export const FullCharacterPanel: Story = {
  render: () => {
    const [selected, setSelected] = useState<CharacterSnapshot | null>(null);

    const party: CharacterSnapshot[] = [
      createCharacter("1", "Theron the Bold", 75, 100, true, ["blessed", "protected"]),
      createCharacter("2", "Elara the Swift", 45, 80, true, ["hasted", "poisoned"]),
      createCharacter("3", "Grimrok the Wise", 60, 60, true, ["concentrating"]),
    ];

    const enemies: CharacterSnapshot[] = [
      createCharacter("e1", "Goblin Chief", 45, 55, false, ["empowered"]),
      createCharacter("e2", "Goblin Archer", 0, 20, false),
    ];

    return (
      <div className="flex gap-4">
        <div className="p-4 bg-gray-800 rounded-lg w-72">
          <h3 className="text-sm font-medium text-blue-400 mb-3">Party</h3>
          <CharacterCardList
            characters={party}
            selectedId={selected?.id}
            currentTurnId="1"
            variant="compact"
            onCharacterClick={setSelected}
          />
        </div>

        <div className="p-4 bg-gray-800 rounded-lg w-72">
          <h3 className="text-sm font-medium text-red-400 mb-3">Enemies</h3>
          <CharacterCardList
            characters={enemies}
            selectedId={selected?.id}
            variant="compact"
            onCharacterClick={setSelected}
          />
        </div>

        {selected && (
          <div className="p-4 bg-gray-900 rounded-lg w-56">
            <h3 className="text-sm font-medium text-gray-200 mb-2">Selected</h3>
            <CharacterCard character={selected} variant="default" />
          </div>
        )}
      </div>
    );
  },
  parameters: {
    docs: {
      description: {
        story: "Full combat panel with party, enemies, and selection detail.",
      },
    },
  },
};
