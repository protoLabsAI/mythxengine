import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Menubar } from "@mythxengine/glyphkit";

const meta: Meta<typeof Menubar> = {
  title: "3 Primitives/Menubar",
  component: Menubar,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Menubar>;

const onSave = fn();

const menus = [
  {
    label: "File",
    items: [
      { label: "New session", onSelect: () => console.log("new") },
      { label: "Save", onSelect: onSave },
      { separator: true as const },
      { label: "Delete world", onSelect: () => console.log("delete"), danger: true },
    ],
  },
  {
    label: "Party",
    items: [
      { label: "Rest", onSelect: () => console.log("rest") },
      { label: "Split up", onSelect: () => {}, disabled: true },
    ],
  },
  {
    label: "Help",
    items: [{ label: "About GlyphKit", onSelect: () => console.log("about") }],
  },
];

export const Default: Story = {
  render: () => (
    <div style={{ width: 480 }}>
      <Menubar menus={menus} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onSave.mockClear();

    const file = canvas.getByRole("menuitem", { name: "File" });

    // Click opens; the first menu item takes focus.
    await userEvent.click(file);
    await expect(file).toHaveAttribute("aria-expanded", "true");
    await expect(await canvas.findByRole("menu")).toBeVisible();
    await expect(canvas.getByRole("menuitem", { name: "New session" })).toHaveFocus();

    // ArrowRight inside the open menu moves to the adjacent menu.
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("menuitem", { name: "Rest" })).toHaveFocus();

    // Escape closes and returns focus to the bar.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvas.queryByRole("menu")).not.toBeInTheDocument());
    await expect(canvas.getByRole("menuitem", { name: "Party" })).toHaveFocus();

    // ArrowLeft moves across the bar; Enter opens; selection fires + closes.
    await userEvent.keyboard("{ArrowLeft}");
    await expect(file).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("menuitem", { name: "Save" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onSave).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.queryByRole("menu")).not.toBeInTheDocument());
  },
};

export const PixelFont: Story = {
  render: () => (
    <div style={{ width: 480 }}>
      <Menubar menus={menus} pixelFont aria-label="Game menu" />
    </div>
  ),
};
