import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { HPBar, HPBarSimple } from "@/components/game/HPBar";

const meta: Meta<typeof HPBar> = {
  title: "4 Game/Bars/HPBar",
  component: HPBar,
  parameters: { layout: "centered" },
  argTypes: {
    variant: { control: "select", options: ["default", "compact", "mini"] },
  },
};

export default meta;
type Story = StoryObj<typeof HPBar>;

export const Healthy: Story = {
  args: { current: 85, max: 100, variant: "default" },
};

export const Warning: Story = {
  args: { current: 45, max: 100, variant: "default" },
};

export const Danger: Story = {
  args: { current: 15, max: 100, variant: "default" },
};

export const Dead: Story = {
  args: { current: 0, max: 100, variant: "default" },
};

export const WithTempHP: Story = {
  args: { current: 75, max: 100, temp: 15, variant: "default" },
};

export const JustDamaged: Story = {
  args: { current: 40, max: 100, damaged: true, variant: "default" },
};

export const JustHealed: Story = {
  args: { current: 80, max: 100, healed: true, variant: "default" },
};

export const CriticalDamage: Story = {
  args: { current: 8, max: 100, criticalDamage: true, variant: "default" },
};

export const Variants: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Default</div>
        <HPBar current={65} max={100} variant="default" />
      </div>
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Compact</div>
        <HPBar current={65} max={100} variant="compact" />
      </div>
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Mini</div>
        <HPBar current={65} max={100} variant="mini" />
      </div>
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Simple</div>
        <HPBarSimple current={65} max={100} />
      </div>
    </div>
  ),
};
