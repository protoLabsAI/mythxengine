import type { Meta, StoryObj } from "@storybook/react";
import { TestOutcomeCard } from "@/components/game-events/TestOutcomeCard";

const meta: Meta<typeof TestOutcomeCard> = {
  title: "4 Game/Events/TestOutcomeCard",
  component: TestOutcomeCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof TestOutcomeCard>;

export const Success: Story = {
  args: {
    characterName: "Elara the Swift",
    skill: "Stealth",
    outcome: "success",
    margin: 5,
    position: "risky",
    effect: "standard",
    roll: 18,
    target: 13,
  },
};

export const CriticalSuccess: Story = {
  args: {
    characterName: "Theron the Bold",
    skill: "Athletics",
    outcome: "critical_success",
    margin: 12,
    position: "controlled",
    effect: "great",
    roll: 20,
    target: 8,
  },
};

export const PartialSuccess: Story = {
  args: {
    characterName: "Grimrok the Wise",
    skill: "Arcana",
    outcome: "partial",
    margin: -2,
    position: "risky",
    effect: "standard",
    roll: 11,
    target: 13,
    suggestedMoves: ["offer_hard_bargain", "tick_clock"],
  },
};

export const Failure: Story = {
  args: {
    characterName: "Luna Shadowstep",
    skill: "Persuasion",
    outcome: "failure",
    margin: -7,
    position: "desperate",
    effect: "limited",
    roll: 6,
    target: 13,
    suggestedMoves: ["inflict_harm", "use_their_flaw", "turn_move_against_them"],
  },
};

export const CriticalFailure: Story = {
  args: {
    characterName: "Theron the Bold",
    skill: "Acrobatics",
    outcome: "critical_failure",
    margin: -14,
    position: "desperate",
    effect: "standard",
    roll: 1,
    target: 15,
    suggestedMoves: ["inflict_harm"],
  },
};
