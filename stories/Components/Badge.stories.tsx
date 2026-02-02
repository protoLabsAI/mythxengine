import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Badge } from "../../apps/web/src/components/ui/badge";

/**
 * Badge is a small status indicator with GlyphKit pixel-perfect theming.
 * Supports multiple semantic variants for different status types.
 */
const meta: Meta<typeof Badge> = {
  title: "Components/Badge",
  component: Badge,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "secondary", "success", "warning", "error", "info", "outline"],
    },
    size: {
      control: "select",
      options: ["sm", "default", "lg"],
    },
    pixelFont: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof Badge>;

/**
 * Default badge with accent color
 */
export const Default: Story = {
  args: {
    children: "Level 5",
  },
};

/**
 * Secondary badge for muted indicators
 */
export const Secondary: Story = {
  args: {
    variant: "secondary",
    children: "NPC",
  },
};

/**
 * Success badge for positive states
 */
export const Success: Story = {
  args: {
    variant: "success",
    children: "Active",
  },
};

/**
 * Warning badge for cautionary states
 */
export const Warning: Story = {
  args: {
    variant: "warning",
    children: "Bloodied",
  },
};

/**
 * Error badge for negative states
 */
export const ErrorBadge: Story = {
  args: {
    variant: "error",
    children: "Dead",
  },
};

/**
 * Info badge for informational states
 */
export const Info: Story = {
  args: {
    variant: "info",
    children: "Player",
  },
};

/**
 * Outline badge for subtle indicators
 */
export const Outline: Story = {
  args: {
    variant: "outline",
    children: "Optional",
  },
};

/**
 * All variants comparison
 */
export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="default">Default</Badge>
      <Badge variant="secondary">Secondary</Badge>
      <Badge variant="success">Success</Badge>
      <Badge variant="warning">Warning</Badge>
      <Badge variant="error">Error</Badge>
      <Badge variant="info">Info</Badge>
      <Badge variant="outline">Outline</Badge>
    </div>
  ),
};

/**
 * Size variants
 */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Badge size="sm">Small</Badge>
      <Badge size="default">Default</Badge>
      <Badge size="lg">Large</Badge>
    </div>
  ),
};

/**
 * Character class badges
 */
export const CharacterClasses: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge variant="default">Fighter</Badge>
      <Badge variant="default">Rogue</Badge>
      <Badge variant="default">Wizard</Badge>
      <Badge variant="default">Cleric</Badge>
      <Badge variant="default">Ranger</Badge>
      <Badge variant="default">Paladin</Badge>
    </div>
  ),
};

/**
 * Status badges on a character card
 */
export const CharacterStatus: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-3 w-[280px]">
      <div className="flex items-center justify-between">
        <span className="font-pixel text-[var(--foreground)]">Elara the Swift</span>
        <Badge variant="info" size="sm">Player</Badge>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-[var(--foreground-muted)]">Level 5 Rogue</span>
        <Badge variant="default" size="sm">Lvl 5</Badge>
      </div>
      <div className="flex gap-2">
        <Badge variant="warning" size="sm">Poisoned</Badge>
        <Badge variant="secondary" size="sm">Hidden</Badge>
      </div>
    </div>
  ),
};

/**
 * Combat status badges
 */
export const CombatStatus: Story = {
  render: () => (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-sm text-[var(--foreground)] w-32">Healthy</span>
        <Badge variant="success">Full HP</Badge>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-[var(--foreground)] w-32">Damaged</span>
        <Badge variant="warning">Bloodied</Badge>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-[var(--foreground)] w-32">Critical</span>
        <Badge variant="error">Near Death</Badge>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-[var(--foreground)] w-32">Down</span>
        <Badge variant="error">Unconscious</Badge>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-sm text-[var(--foreground)] w-32">Eliminated</span>
        <Badge variant="error">Dead</Badge>
      </div>
    </div>
  ),
};

/**
 * Condition badges
 */
export const Conditions: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2 max-w-[400px]">
      <Badge variant="error" size="sm">Stunned</Badge>
      <Badge variant="warning" size="sm">Poisoned</Badge>
      <Badge variant="info" size="sm">Invisible</Badge>
      <Badge variant="secondary" size="sm">Prone</Badge>
      <Badge variant="warning" size="sm">Frightened</Badge>
      <Badge variant="error" size="sm">Paralyzed</Badge>
      <Badge variant="info" size="sm">Hasted</Badge>
      <Badge variant="success" size="sm">Blessed</Badge>
    </div>
  ),
};

/**
 * Without pixel font
 */
export const WithoutPixelFont: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge pixelFont={false}>No Pixel</Badge>
      <Badge variant="success" pixelFont={false}>Success</Badge>
      <Badge variant="warning" pixelFont={false}>Warning</Badge>
    </div>
  ),
};

/**
 * Inline with text
 */
export const InlineWithText: Story = {
  render: () => (
    <p className="text-sm text-[var(--foreground)]">
      The <Badge size="sm">Rogue</Badge> snuck past the guards while the{" "}
      <Badge size="sm" variant="secondary">Fighter</Badge> created a distraction.
    </p>
  ),
};
