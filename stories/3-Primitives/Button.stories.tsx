import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof Button> = {
  title: "3 Primitives/Button",
  component: Button,
  parameters: { layout: "centered" },
  args: { children: "Press Start", onClick: fn() },
};
export default meta;
type Story = StoryObj<typeof Button>;

export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Press Start" });
    await expect(button).toBeVisible();
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};
export const Destructive: Story = { args: { variant: "destructive", children: "Delete" } };
export const Outline: Story = { args: { variant: "outline", children: "Cancel" } };
export const Secondary: Story = { args: { variant: "secondary", children: "Save Draft" } };
export const Ghost: Story = { args: { variant: "ghost", children: "Skip" } };
export const Link: Story = { args: { variant: "link", children: "Learn more" } };
export const Pixel: Story = {
  args: { variant: "pixel", size: "lg", children: "START" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "START" }));
    await expect(args.onClick).toHaveBeenCalled();
  },
};
export const Neon: Story = { args: { variant: "neon", children: "JACK IN" } };
export const Clearance: Story = { args: { variant: "clearance", children: "RED" } };

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Button size="sm">sm</Button>
      <Button size="default">default</Button>
      <Button size="lg">lg</Button>
      <Button size="xl">xl</Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("button")).toHaveLength(4);
  },
};

export const MotionEscape: Story = {
  args: { variant: "pixel", motion: "none", children: "Static (motion=none)" },
  play: async ({ args, canvasElement }) => {
    // motion="none" must still render a fully functional button.
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Static (motion=none)" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Disabled: Story = {
  args: { disabled: true, children: "Disabled" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Disabled" });
    await expect(button).toBeDisabled();
    // pointer-events: none — the click is expected to be swallowed.
    await userEvent.click(button).catch(() => undefined);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};
