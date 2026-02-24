import type { Meta, StoryObj } from "@storybook/react";
import { StressBar, StressBarCompact, StressControl } from "./StressBar";

const meta: Meta<typeof StressBar> = {
  title: "Game/StressBar",
  component: StressBar,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof StressBar>;

export const LowStress: Story = {
  args: {
    current: 2,
    max: 9,
  },
};

export const MidStress: Story = {
  args: {
    current: 5,
    max: 9,
  },
};

export const HighStress: Story = {
  args: {
    current: 7,
    max: 9,
  },
};

export const NearTrauma: Story = {
  args: {
    current: 8,
    max: 9,
  },
};

export const TraumaTriggered: Story = {
  args: {
    current: 9,
    max: 9,
    traumaTriggered: true,
  },
};

export const JustStressed: Story = {
  args: {
    current: 4,
    max: 9,
    stressed: true,
  },
};

export const Empty: Story = {
  args: {
    current: 0,
    max: 9,
  },
};

export const CompactVariant: Story = {
  args: {
    current: 5,
    max: 9,
    variant: "compact",
  },
};

export const MiniVariant: Story = {
  args: {
    current: 5,
    max: 9,
    variant: "mini",
  },
};

export const CompactSimple: StoryObj<typeof StressBarCompact> = {
  render: (args) => <StressBarCompact {...args} />,
  args: {
    current: 4,
    max: 9,
  },
};

export const Interactive: StoryObj<typeof StressControl> = {
  render: (args) => <StressControl {...args} />,
  args: {
    current: 3,
    max: 9,
    onChange: (val: number) => console.log("Stress changed to:", val),
  },
};
