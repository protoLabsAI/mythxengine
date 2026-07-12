import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button, EmptyState, Icon } from "@mythxengine/glyphkit";

const meta: Meta<typeof EmptyState> = {
  title: "3 Primitives/EmptyState",
  component: EmptyState,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div style={{ width: 420 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof EmptyState>;

const onAction = fn();

export const Default: Story = {
  args: {
    icon: <Icon name="ui-search" size="xl" aria-hidden />,
    title: "No results",
    description: "Try a different incantation.",
    action: (
      <Button variant="outline" onClick={onAction}>
        Clear filters
      </Button>
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No results" })).toBeVisible();
    await expect(canvas.getByText("Try a different incantation.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Clear filters" }));
    await expect(onAction).toHaveBeenCalled();
  },
};

export const InsertCoin: Story = {
  args: {
    variant: "arcade",
    title: "GAME OVER",
    description: "No sessions yet. Your story starts here.",
    action: <span>INSERT COIN</span>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "GAME OVER" })).toBeVisible();
    const coin = canvas.getByText("INSERT COIN");
    // Attract-mode blink on the action slot.
    await expect((coin.parentElement as HTMLElement).className).toContain("animate-pixel-blink");
  },
};

export const NoAction: Story = {
  args: {
    title: "Empty inventory",
    description: "Loot something first.",
  },
};
