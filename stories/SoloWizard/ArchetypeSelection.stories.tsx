import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ArchetypeCard, ArchetypeCardSkeleton } from "../../apps/web/src/components/solo-wizard/ArchetypeSelectionStep";
import type { ArchetypeData } from "../../apps/web/src/components/solo-wizard/types";

/**
 * ArchetypeCard displays a character class/archetype with stats, HP, and features.
 * Used in the solo wizard for class selection.
 */
const meta: Meta<typeof ArchetypeCard> = {
  title: "SoloWizard/ArchetypeSelection",
  component: ArchetypeCard,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ padding: "24px", maxWidth: "400px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ArchetypeCard>;

/**
 * Sample archetype data
 */
const sampleWarrior: ArchetypeData = {
  id: "warrior",
  name: "Warrior",
  tagline: "Master of martial combat",
  description: "A skilled fighter trained in the ways of war.",
  playstyle: "Frontline tank and damage dealer",
  starting: {
    abilities: { STR: 2, AGI: 1, WIT: -1, CON: 2 },
    hp: 14,
    maxHp: 14,
  },
  startingItems: ["Longsword", "Shield", "Chain Mail"],
  features: [
    { id: "feat-1", name: "Battle Cry", description: "Intimidate enemies, granting advantage on next attack" },
    { id: "feat-2", name: "Shield Wall", description: "Reduce incoming damage by 2 when using a shield" },
    { id: "feat-3", name: "Second Wind", description: "Once per day, recover 1d6 + CON HP" },
  ],
};

const sampleMage: ArchetypeData = {
  id: "mage",
  name: "Mage",
  tagline: "Wielder of arcane power",
  description: "A scholar who has unlocked the secrets of magic.",
  playstyle: "Ranged damage and utility spells",
  starting: {
    abilities: { STR: -1, AGI: 0, WIT: 3, CON: 0 },
    hp: 8,
    maxHp: 8,
  },
  startingItems: ["Staff", "Spellbook", "Robes"],
  features: [
    { id: "feat-1", name: "Arcane Bolt", description: "Ranged attack dealing 1d8 magical damage" },
    { id: "feat-2", name: "Mana Shield", description: "Absorb damage equal to WIT modifier" },
  ],
};

const sampleRogue: ArchetypeData = {
  id: "rogue",
  name: "Rogue",
  tagline: "Shadow and steel",
  description: "A cunning operative skilled in stealth and deception.",
  playstyle: "High burst damage from stealth",
  starting: {
    abilities: { STR: 0, AGI: 3, WIT: 1, CON: -1 },
    hp: 10,
    maxHp: 10,
  },
  startingItems: ["Daggers", "Lockpicks", "Leather Armor"],
  features: [
    { id: "feat-1", name: "Sneak Attack", description: "Deal extra 2d6 damage when attacking with advantage" },
    { id: "feat-2", name: "Evasion", description: "Take no damage on successful AGI saves" },
  ],
};

/**
 * Single archetype card
 */
export const SingleCard: Story = {
  args: {
    archetype: sampleWarrior,
    selected: false,
    onClick: () => console.log("Selected Warrior"),
  },
};

/**
 * Selected state
 */
export const Selected: Story = {
  args: {
    archetype: sampleWarrior,
    selected: true,
    onClick: () => console.log("Clicked selected card"),
  },
};

/**
 * Low stats archetype (Mage)
 */
export const LowHPArchetype: Story = {
  args: {
    archetype: sampleMage,
    selected: false,
    onClick: () => console.log("Selected Mage"),
  },
};

/**
 * Card grid showing multiple archetypes
 */
export const CardGrid: Story = {
  render: () => {
    const [selected, setSelected] = React.useState<string | null>(null);

    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "16px", maxWidth: "800px" }}>
        {[sampleWarrior, sampleMage, sampleRogue].map((archetype) => (
          <ArchetypeCard
            key={archetype.id}
            archetype={archetype}
            selected={selected === archetype.id}
            onClick={() => setSelected(archetype.id)}
          />
        ))}
      </div>
    );
  },
};

/**
 * Loading skeleton state
 */
export const Loading: Story = {
  render: () => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "16px", maxWidth: "800px" }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <ArchetypeCardSkeleton key={i} />
      ))}
    </div>
  ),
};
