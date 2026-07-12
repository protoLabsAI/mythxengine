import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Switch } from "@mythxengine/glyphkit";

const meta: Meta<typeof Switch> = {
  title: "3 Primitives/Switch",
  component: Switch,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Switch>;

export const Default: Story = {
  args: { label: "Scanlines", onCheckedChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const control = canvas.getByRole("switch");
    await expect(control).toHaveAttribute("aria-checked", "false");
    await userEvent.click(control);
    await expect(control).toHaveAttribute("aria-checked", "true");
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
  },
};

export const DefaultChecked: Story = {
  args: { label: "Auto-save", defaultChecked: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  },
};

export const KeyboardOperable: Story = {
  args: { label: "CRT glow", onCheckedChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const control = canvas.getByRole("switch");
    control.focus();
    await userEvent.keyboard(" ");
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
    await expect(control).toHaveAttribute("aria-checked", "true");
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <Switch size="sm" label="Small" />
      <Switch size="md" label="Medium" defaultChecked />
      <Switch size="lg" label="Large" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("switch")).toHaveLength(3);
  },
};

export const Disabled: Story = {
  args: { label: "Locked", disabled: true, onCheckedChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const control = canvas.getByRole("switch");
    await expect(control).toBeDisabled();
    await userEvent.click(control).catch(() => undefined);
    await expect(args.onCheckedChange).not.toHaveBeenCalled();
  },
};

export const PixelFont: Story = {
  args: { label: "INSERT COIN", pixelFont: true, defaultChecked: true },
};
