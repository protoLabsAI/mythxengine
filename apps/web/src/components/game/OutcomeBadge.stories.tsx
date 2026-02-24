import type { Meta, StoryObj } from "@storybook/react";
import {
  OutcomeBadge,
  PositionBadge,
  EffectBadge,
  PositionEffectBadge,
} from "./OutcomeBadge";

const meta: Meta<typeof OutcomeBadge> = {
  title: "Game/OutcomeBadge",
  component: OutcomeBadge,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof OutcomeBadge>;

export const CriticalSuccess: Story = {
  args: { outcome: "critical_success" },
};

export const Success: Story = {
  args: { outcome: "success" },
};

export const Partial: Story = {
  args: { outcome: "partial" },
};

export const Failure: Story = {
  args: { outcome: "failure" },
};

export const CriticalFailure: Story = {
  args: { outcome: "critical_failure" },
};

export const CompactVariant: Story = {
  args: { outcome: "critical_success", variant: "compact" },
};

export const MiniVariant: Story = {
  args: { outcome: "partial", variant: "mini" },
};

export const LargeVariant: Story = {
  args: { outcome: "success", variant: "large" },
};

export const NoAnimation: Story = {
  args: { outcome: "critical_success", animate: false },
};

export const AllOutcomes: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <OutcomeBadge outcome="critical_success" />
      <OutcomeBadge outcome="success" />
      <OutcomeBadge outcome="partial" />
      <OutcomeBadge outcome="failure" />
      <OutcomeBadge outcome="critical_failure" />
    </div>
  ),
};

export const PositionControlled: StoryObj<typeof PositionBadge> = {
  render: (args) => <PositionBadge {...args} />,
  args: { position: "controlled" },
};

export const PositionRisky: StoryObj<typeof PositionBadge> = {
  render: (args) => <PositionBadge {...args} />,
  args: { position: "risky" },
};

export const PositionDesperate: StoryObj<typeof PositionBadge> = {
  render: (args) => <PositionBadge {...args} />,
  args: { position: "desperate" },
};

export const EffectLimited: StoryObj<typeof EffectBadge> = {
  render: (args) => <EffectBadge {...args} />,
  args: { effect: "limited" },
};

export const EffectStandard: StoryObj<typeof EffectBadge> = {
  render: (args) => <EffectBadge {...args} />,
  args: { effect: "standard" },
};

export const EffectGreat: StoryObj<typeof EffectBadge> = {
  render: (args) => <EffectBadge {...args} />,
  args: { effect: "great" },
};

export const PositionEffectCombined: StoryObj<typeof PositionEffectBadge> = {
  render: (args) => <PositionEffectBadge {...args} />,
  args: { position: "risky", effect: "standard" },
};
