import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  CharacterDetailPanel,
  CharacterDetailPanelCompact,
} from "@/components/game/CharacterDetailPanel";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Helper to create a character with stress
 */
const createCharacterWithStress = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  conditions: string[] = [],
  stress?: { current: number; max: number }
): CharacterSnapshot => ({
  id,
  name,
  hp,
  maxHp,
  conditions,
  isPlayer: true,
  stress,
});

/**
 * CharacterDetailPanel shows detailed character information for the player's sidebar.
 * Used in PlayerView to show the player's own character with HP, stress, and conditions.
 */
const meta: Meta<typeof CharacterDetailPanel> = {
  title: "4 Game/Display/CharacterDetailPanel",
  component: CharacterDetailPanel,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-64 bg-gray-900 p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "compact"],
    },
    isMyTurn: { control: "boolean" },
    showStress: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof CharacterDetailPanel>;

/**
 * Default character panel
 */
export const Default: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Elara the Swift",
      75,
      100,
      [],
      { current: 2, max: 9 }
    ),
    showStress: true,
  },
};

/**
 * Player's turn - shows "YOUR TURN" badge
 */
export const MyTurn: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Theron the Bold",
      85,
      100,
      [],
      { current: 4, max: 9 }
    ),
    isMyTurn: true,
    showStress: true,
  },
};

/**
 * With conditions
 */
export const WithConditions: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Lyra Shadowmend",
      45,
      100,
      ["poisoned", "exhausted"],
      { current: 5, max: 9 }
    ),
    showStress: true,
  },
};

/**
 * Low health and high stress
 */
export const Critical: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Magnus Ironforge",
      12,
      80,
      ["bleeding", "frightened"],
      { current: 8, max: 9 }
    ),
    showStress: true,
  },
};

/**
 * Without stress (for party view)
 */
export const WithoutStress: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Kira Nightwhisper",
      60,
      75,
      ["blessed"]
    ),
    showStress: false,
  },
};

/**
 * Compact variant
 */
export const Compact: Story = {
  args: {
    character: createCharacterWithStress(
      "player-1",
      "Rolen Swiftblade",
      90,
      100,
      [],
      { current: 1, max: 9 }
    ),
    variant: "compact",
    showStress: true,
  },
};

/**
 * Compact using the exported component
 */
export const CompactExported: Story = {
  render: () => (
    <CharacterDetailPanelCompact
      character={createCharacterWithStress(
        "player-1",
        "Serana Duskwalker",
        55,
        75,
        ["hidden"],
        { current: 3, max: 9 }
      )}
      showStress={true}
    />
  ),
};

/**
 * As used in PlayerView sidebar
 */
export const InPlayerViewContext: Story = {
  decorators: [
    (Story) => (
      <div className="w-64 bg-gray-900 border-r border-gray-800 p-3">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <CharacterDetailPanel
      character={createCharacterWithStress(
        "player-1",
        "Aria Moonsinger",
        68,
        85,
        ["inspired"],
        { current: 2, max: 9 }
      )}
      isMyTurn={true}
      showStress={true}
    />
  ),
};

/**
 * Multiple panels comparison (default vs compact)
 */
export const VariantComparison: Story = {
  decorators: [
    (Story) => (
      <div className="flex gap-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <>
      <div className="w-56 bg-gray-900 p-4">
        <div className="text-xs text-gray-400 mb-2">Default</div>
        <CharacterDetailPanel
          character={createCharacterWithStress(
            "player-1",
            "Theron",
            70,
            100,
            ["blessed"],
            { current: 3, max: 9 }
          )}
          showStress={true}
        />
      </div>
      <div className="w-56 bg-gray-900 p-4">
        <div className="text-xs text-gray-400 mb-2">Compact</div>
        <CharacterDetailPanel
          character={createCharacterWithStress(
            "player-1",
            "Theron",
            70,
            100,
            ["blessed"],
            { current: 3, max: 9 }
          )}
          variant="compact"
          showStress={true}
        />
      </div>
    </>
  ),
};
