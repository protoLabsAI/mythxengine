import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fireEvent, fn, userEvent, waitFor, within } from "storybook/test";
import { ContextMenu } from "@mythxengine/glyphkit";

const meta: Meta<typeof ContextMenu> = {
  title: "3 Primitives/ContextMenu",
  component: ContextMenu,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof ContextMenu>;

const onInspect = fn();

const surfaceStyle: React.CSSProperties = {
  width: 320,
  height: 180,
  display: "grid",
  placeItems: "center",
  border: "2px dashed var(--foreground-muted, #808090)",
  color: "var(--foreground-muted, #808090)",
  userSelect: "none",
};

export const Default: Story = {
  render: () => (
    <ContextMenu
      items={[
        { label: "Inspect tile", onSelect: onInspect, icon: "🔍" },
        { label: "Travel here", onSelect: () => console.log("travel") },
        { label: "Fast travel", onSelect: () => {}, disabled: true },
        { separator: true },
        { label: "Burn it down", onSelect: () => console.log("burn"), danger: true },
      ]}
    >
      <div style={surfaceStyle}>right-click this map tile</div>
    </ContextMenu>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onInspect.mockClear();

    // Right-click opens the menu at the pointer.
    fireEvent.contextMenu(canvas.getByText(/right-click/), { clientX: 120, clientY: 90 });
    const menu = await canvas.findByRole("menu");
    await expect(menu).toBeVisible();
    await expect(canvas.getAllByRole("menuitem")).toHaveLength(4);
    await expect(canvas.getByRole("menuitem", { name: "Fast travel" })).toBeDisabled();

    // Keyboard: roving focus, Enter selects, menu closes.
    await expect(canvas.getByRole("menuitem", { name: "Inspect tile" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(onInspect).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.queryByRole("menu")).not.toBeInTheDocument());
  },
};

export const EscapeCloses: Story = {
  render: () => (
    <ContextMenu
      items={[
        { label: "Inspect", onSelect: () => {} },
        { label: "Delete", onSelect: () => {}, danger: true },
      ]}
      pixelFont
    >
      <div style={surfaceStyle}>right-click, then press Escape</div>
    </ContextMenu>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    fireEvent.contextMenu(canvas.getByText(/press Escape/), { clientX: 100, clientY: 80 });
    await canvas.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvas.queryByRole("menu")).not.toBeInTheDocument());
  },
};
