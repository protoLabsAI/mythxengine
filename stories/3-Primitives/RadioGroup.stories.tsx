import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { RadioGroup } from "@mythxengine/glyphkit";

const meta: Meta<typeof RadioGroup> = {
  title: "3 Primitives/RadioGroup",
  component: RadioGroup,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof RadioGroup>;

const POSITION_OPTIONS = [
  { value: "controlled", label: "Controlled", description: "Safe approach, minor consequences" },
  { value: "risky", label: "Risky", description: "Standard stakes" },
  { value: "desperate", label: "Desperate", description: "High danger, severe consequences" },
];

export const Default: Story = {
  args: {
    "aria-label": "Position",
    options: POSITION_OPTIONS,
    defaultValue: "risky",
    onValueChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole("radiogroup", { name: "Position" });
    await expect(group).toBeVisible();
    await expect(canvas.getByRole("radio", { name: /Risky/ })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    await userEvent.click(canvas.getByRole("radio", { name: /Desperate/ }));
    await expect(args.onValueChange).toHaveBeenCalledWith("desperate");
    await expect(canvas.getByRole("radio", { name: /Desperate/ })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  },
};

export const ArrowKeyNavigation: Story = {
  args: {
    "aria-label": "Position",
    options: POSITION_OPTIONS,
    defaultValue: "controlled",
    onValueChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("radio", { name: /Controlled/ }).focus();
    // Arrow keys move focus AND selection (WAI-ARIA radio pattern).
    await userEvent.keyboard("{ArrowDown}");
    await expect(args.onValueChange).toHaveBeenLastCalledWith("risky");
    await expect(canvas.getByRole("radio", { name: /Risky/ })).toHaveFocus();
    // Wraps from first back to last.
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    await expect(args.onValueChange).toHaveBeenLastCalledWith("desperate");
  },
};

export const Horizontal: Story = {
  args: {
    "aria-label": "Effect",
    orientation: "horizontal",
    options: [
      { value: "limited", label: "Limited" },
      { value: "standard", label: "Standard" },
      { value: "great", label: "Great" },
    ],
    defaultValue: "standard",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("radiogroup")).toHaveAttribute("aria-orientation", "horizontal");
  },
};

export const WithDisabledOption: Story = {
  args: {
    "aria-label": "Approach",
    options: [
      { value: "sneak", label: "Sneak" },
      { value: "fight", label: "Fight", disabled: true },
      { value: "talk", label: "Talk" },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("radio", { name: "Fight" })).toBeDisabled();
  },
};

export const PixelFont: Story = {
  args: {
    "aria-label": "Mode",
    pixelFont: true,
    options: [
      { value: "solo", label: "Solo" },
      { value: "party", label: "Party" },
    ],
    defaultValue: "solo",
  },
};
