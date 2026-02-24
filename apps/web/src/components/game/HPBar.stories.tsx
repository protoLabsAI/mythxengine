import type { Meta, StoryObj } from "@storybook/react";
import { HPBar, HPBarSimple } from "./HPBar";

const meta: Meta<typeof HPBar> = {
  title: "Game/HPBar",
  component: HPBar,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 300 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof HPBar>;

export const Healthy: Story = {
  args: {
    current: 85,
    max: 100,
  },
};

export const Warning: Story = {
  args: {
    current: 40,
    max: 100,
  },
};

export const Critical: Story = {
  args: {
    current: 12,
    max: 100,
  },
};

export const Full: Story = {
  args: {
    current: 100,
    max: 100,
  },
};

export const WithTempHP: Story = {
  args: {
    current: 60,
    max: 100,
    temp: 20,
  },
};

export const JustDamaged: Story = {
  args: {
    current: 45,
    max: 100,
    damaged: true,
  },
};

export const JustHealed: Story = {
  args: {
    current: 80,
    max: 100,
    healed: true,
  },
};

export const CriticalDamage: Story = {
  args: {
    current: 5,
    max: 100,
    damaged: true,
    criticalDamage: true,
  },
};

export const Compact: Story = {
  args: {
    current: 60,
    max: 100,
    variant: "compact",
  },
};

export const Mini: Story = {
  args: {
    current: 60,
    max: 100,
    variant: "mini",
  },
};

export const Simple: StoryObj<typeof HPBarSimple> = {
  render: (args) => <HPBarSimple {...args} />,
  args: {
    current: 45,
    max: 80,
  },
};
