import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { ScrollArea, Frame } from "@mythxengine/glyphkit";

const meta: Meta<typeof ScrollArea> = {
  title: "3 Primitives/ScrollArea",
  component: ScrollArea,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof ScrollArea>;

const LOOT = [
  "Iron Sword",
  "Health Potion × 3",
  "Rope (50ft)",
  "Torch × 2",
  "Bedroll",
  "Lockpicks",
  "Grappling Hook",
  "Rations × 5",
  "Waterskin",
  "Map Fragment",
  "Silver Key",
  "Smoke Bomb × 2",
  "Antidote",
  "Climbing Gear",
  "Signal Whistle",
];

export const Vertical: Story = {
  render: () => (
    <ScrollArea style={{ height: 160, width: 260 }} data-testid="scroll-area">
      <ul style={{ listStyle: "none", padding: 8, margin: 0, lineHeight: 1.9 }}>
        {LOOT.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </ScrollArea>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scrollArea = canvas.getByTestId("scroll-area");
    // Content overflows and the container actually scrolls.
    await expect(scrollArea.scrollHeight).toBeGreaterThan(scrollArea.clientHeight);
    scrollArea.scrollTop = 100;
    await expect(scrollArea.scrollTop).toBeGreaterThan(0);
    await expect(canvas.getByText("Iron Sword")).toBeInTheDocument();
  },
};

export const PixelScrollbar: Story = {
  render: () => (
    <ScrollArea variant="pixel" style={{ height: 160, width: 260 }} data-testid="scroll-area">
      <ul style={{ listStyle: "none", padding: 8, margin: 0, lineHeight: 1.9 }}>
        {LOOT.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </ScrollArea>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scrollArea = canvas.getByTestId("scroll-area");
    await expect(scrollArea.scrollHeight).toBeGreaterThan(scrollArea.clientHeight);
  },
};

export const Horizontal: Story = {
  render: () => (
    <ScrollArea
      orientation="horizontal"
      variant="pixel"
      style={{ width: 280 }}
      data-testid="scroll-area"
    >
      <div style={{ display: "flex", gap: 8, padding: 8, width: "max-content" }}>
        {LOOT.map((item) => (
          <span
            key={item}
            style={{
              whiteSpace: "nowrap",
              padding: "4px 8px",
              border: "1px solid color-mix(in srgb, var(--foreground-muted) 30%, transparent)",
            }}
          >
            {item}
          </span>
        ))}
      </div>
    </ScrollArea>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scrollArea = canvas.getByTestId("scroll-area");
    await expect(scrollArea.scrollWidth).toBeGreaterThan(scrollArea.clientWidth);
  },
};

export const InsideFrame: Story = {
  render: () => (
    <Frame title="Inventory" fillContent style={{ width: 300 }}>
      <ScrollArea variant="pixel" style={{ height: 180 }}>
        <ul style={{ listStyle: "none", padding: 8, margin: 0, lineHeight: 1.9 }}>
          {LOOT.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </ScrollArea>
    </Frame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Inventory")).toBeVisible();
    await expect(canvas.getByText("Silver Key")).toBeInTheDocument();
  },
};
