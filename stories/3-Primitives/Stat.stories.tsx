import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Stat } from "@mythxengine/glyphkit";

const meta: Meta<typeof Stat> = {
  title: "3 Primitives/Stat",
  component: Stat,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Stat>;

export const Default: Story = {
  args: { label: "Gold", value: 412, delta: 35 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Gold")).toBeVisible();
    await expect(canvas.getByText("412")).toBeVisible();
    await expect(canvas.getByLabelText("up 35")).toBeVisible();
    await expect(canvas.getByText("+35")).toBeVisible();
  },
};

export const NegativeDelta: Story = {
  args: { label: "HP", value: "17/24", delta: -3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("down 3")).toBeVisible();
    await expect(canvas.getByText("-3")).toBeVisible();
  },
};

export const StatRow: Story = {
  render: () => (
    <div className="flex gap-8">
      <Stat label="Gold" value={412} delta={35} />
      <Stat label="Stress" value="4/9" delta={2} deltaLabel="+2 this scene" />
      <Stat label="Clues" value={7} delta={0} />
      <Stat label="HP" value="17/24" delta={-3} size="lg" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("+2 this scene")).toBeVisible();
    await expect(canvas.getByLabelText("no change")).toBeVisible();
  },
};
