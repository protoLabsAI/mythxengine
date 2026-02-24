import type { Meta, StoryObj } from "@storybook/react";
import {
  GMMoveBadge,
  GMMovesSuggestion,
  GMGuidancePanel,
} from "./GMMovesSuggestion";

const meta: Meta<typeof GMMovesSuggestion> = {
  title: "Game/GMMovesSuggestion",
  component: GMMovesSuggestion,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof GMMovesSuggestion>;

export const PartialRisky: Story = {
  args: {
    outcome: "partial",
    position: "risky",
  },
};

export const FailureControlled: Story = {
  args: {
    outcome: "failure",
    position: "controlled",
  },
};

export const CriticalFailureDesperate: Story = {
  args: {
    outcome: "critical_failure",
    position: "desperate",
  },
};

export const Compact: Story = {
  args: {
    outcome: "partial",
    position: "risky",
    variant: "compact",
  },
};

export const Expanded: Story = {
  args: {
    outcome: "failure",
    position: "desperate",
    variant: "expanded",
  },
};

export const NoHeader: Story = {
  args: {
    outcome: "partial",
    position: "controlled",
    showHeader: false,
  },
};

export const MoveBadge: StoryObj<typeof GMMoveBadge> = {
  render: (args) => <GMMoveBadge {...args} />,
  args: {
    move: "inflict_harm",
  },
};

export const MoveBadgeCompact: StoryObj<typeof GMMoveBadge> = {
  render: (args) => <GMMoveBadge {...args} />,
  args: {
    move: "offer_hard_bargain",
    variant: "compact",
  },
};

export const GuidancePanel: StoryObj<typeof GMGuidancePanel> = {
  render: (args) => <GMGuidancePanel {...args} />,
  args: {
    outcome: "partial",
    position: "risky",
    guidance: "The lock clicks open, but the noise alerts a nearby guard patrol.",
  },
};
