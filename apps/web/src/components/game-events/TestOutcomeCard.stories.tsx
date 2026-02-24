import type { Meta, StoryObj } from "@storybook/react";
import { TestOutcomeCard } from "./TestOutcomeCard";

const meta: Meta<typeof TestOutcomeCard> = {
  title: "Game Events/TestOutcomeCard",
  component: TestOutcomeCard,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 400 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof TestOutcomeCard>;

export const CriticalSuccess: Story = {
  args: {
    characterName: "Thorne Ashwood",
    skill: "Athletics",
    outcome: "critical_success",
    margin: 12,
    position: "risky",
    effect: "great",
    roll: 19,
    expression: "1d20+5",
    difficulty: 12,
    status: "complete",
  },
};

export const Success: Story = {
  args: {
    characterName: "Lyra Moonwhisper",
    skill: "Persuasion",
    outcome: "success",
    margin: 3,
    position: "controlled",
    effect: "standard",
    roll: 15,
    expression: "1d20+4",
    difficulty: 12,
    status: "complete",
  },
};

export const Partial: Story = {
  args: {
    characterName: "Grimjaw",
    skill: "Stealth",
    outcome: "partial",
    margin: -2,
    position: "risky",
    effect: "limited",
    suggestedMoves: ["offer_hard_bargain", "tick_clock"],
    roll: 8,
    expression: "1d20+2",
    difficulty: 12,
    status: "complete",
  },
};

export const Failure: Story = {
  args: {
    characterName: "Sera Brightblade",
    skill: "Arcana",
    outcome: "failure",
    margin: -6,
    position: "desperate",
    effect: "standard",
    suggestedMoves: ["inflict_harm", "use_their_flaw"],
    roll: 4,
    expression: "1d20+1",
    difficulty: 14,
    status: "complete",
  },
};

export const CriticalFailure: Story = {
  args: {
    characterName: "Pip Fumblefingers",
    skill: "Lockpicking",
    outcome: "critical_failure",
    margin: -11,
    position: "desperate",
    effect: "limited",
    suggestedMoves: ["turn_move_against_them", "inflict_harm"],
    roll: 1,
    expression: "1d20+2",
    difficulty: 14,
    status: "complete",
  },
};

export const GMView: Story = {
  args: {
    characterName: "Thorne Ashwood",
    skill: "Perception",
    outcome: "partial",
    margin: -1,
    position: "controlled",
    effect: "standard",
    suggestedMoves: ["reveal_unwelcome_truth"],
    roll: 11,
    expression: "1d20+3",
    difficulty: 15,
    isGM: true,
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    characterName: "Thorne Ashwood",
    skill: "Athletics",
    outcome: "success",
    margin: 0,
    roll: 0,
    expression: "1d20+5",
    difficulty: 12,
    status: "executing",
  },
};
