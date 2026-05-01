import type { Meta, StoryObj } from "@storybook/react";
import { SituationPanel } from "@/components/game/SituationPanel";
import { createCombatant, createClock, type Clock } from "../../8-Views/_decorators";
import type { CombatSnapshot } from "@mythxengine/types";

const mockCombat: CombatSnapshot = {
  active: true,
  round: 3,
  currentTurnId: "p1",
  combatants: [
    createCombatant("p1", "Elara", 65, 80, 18, false),
    createCombatant("e1", "Orc Chief", 85, 100, 16, true),
    createCombatant("p2", "Theron", 80, 100, 14, false),
  ],
};

const mockClocks: Clock[] = [
  createClock("c1", "Ritual Countdown", 8, 5, "countdown"),
  createClock("c2", "Gather Evidence", 6, 4, "progress"),
];

const meta: Meta<typeof SituationPanel> = {
  title: "4 Game/Situation/SituationPanel",
  component: SituationPanel,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof SituationPanel>;

export const Default: Story = {
  args: {
    combat: null,
    clocks: mockClocks,
    sceneSummary: "The party has infiltrated the cult's hideout in the abandoned temple.",
    location: "Temple of the Fallen Star",
  },
};

export const InCombat: Story = {
  args: {
    combat: mockCombat,
    clocks: mockClocks,
    sceneSummary: "Battle rages in the temple's inner sanctum.",
    location: "Inner Sanctum",
  },
};

export const Compact: Story = {
  args: {
    combat: mockCombat,
    clocks: mockClocks,
    sceneSummary: "Battle rages!",
    location: "Inner Sanctum",
    variant: "compact",
  },
};

export const NoCombatNoClocks: Story = {
  args: {
    combat: null,
    clocks: [],
    sceneSummary: "A peaceful night at the tavern.",
    location: "The Rusty Dragon Inn",
  },
};

export const ClocksOnly: Story = {
  args: {
    combat: null,
    clocks: [
      createClock("c1", "Storm Approaching", 4, 3, "countdown"),
      createClock("c2", "Build Raft", 6, 2, "progress"),
      createClock("c3", "Supplies Running Low", 8, 6, "countdown"),
    ],
    location: "Shipwreck Beach",
  },
};
