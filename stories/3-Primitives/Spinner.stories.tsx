import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Spinner } from "@mythxengine/glyphkit";

const meta: Meta<typeof Spinner> = {
  title: "3 Primitives/Spinner",
  component: Spinner,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Spinner>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const spinner = canvas.getByRole("status", { name: "Loading" });
    await expect(spinner).toBeVisible();
    // The rotating square runs on the pixel-spin generator keyframe.
    await expect(spinner.firstElementChild?.className).toContain("pixel-spin");
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Spinner size="sm" label="Loading sm" />
      <Spinner size="default" label="Loading default" />
      <Spinner size="lg" label="Loading lg" />
      <Spinner size="xl" label="Loading xl" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("status")).toHaveLength(4);
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <Spinner variant="default" label="Primary" />
      <Spinner variant="accent" label="Accent" />
      <Spinner variant="muted" label="Muted" />
    </div>
  ),
};
