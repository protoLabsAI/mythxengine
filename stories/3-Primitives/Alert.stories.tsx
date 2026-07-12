import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Alert, Icon } from "@mythxengine/glyphkit";

const meta: Meta<typeof Alert> = {
  title: "3 Primitives/Alert",
  component: Alert,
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
type Story = StoryObj<typeof Alert>;

export const Info: Story = {
  args: { variant: "info", title: "Rumor", children: "The ferryman only accepts old coin." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const alert = canvas.getByRole("status");
    await expect(alert).toBeVisible();
    await expect(canvas.getByText("Rumor")).toBeVisible();
  },
};

export const Warning: Story = {
  args: { variant: "warning", title: "Low torch", children: "The light is fading." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toBeVisible();
  },
};

export const ErrorVariant: Story = {
  name: "Error",
  args: { variant: "error", title: "Ritual failed", children: "The circle is broken." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toBeVisible();
  },
};

export const Success: Story = {
  args: { variant: "success", children: "Lead revealed: the harbormaster's ledger." },
};

export const Dismissible: Story = {
  args: {
    variant: "warning",
    title: "Clock advanced",
    children: "The Drowning Tide ticks to 3/6.",
    onDismiss: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await expect(args.onDismiss).toHaveBeenCalledOnce();
  },
};

export const CustomIcon: Story = {
  args: {
    variant: "info",
    title: "Custom glyph",
    icon: <Icon name="ui-star" size="sm" aria-hidden />,
    children: "Pass any node into the icon slot, or null to hide it.",
  },
};
