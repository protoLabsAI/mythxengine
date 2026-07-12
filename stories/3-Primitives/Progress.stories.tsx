import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Progress } from "@mythxengine/glyphkit";

const meta: Meta<typeof Progress> = {
  title: "3 Primitives/Progress",
  component: Progress,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof Progress>;

export const Determinate: Story = {
  args: { value: 62, label: "HP", showValue: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("progressbar", { name: "HP" });
    await expect(bar).toHaveAttribute("aria-valuenow", "62");
    await expect(bar).toHaveAttribute("aria-valuemax", "100");
    await expect(canvas.getByText("62%")).toBeVisible();
  },
};

export const Indeterminate: Story = {
  args: { label: "Loading" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("progressbar", { name: "Loading" });
    await expect(bar).not.toHaveAttribute("aria-valuenow");
  },
};

export const Segments: Story = {
  args: { value: 3, max: 9, segments: 9, variant: "error", label: "Stress" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("progressbar", { name: "Stress" });
    await expect(bar).toHaveAttribute("aria-valuenow", "3");
    await expect(bar).toHaveAttribute("aria-valuemax", "9");
    await expect(bar.children).toHaveLength(9);
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <Progress value={80} variant="default" label="Default" />
      <Progress value={65} variant="accent" label="Accent" />
      <Progress value={90} variant="success" label="Success" />
      <Progress value={40} variant="warning" label="Warning" />
      <Progress value={15} variant="error" label="Error" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("progressbar")).toHaveLength(5);
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <Progress value={62} size="sm" label="Small" />
      <Progress value={62} size="default" label="Default" />
      <Progress value={62} size="lg" label="Large" />
    </div>
  ),
};
