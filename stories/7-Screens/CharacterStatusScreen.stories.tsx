import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { CharacterStatusScreen } from "@/components/screens/CharacterStatusScreen";
import type { CharacterSnapshot } from "@rpg-mcp/types";

/**
 * Sample character data
 */
const createCharacter = (
  id: string,
  name: string,
  hp: number,
  maxHp: number,
  className?: string,
  level?: number,
  conditions: string[] = []
): CharacterSnapshot => ({
  id,
  name,
  hp,
  maxHp,
  conditions,
  isPlayer: true,
  class: className,
  level,
  stress: {
    current: 3,
    max: 9,
    traumas: [],
  },
});

const heroCharacter = createCharacter(
  "hero-1",
  "Theron the Bold",
  75,
  100,
  "Fighter",
  5,
  ["blessed", "inspired"]
);

const woundedCharacter = createCharacter(
  "hero-2",
  "Elara the Swift",
  23,
  80,
  "Rogue",
  4,
  ["poisoned", "exhausted"]
);

const sampleAbilities = {
  STR: 16,
  DEX: 14,
  CON: 15,
  INT: 10,
  WIS: 12,
  CHA: 13,
};

const sampleSkills = [
  { name: "Athletics", rank: 4, modifier: 3 },
  { name: "Stealth", rank: 2, modifier: 2 },
  { name: "Perception", rank: 3, modifier: 1 },
  { name: "Intimidation", rank: 3, modifier: 2 },
  { name: "Survival", rank: 2, modifier: 1 },
  { name: "History", rank: 1 },
];

const sampleEquipmentSummary = [
  "Steel Longsword (+5 Attack)",
  "Tower Shield (+3 AC)",
  "Plate Mail Armor (AC 18)",
  "Ring of Protection (+1 Saves)",
];

const sampleBackstory = `Born in the mountain village of Stonehaven, Theron was raised by his blacksmith father after his mother perished defending the village from raiders.

From a young age, Theron showed exceptional strength and an unwavering sense of justice. He trained with the village guard and eventually joined the Order of the Silver Shield, a knightly order dedicated to protecting the innocent.

After his father's forge was destroyed by the Dragon Cult, Theron vowed to hunt down the cultists responsible and bring them to justice. His journey has taken him far from home, but his resolve has never wavered.`;

const meta: Meta<typeof CharacterStatusScreen> = {
  title: "7 Screens/CharacterStatusScreen",
  component: CharacterStatusScreen,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-screen p-4 bg-[var(--background)]">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof CharacterStatusScreen>;

/**
 * Default character status
 */
export const Default: Story = {
  args: {
    character: heroCharacter,
    abilities: sampleAbilities,
    skills: sampleSkills,
    equipmentSummary: sampleEquipmentSummary,
    backstory: sampleBackstory,
  },
};

/**
 * Stats tab view
 */
export const StatsTab: Story = {
  args: {
    character: heroCharacter,
    abilities: sampleAbilities,
    skills: sampleSkills,
    activeTab: "stats",
  },
};

/**
 * Equipment tab view
 */
export const EquipmentTab: Story = {
  args: {
    character: heroCharacter,
    abilities: sampleAbilities,
    equipmentSummary: sampleEquipmentSummary,
    activeTab: "equipment",
  },
};

/**
 * Skills tab view
 */
export const SkillsTab: Story = {
  args: {
    character: heroCharacter,
    abilities: sampleAbilities,
    skills: sampleSkills,
    activeTab: "skills",
  },
};

/**
 * Background tab view
 */
export const BackgroundTab: Story = {
  args: {
    character: heroCharacter,
    abilities: sampleAbilities,
    backstory: sampleBackstory,
    activeTab: "background",
  },
};

/**
 * Wounded character
 */
export const WoundedCharacter: Story = {
  args: {
    character: woundedCharacter,
    abilities: {
      STR: 10,
      DEX: 18,
      CON: 12,
      INT: 14,
      WIS: 13,
      CHA: 11,
    },
    skills: [
      { name: "Stealth", rank: 5, modifier: 4 },
      { name: "Acrobatics", rank: 4, modifier: 4 },
      { name: "Sleight of Hand", rank: 3, modifier: 4 },
      { name: "Deception", rank: 2, modifier: 1 },
    ],
    equipmentSummary: [
      "Shadow Daggers (+4 Attack)",
      "Leather Armor (AC 13)",
      "Cloak of Elvenkind (+5 Stealth)",
    ],
    backstory: "A former street urchin who learned to survive in the city's underworld...",
  },
};

/**
 * Interactive tab switching
 */
export const InteractiveTabs: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("stats");

    return (
      <CharacterStatusScreen
        character={heroCharacter}
        abilities={sampleAbilities}
        skills={sampleSkills}
        equipmentSummary={sampleEquipmentSummary}
        backstory={sampleBackstory}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onBack={() => console.log("Back pressed")}
      />
    );
  },
};

/**
 * Minimal data (empty tabs)
 */
export const MinimalData: Story = {
  args: {
    character: createCharacter("min-1", "New Adventurer", 20, 20, "Commoner", 1),
    abilities: {},
    skills: [],
    equipmentSummary: [],
  },
};

/**
 * Character with stress
 */
export const WithStress: Story = {
  args: {
    character: {
      ...heroCharacter,
      stress: {
        current: 7,
        max: 9,
        traumas: ["Haunted"],
      },
    },
    abilities: sampleAbilities,
    skills: sampleSkills,
    equipmentSummary: sampleEquipmentSummary,
  },
};
