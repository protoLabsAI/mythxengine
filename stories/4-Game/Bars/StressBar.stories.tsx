import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { StressBar } from "@/components/game/StressBar";

const meta: Meta<typeof StressBar> = {
  title: "4 Game/Bars/StressBar",
  component: StressBar,
  parameters: { layout: "centered" },
  argTypes: {
    variant: { control: "select", options: ["default", "compact", "mini"] },
  },
};

export default meta;
type Story = StoryObj<typeof StressBar>;

export const Low: Story = {
  args: { current: 2, max: 9, variant: "default", showValue: true },
};

export const Medium: Story = {
  args: { current: 5, max: 9, variant: "default", showValue: true },
};

export const High: Story = {
  args: { current: 7, max: 9, variant: "default", showValue: true },
};

export const Critical: Story = {
  args: { current: 9, max: 9, variant: "default", showValue: true },
};

export const TraumaTriggered: Story = {
  args: {
    current: 9,
    max: 9,
    variant: "default",
    showValue: true,
    traumaTriggered: true,
  },
};

export const JustStressed: Story = {
  args: {
    current: 6,
    max: 9,
    variant: "default",
    showValue: true,
    stressed: true,
  },
};

export const Variants: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Default</div>
        <StressBar current={5} max={9} variant="default" showValue />
      </div>
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Compact</div>
        <StressBar current={5} max={9} variant="compact" />
      </div>
      <div>
        <div className="text-xs text-[var(--foreground-muted)] mb-1">Mini</div>
        <StressBar current={5} max={9} variant="mini" />
      </div>
    </div>
  ),
};

export const Progression: Story = {
  render: () => (
    <div className="space-y-2 w-64">
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => (
        <div key={level} className="flex items-center gap-2">
          <span className="text-xs text-[var(--foreground-muted)] w-4">{level}</span>
          <StressBar current={level} max={9} variant="compact" />
        </div>
      ))}
    </div>
  ),
};
