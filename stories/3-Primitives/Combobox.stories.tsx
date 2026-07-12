import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Combobox, Label, type ComboboxOption } from "@mythxengine/glyphkit";

const meta: Meta<typeof Combobox> = {
  title: "3 Primitives/Combobox",
  component: Combobox,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Combobox>;

const WEAPONS: ComboboxOption[] = [
  { value: "sword", label: "Rust Sword", group: "Melee" },
  { value: "gaff", label: "Gaff Hook", group: "Melee" },
  { value: "axe", label: "Boarding Axe", group: "Melee", disabled: true },
  { value: "bow", label: "Short Bow", group: "Ranged" },
  { value: "harpoon", label: "Harpoon Gun", group: "Ranged" },
  { value: "flare", label: "Flare Pistol", group: "Ranged" },
];

const onValueChange = fn();

export const FilterAndSelect: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <Combobox
        aria-label="Weapon"
        placeholder="SELECT WEAPON…"
        options={WEAPONS}
        onValueChange={onValueChange}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onValueChange.mockClear();
    const input = canvas.getByRole("combobox");

    // Closed by default.
    await expect(canvas.queryByRole("listbox")).not.toBeInTheDocument();

    // Typing opens and filters (case-insensitive substring).
    await userEvent.click(input);
    await userEvent.keyboard("har");
    await expect(await canvas.findByRole("listbox")).toBeVisible();
    await expect(canvas.getAllByRole("option")).toHaveLength(1);

    // ArrowDown + Enter selects the active option and fills the input.
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(onValueChange).toHaveBeenCalledWith("harpoon");
    await expect(input).toHaveValue("Harpoon Gun");
    await waitFor(() => expect(canvas.queryByRole("listbox")).not.toBeInTheDocument());
  },
};

export const GroupsAndDisabled: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 320 }}>
      <Label htmlFor="weapon-grouped">Sidearm</Label>
      <Combobox id="weapon-grouped" aria-label="Sidearm" options={WEAPONS} defaultValue="bow" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    await expect(input).toHaveValue("Short Bow");

    // Reopening a filled combobox browses the FULL list with group headers.
    await userEvent.click(input);
    await expect(canvas.getAllByRole("option")).toHaveLength(6);
    await expect(canvas.getByText("Melee")).toBeVisible();
    await expect(canvas.getByText("Ranged")).toBeVisible();
    await expect(canvas.getByRole("option", { name: /Short Bow/ })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    await expect(canvas.getByRole("option", { name: "Boarding Axe" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    await userEvent.keyboard("{Escape}");
  },
};

export const EmptyState: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <Combobox aria-label="Weapon" placeholder="NOTHING MATCHES ZZZ…" options={WEAPONS} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.keyboard("zzz");
    await expect(canvas.getByText("NO SIGNAL")).toBeVisible();
    await expect(canvas.queryAllByRole("option")).toHaveLength(0);
  },
};

export const Loading: Story = {
  render: () => (
    <div style={{ width: 320 }}>
      <Combobox aria-label="Weapon" placeholder="FETCHING ARSENAL…" options={[]} loading />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(canvas.getByRole("status", { name: "Loading options" })).toBeVisible();
  },
};

export const PixelFont: Story = {
  render: () => (
    <div style={{ width: 360 }}>
      <Combobox
        aria-label="Weapon"
        placeholder="SELECT…"
        options={WEAPONS}
        pixelFont
        placement="bottom"
      />
    </div>
  ),
};
