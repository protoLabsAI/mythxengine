import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { MenuItem } from "@/components/menu/MenuItem";
import { MenuCursor } from "@/components/menu/MenuCursor";

/**
 * GameMenu requires usePixelTransition hook which needs router context.
 * These stories demonstrate the building blocks: MenuItem and MenuCursor.
 */

const MenuItemMeta: Meta<typeof MenuItem> = {
  title: "6 Layouts/GameMenu",
  component: MenuItem,
  parameters: { layout: "centered" },
};

export default MenuItemMeta;
type Story = StoryObj<typeof MenuItem>;

export const SingleItem: Story = {
  args: {
    label: "New Game",
    description: "Start a new adventure",
    isSelected: false,
    isHovered: false,
    onSelect: () => {},
    onHover: () => {},
  },
};

export const SelectedItem: Story = {
  args: {
    label: "Continue",
    description: "Resume your journey",
    isSelected: true,
    isHovered: false,
    onSelect: () => {},
    onHover: () => {},
  },
};

export const HoveredItem: Story = {
  args: {
    label: "Settings",
    isSelected: false,
    isHovered: true,
    onSelect: () => {},
    onHover: () => {},
  },
};

export const MenuList: Story = {
  render: () => {
    const [selected, setSelected] = useState(0);
    const [hovered, setHovered] = useState<number | null>(null);

    const items = [
      { label: "New Game", description: "Start a new adventure" },
      { label: "Continue", description: "Resume your journey" },
      { label: "World Library", description: "Browse worlds" },
      { label: "Settings", description: "Configure your experience" },
    ];

    return (
      <div className="bg-[var(--background)] p-6 rounded-lg min-w-[300px]">
        <h2 className="font-pixel text-[var(--primary)] text-xl mb-4 text-center">
          MythxEngine
        </h2>
        <div className="space-y-1">
          {items.map((item, i) => (
            <MenuItem
              key={item.label}
              label={item.label}
              description={item.description}
              isSelected={selected === i}
              isHovered={hovered === i}
              onSelect={() => setSelected(i)}
              onHover={() => setHovered(i)}
            />
          ))}
        </div>
      </div>
    );
  },
};

export const CursorStates: Story = {
  render: () => (
    <div className="flex gap-8 items-center">
      <div className="flex items-center gap-2">
        <MenuCursor isSelected={false} isHovered={false} />
        <span className="text-[var(--foreground-muted)] text-sm">Idle</span>
      </div>
      <div className="flex items-center gap-2">
        <MenuCursor isSelected={false} isHovered={true} />
        <span className="text-[var(--foreground-muted)] text-sm">Hovered</span>
      </div>
      <div className="flex items-center gap-2">
        <MenuCursor isSelected={true} isHovered={false} />
        <span className="text-[var(--foreground-muted)] text-sm">Selected</span>
      </div>
    </div>
  ),
};
