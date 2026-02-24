import type { Meta, StoryObj } from "@storybook/react";
import { GMToolsPanel } from "./GMToolsPanel";

const meta: Meta<typeof GMToolsPanel> = {
  title: "Game/GMToolsPanel",
  component: GMToolsPanel,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 340 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof GMToolsPanel>;

export const Default: Story = {
  args: {
    position: "risky",
    effect: "standard",
    onPositionChange: (pos) => console.log("Position:", pos),
    onEffectChange: (eff) => console.log("Effect:", eff),
    onQuickAction: (action) => console.log("Quick action:", action),
  },
};

export const WithOutcome: Story = {
  args: {
    latestOutcome: {
      outcome: "partial",
      roll: { expression: "1d20+3", rolls: [11], total: 14 },
      difficulty: 15,
      margin: -1,
      position: "risky",
      effectLevel: "standard",
      skill: "Stealth",
      characterName: "Thorne Ashwood",
      suggestedMoves: ["offer_hard_bargain", "tick_clock"],
    },
    position: "risky",
    effect: "standard",
    onPositionChange: (pos) => console.log("Position:", pos),
    onEffectChange: (eff) => console.log("Effect:", eff),
    onQuickAction: (action) => console.log("Quick action:", action),
  },
};

export const DesperateGreat: Story = {
  args: {
    position: "desperate",
    effect: "great",
    onPositionChange: (pos) => console.log("Position:", pos),
    onEffectChange: (eff) => console.log("Effect:", eff),
    onQuickAction: (action) => console.log("Quick action:", action),
  },
};

export const ReadOnly: Story = {
  args: {
    position: "controlled",
    effect: "limited",
  },
};
