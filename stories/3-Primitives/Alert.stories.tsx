import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Alert, Icon } from "@mythxengine/glyphkit";

const meta: Meta<typeof Alert> = {
  title: "3 Primitives/Alert",
  component: Alert,
  parameters: { layout: "centered" },
  decorators: [
    (Story, context) => (
      <div style={{ width: (context.parameters.frameWidth as number | undefined) ?? 420 }}>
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

const COMPACT_MESSAGE = "That choice didn't reach the table. It is still yours to make.";

/**
 * `density="compact"` — the one-line inline failure inside a panel (#863
 * prototypes B, C, D). Border and icon keep the variant colour; body text is
 * `--foreground-primary` at `--typo-label`. Compact renders no title.
 */
export const Compact: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Alert variant="info" density="compact">
        The ferryman only accepts old coin.
      </Alert>
      <Alert variant="success" density="compact">
        Lead revealed: the harbormaster's ledger.
      </Alert>
      <Alert variant="warning" density="compact">
        The light is fading.
      </Alert>
      <Alert variant="error" density="compact">
        {COMPACT_MESSAGE}
      </Alert>
      <div
        style={{ width: 480 }}
        className="flex flex-col gap-2 border-pixel bg-[var(--surface-primary)] p-3"
      >
        <div className="font-pixel text-[length:var(--typo-label)] uppercase tracking-wider text-[var(--foreground-secondary)]">
          Decision
        </div>
        <div className="text-[length:var(--typo-body)] text-[var(--foreground-primary)]">
          The guard eyes your purse. What do you offer?
        </div>
        <Alert variant="error" density="compact" title="Ignored in compact">
          {COMPACT_MESSAGE}
        </Alert>
      </div>
    </div>
  ),
  parameters: { frameWidth: 480 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("alert")).toHaveLength(3);
    await expect(canvas.getAllByRole("status")).toHaveLength(2);
    await expect(canvas.queryByText("Ignored in compact")).toBeNull();
  },
};
