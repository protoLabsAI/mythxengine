import type { Meta, StoryObj } from "@storybook/react";
import { OutcomeDisplay, OutcomeDisplayInline } from "./OutcomeDisplay";
import type { TestOutcome } from "./OutcomeDisplay";

const meta: Meta<typeof OutcomeDisplay> = {
  title: "Game/OutcomeDisplay",
  component: OutcomeDisplay,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 380 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof OutcomeDisplay>;

const critSuccess: TestOutcome = {
  outcome: "critical_success",
  roll: { expression: "1d20+5", rolls: [20], total: 25 },
  difficulty: 15,
  margin: 10,
  position: "risky",
  effectLevel: "great",
  skill: "Athletics",
  characterName: "Thorne Ashwood",
};

const partial: TestOutcome = {
  outcome: "partial",
  roll: { expression: "1d20+3", rolls: [9], total: 12 },
  difficulty: 14,
  margin: -2,
  position: "risky",
  effectLevel: "standard",
  skill: "Stealth",
  characterName: "Lyra Moonwhisper",
  suggestedMoves: ["offer_hard_bargain", "tick_clock"],
};

const failure: TestOutcome = {
  outcome: "failure",
  roll: { expression: "1d20+1", rolls: [4], total: 5 },
  difficulty: 14,
  margin: -9,
  position: "desperate",
  effectLevel: "standard",
  skill: "Arcana",
  characterName: "Sera Brightblade",
  suggestedMoves: ["inflict_harm", "use_their_flaw"],
};

export const CriticalSuccess: Story = {
  args: { outcome: critSuccess },
};

export const PartialSuccess: Story = {
  args: { outcome: partial },
};

export const Failure: Story = {
  args: { outcome: failure },
};

export const WithGMMoves: Story = {
  args: {
    outcome: partial,
    showGMMoves: true,
  },
};

export const Compact: Story = {
  args: {
    outcome: critSuccess,
    variant: "compact",
  },
};

export const Expanded: Story = {
  args: {
    outcome: failure,
    variant: "expanded",
    showGMMoves: true,
  },
};

export const NoPositionEffect: Story = {
  args: {
    outcome: critSuccess,
    showPositionEffect: false,
  },
};

export const Inline: StoryObj<typeof OutcomeDisplayInline> = {
  render: (args) => (
    <p style={{ color: "white" }}>
      Thorne rolled <OutcomeDisplayInline {...args} /> on Athletics.
    </p>
  ),
  args: {
    outcome: "success",
    roll: 17,
    difficulty: 14,
    skill: "Athletics",
  },
};
