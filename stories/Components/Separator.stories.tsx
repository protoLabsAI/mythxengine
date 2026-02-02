import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Separator } from "../../apps/web/src/components/ui/separator";

/**
 * Separator is a visual divider with GlyphKit pixel-perfect theming.
 * Supports horizontal and vertical orientations with 2px thickness.
 */
const meta: Meta<typeof Separator> = {
  title: "Components/Separator",
  component: Separator,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[300px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    orientation: {
      control: "select",
      options: ["horizontal", "vertical"],
    },
    decorative: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof Separator>;

/**
 * Default horizontal separator
 */
export const Default: Story = {
  render: () => (
    <div className="space-y-4">
      <p className="text-sm text-[var(--foreground)]">Content above</p>
      <Separator />
      <p className="text-sm text-[var(--foreground)]">Content below</p>
    </div>
  ),
};

/**
 * Vertical separator
 */
export const Vertical: Story = {
  render: () => (
    <div className="flex items-center gap-4 h-8">
      <span className="text-sm text-[var(--foreground)]">Left</span>
      <Separator orientation="vertical" />
      <span className="text-sm text-[var(--foreground)]">Right</span>
    </div>
  ),
};

/**
 * In a menu-like layout
 */
export const MenuDivider: Story = {
  render: () => (
    <div className="p-2 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-1">
      <button className="w-full text-left px-3 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        New Character
      </button>
      <button className="w-full text-left px-3 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        Load Character
      </button>
      <Separator className="my-2" />
      <button className="w-full text-left px-3 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        Settings
      </button>
      <button className="w-full text-left px-3 py-2 text-sm text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        Help
      </button>
      <Separator className="my-2" />
      <button className="w-full text-left px-3 py-2 text-sm text-[var(--error)] hover:bg-[var(--error)]/10 rounded-none transition-colors">
        Exit Game
      </button>
    </div>
  ),
};

/**
 * Section divider with label
 */
export const SectionDivider: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="text-sm text-[var(--foreground)]">Character Stats</div>

      <div className="flex items-center gap-4">
        <Separator className="flex-1" />
        <span className="text-xs font-pixel text-[var(--foreground-muted)]">ATTRIBUTES</span>
        <Separator className="flex-1" />
      </div>

      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div>STR: 16</div>
        <div>DEX: 14</div>
        <div>CON: 15</div>
      </div>

      <div className="flex items-center gap-4">
        <Separator className="flex-1" />
        <span className="text-xs font-pixel text-[var(--foreground-muted)]">SKILLS</span>
        <Separator className="flex-1" />
      </div>

      <div className="text-sm text-[var(--foreground-muted)]">
        Athletics +5, Perception +3
      </div>
    </div>
  ),
};

/**
 * Vertical separator in toolbar
 */
export const Toolbar: Story = {
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <div className="flex items-center gap-2 p-2 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        📝
      </button>
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        📋
      </button>
      <Separator orientation="vertical" className="h-6" />
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        ⚔️
      </button>
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        🛡️
      </button>
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        🧪
      </button>
      <Separator orientation="vertical" className="h-6" />
      <button className="p-2 text-[var(--foreground)] hover:bg-[var(--surface-elevated)] rounded-none transition-colors">
        ⚙️
      </button>
    </div>
  ),
};

/**
 * Card with multiple sections
 */
export const CardSections: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-4">
      <div>
        <div className="text-sm font-pixel text-[var(--foreground)]">Elara the Swift</div>
        <div className="text-xs text-[var(--foreground-muted)]">Level 5 Rogue</div>
      </div>

      <Separator />

      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="flex justify-between">
          <span className="text-[var(--foreground-muted)]">HP</span>
          <span className="font-mono text-green-400">32/45</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--foreground-muted)]">AC</span>
          <span className="font-mono text-[var(--foreground)]">16</span>
        </div>
      </div>

      <Separator />

      <div className="text-xs text-[var(--foreground-muted)]">
        Proficiencies: Stealth, Perception, Acrobatics
      </div>
    </div>
  ),
};

/**
 * Custom styled separator
 */
export const CustomStyled: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="text-sm text-[var(--foreground)]">Default thickness (2px)</div>
      <Separator />

      <div className="text-sm text-[var(--foreground)]">Thicker (4px)</div>
      <Separator className="h-1" />

      <div className="text-sm text-[var(--foreground)]">Colored (accent)</div>
      <Separator className="bg-[var(--accent)]" />

      <div className="text-sm text-[var(--foreground)]">Dotted style</div>
      <div className="h-[2px] w-full border-t-2 border-dotted border-[var(--foreground-muted)]/30" />
    </div>
  ),
};
