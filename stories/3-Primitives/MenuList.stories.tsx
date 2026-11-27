import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import type { DropdownMenuItem } from "@mythxengine/glyphkit";
// MenuList is the shared renderer behind DropdownMenu, ContextMenu and
// Menubar. It is intentionally not exported from the package index, so the
// story imports it from source.
import { MenuList } from "../../packages/mythx-theme/src/components/MenuList";

const meta: Meta<typeof MenuList> = {
  title: "3 Primitives/MenuList",
  component: MenuList,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div className="min-w-[10rem] bg-[var(--surface-elevated)] text-[var(--foreground)] border-pixel border-[var(--primary)] shadow-pixel-raised py-1">
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof MenuList>;

const onInspect = fn();
const onItemSelected = fn();
const onRequestClose = fn();

const inventoryItems: DropdownMenuItem[] = [
  { label: "Inspect", onSelect: onInspect, icon: "🔍" },
  { label: "Equip", onSelect: () => {}, icon: "⚔" },
  { label: "Repair", onSelect: () => {}, icon: "🔧", disabled: true },
  { separator: true },
  { label: "Drop", onSelect: () => {}, icon: "🗑", danger: true },
];

export const Default: Story = {
  args: {
    items: inventoryItems,
    onItemSelected,
    onRequestClose,
    autoFocus: true,
    "aria-label": "Item actions",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onInspect.mockClear();
    onItemSelected.mockClear();
    onRequestClose.mockClear();

    await expect(canvas.getByRole("menu", { name: "Item actions" })).toBeVisible();
    await expect(canvas.getAllByRole("menuitem")).toHaveLength(4);
    await expect(canvas.getByRole("menuitem", { name: /Repair/ })).toBeDisabled();

    // autoFocus lands on the first enabled item; ArrowDown skips the
    // disabled Repair item on its way to Drop.
    await expect(canvas.getByRole("menuitem", { name: /Inspect/ })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await expect(canvas.getByRole("menuitem", { name: /Drop/ })).toHaveFocus();

    // Escape asks the host to close.
    await userEvent.keyboard("{Escape}");
    await expect(onRequestClose).toHaveBeenCalledOnce();

    // Selecting runs the item's handler, then onItemSelected.
    await userEvent.click(canvas.getByRole("menuitem", { name: /Inspect/ }));
    await expect(onInspect).toHaveBeenCalledOnce();
    await expect(onItemSelected).toHaveBeenCalledOnce();
  },
};

export const PixelFont: Story = {
  args: {
    items: [
      { label: "New game", onSelect: () => {} },
      { label: "Continue", onSelect: () => {} },
      { label: "Load…", onSelect: () => {}, disabled: true },
      { separator: true },
      { label: "Quit", onSelect: () => {}, danger: true },
    ],
    pixelFont: true,
    "aria-label": "Main menu",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("menu", { name: "Main menu" })).toBeVisible();
    await expect(canvas.getByRole("menuitem", { name: "Load…" })).toBeDisabled();
    await expect(canvas.getByRole("menuitem", { name: "New game" })).toBeEnabled();
  },
};
