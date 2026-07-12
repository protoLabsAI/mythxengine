import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Toggle, ToggleGroup } from "@mythxengine/glyphkit";

const meta: Meta<typeof Toggle> = {
  title: "3 Primitives/Toggle",
  component: Toggle,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Toggle>;

export const Default: Story = {
  args: { children: "Grid", onPressedChange: fn() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Grid" });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(args.onPressedChange).toHaveBeenCalledWith(true);
  },
};

export const Outline: Story = {
  args: { variant: "outline", children: "Scanlines", defaultPressed: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Scanlines" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-2">
      <Toggle size="sm" variant="outline">
        sm
      </Toggle>
      <Toggle size="default" variant="outline">
        default
      </Toggle>
      <Toggle size="lg" variant="outline">
        lg
      </Toggle>
    </div>
  ),
};

export const GroupSingle: Story = {
  name: "ToggleGroup (single)",
  render: () => (
    <ToggleGroup
      aria-label="View"
      defaultValue="map"
      pixelFont
      items={[
        { value: "map", label: "Map" },
        { value: "log", label: "Log" },
        { value: "party", label: "Party" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const map = canvas.getByRole("button", { name: "Map" });
    const log = canvas.getByRole("button", { name: "Log" });
    await expect(map).toHaveAttribute("aria-pressed", "true");
    // Single mode: selecting Log deselects Map.
    await userEvent.click(log);
    await expect(log).toHaveAttribute("aria-pressed", "true");
    await expect(map).toHaveAttribute("aria-pressed", "false");
    // Clicking the active item deselects (segmented-control-with-empty).
    await userEvent.click(log);
    await expect(log).toHaveAttribute("aria-pressed", "false");
  },
};

export const GroupMultiple: Story = {
  name: "ToggleGroup (multiple)",
  render: () => (
    <ToggleGroup
      aria-label="Layers"
      type="multiple"
      defaultValue={["hud"]}
      items={[
        { value: "hud", label: "HUD" },
        { value: "clocks", label: "Clocks" },
        { value: "fog", label: "Fog" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Clocks" }));
    // Multiple mode: both stay pressed.
    await expect(canvas.getByRole("button", { name: "HUD" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(canvas.getByRole("button", { name: "Clocks" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  },
};

export const GroupKeyboard: Story = {
  name: "ToggleGroup (keyboard roving)",
  render: () => (
    <ToggleGroup
      aria-label="View"
      defaultValue="map"
      items={[
        { value: "map", label: "Map" },
        { value: "log", label: "Log" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const map = canvas.getByRole("button", { name: "Map" });
    map.focus();
    // Arrows rove focus without changing the selection.
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("button", { name: "Log" })).toHaveFocus();
    await expect(map).toHaveAttribute("aria-pressed", "true");
  },
};
