import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DropdownMenu, Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof DropdownMenu> = {
  title: "3 Primitives/DropdownMenu",
  component: DropdownMenu,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof DropdownMenu>;

const onInspect = fn();

export const ActionsMenu: Story = {
  render: () => (
    <DropdownMenu
      trigger={<Button>Actions</Button>}
      items={[
        { label: "Inspect", onSelect: onInspect, icon: "🔍" },
        { label: "Equip", onSelect: () => console.log("equip"), icon: "⚔" },
        { separator: true },
        { label: "Drop", onSelect: () => console.log("drop"), icon: "🗑" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onInspect.mockClear();

    // Closed by default.
    await expect(canvas.queryByRole("menu")).not.toBeInTheDocument();

    // Open and inspect the items.
    await userEvent.click(canvas.getByRole("button", { name: "Actions" }));
    await expect(await canvas.findByRole("menu")).toBeVisible();
    await expect(canvas.getAllByRole("menuitem")).toHaveLength(3);

    // Selecting an item fires its handler and closes the menu.
    await userEvent.click(canvas.getByRole("menuitem", { name: /Inspect/ }));
    await expect(onInspect).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.queryByRole("menu")).not.toBeInTheDocument());
  },
};

export const WithDisabled: Story = {
  render: () => (
    <DropdownMenu
      trigger={<Button>File</Button>}
      items={[
        { label: "New", onSelect: () => {} },
        { label: "Open…", onSelect: () => {} },
        { label: "Save", onSelect: () => {}, disabled: true },
        { separator: true },
        { label: "Quit", onSelect: () => {} },
      ]}
      pixelFont
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "File" }));
    await expect(await canvas.findByRole("menu")).toBeVisible();
    await expect(canvas.getByRole("menuitem", { name: "Save" })).toBeDisabled();
    await expect(canvas.getByRole("menuitem", { name: "New" })).toBeEnabled();
  },
};
