import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Chip } from "@mythxengine/glyphkit";

const meta: Meta<typeof Chip> = {
  title: "3 Primitives/Chip",
  component: Chip,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Chip>;

export const Default: Story = {
  args: { children: "ranger" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("ranger")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

export const Dismissible: Story = {
  args: { children: "cursed", variant: "warning", onDismiss: fn(), dismissLabel: "Remove cursed" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const dismiss = canvas.getByRole("button", { name: "Remove cursed" });
    await userEvent.click(dismiss);
    await expect(args.onDismiss).toHaveBeenCalledOnce();
    // Keyboard dismiss: Delete on the focused dismiss button.
    dismiss.focus();
    await userEvent.keyboard("{Delete}");
    await expect(args.onDismiss).toHaveBeenCalledTimes(2);
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Chip>default</Chip>
      <Chip variant="secondary">secondary</Chip>
      <Chip variant="success">success</Chip>
      <Chip variant="warning">warning</Chip>
      <Chip variant="error">error</Chip>
      <Chip variant="info">info</Chip>
      <Chip variant="outline">outline</Chip>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("outline")).toBeVisible();
  },
};

export const TagList: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2">
      <Chip variant="info" onDismiss={() => {}}>
        node-based
      </Chip>
      <Chip variant="info" onDismiss={() => {}}>
        three-clue-rule
      </Chip>
      <Chip variant="error" onDismiss={() => {}} disabled>
        locked
      </Chip>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const buttons = canvas.getAllByRole("button");
    await expect(buttons).toHaveLength(3);
    await expect(buttons[2]).toBeDisabled();
  },
};
