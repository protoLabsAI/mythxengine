import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Kbd } from "@mythxengine/glyphkit";

const meta: Meta<typeof Kbd> = {
  title: "3 Primitives/Kbd",
  component: Kbd,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Kbd>;

export const Default: Story = {
  args: { children: "Esc" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kbd = canvas.getByText("Esc");
    await expect(kbd.tagName).toBe("KBD");
  },
};

export const Shortcut: Story = {
  render: () => (
    <p className="text-[var(--foreground)]">
      Press <Kbd>⌘</Kbd>
      <Kbd>K</Kbd> to open the command palette, <Kbd size="sm">↑</Kbd>
      <Kbd size="sm">↓</Kbd> to navigate.
    </p>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("kbd")).toHaveLength(4);
  },
};
