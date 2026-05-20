import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { DropdownMenu, Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof DropdownMenu> = {
  title: "3 Primitives/DropdownMenu",
  component: DropdownMenu,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof DropdownMenu>;

export const ActionsMenu: Story = {
  render: () => (
    <DropdownMenu
      trigger={<Button>Actions</Button>}
      items={[
        { label: "Inspect", onSelect: () => console.log("inspect"), icon: "🔍" },
        { label: "Equip", onSelect: () => console.log("equip"), icon: "⚔" },
        { separator: true },
        { label: "Drop", onSelect: () => console.log("drop"), icon: "🗑" },
      ]}
    />
  ),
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
};
