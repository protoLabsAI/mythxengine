import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof Button> = {
  title: "3 Primitives/Button",
  component: Button,
  parameters: { layout: "centered" },
  args: { children: "Press Start" },
};
export default meta;
type Story = StoryObj<typeof Button>;

export const Default: Story = {};
export const Destructive: Story = { args: { variant: "destructive", children: "Delete" } };
export const Outline: Story = { args: { variant: "outline", children: "Cancel" } };
export const Secondary: Story = { args: { variant: "secondary", children: "Save Draft" } };
export const Ghost: Story = { args: { variant: "ghost", children: "Skip" } };
export const Link: Story = { args: { variant: "link", children: "Learn more" } };
export const Pixel: Story = { args: { variant: "pixel", size: "lg", children: "START" } };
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
};

export const MotionEscape: Story = {
  args: { variant: "pixel", motion: "none", children: "Static (motion=none)" },
};

export const Disabled: Story = { args: { disabled: true, children: "Disabled" } };
