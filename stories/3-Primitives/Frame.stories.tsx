import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Frame, Badge } from "@mythxengine/glyphkit";

const meta: Meta<typeof Frame> = {
  title: "3 Primitives/Frame",
  component: Frame,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Frame>;

export const Default: Story = {
  args: {
    title: "Inventory",
    children: (
      <ul style={{ listStyle: "none", padding: 0, lineHeight: 1.8 }}>
        <li>Iron Sword</li>
        <li>Health Potion × 3</li>
        <li>Rope (50ft)</li>
      </ul>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Inventory")).toBeVisible();
    await expect(canvas.getByText("Iron Sword")).toBeVisible();
  },
};

export const Ornate: Story = {
  args: {
    title: "Royal Decree",
    variant: "ornate",
    children: <p>By the king's hand, this scroll bears witness.</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Royal Decree")).toBeVisible();
  },
};

export const Tech: Story = {
  args: {
    title: "System Status",
    variant: "tech",
    headerAction: <Badge variant="success">LIVE</Badge>,
    children: <p>All systems nominal.</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("System Status")).toBeVisible();
    await expect(canvas.getByText("LIVE")).toBeVisible();
    await expect(canvas.getByText("All systems nominal.")).toBeVisible();
  },
};

export const Simple: Story = {
  args: {
    variant: "simple",
    children: <p>Minimal framing, no title bar.</p>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Minimal framing, no title bar.")).toBeVisible();
  },
};
