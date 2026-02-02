import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Label } from "../../apps/web/src/components/ui/label";
import { Input } from "../../apps/web/src/components/ui/input";

/**
 * Label is a text label component with GlyphKit pixel-perfect theming.
 * Supports pixel variant styling and required field indicators.
 */
const meta: Meta<typeof Label> = {
  title: "Components/Label",
  component: Label,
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
    variant: {
      control: "select",
      options: ["default", "pixel"],
    },
    pixelFont: { control: "boolean" },
    required: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof Label>;

/**
 * Default label
 */
export const Default: Story = {
  args: {
    children: "Character Name",
  },
};

/**
 * Pixel-perfect retro variant
 */
export const PixelVariant: Story = {
  args: {
    children: "Player Name",
    variant: "pixel",
  },
};

/**
 * Required field label
 */
export const Required: Story = {
  args: {
    children: "Character Name",
    required: true,
  },
};

/**
 * Pixel variant with required indicator
 */
export const PixelRequired: Story = {
  args: {
    children: "Party Name",
    variant: "pixel",
    required: true,
  },
};

/**
 * Label with input field
 */
export const WithInput: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="char-name">Character Name</Label>
      <Input id="char-name" placeholder="Enter name..." />
    </div>
  ),
};

/**
 * Pixel label with pixel input
 */
export const PixelWithInput: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="hero" variant="pixel" required>
        Hero Name
      </Label>
      <Input id="hero" variant="pixel" pixelFont placeholder="ENTER NAME" />
    </div>
  ),
};

/**
 * Form with multiple labeled inputs
 */
export const FormExample: Story = {
  render: () => (
    <div className="space-y-4 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
      <div className="space-y-2">
        <Label htmlFor="name" variant="pixel" required>
          Name
        </Label>
        <Input id="name" variant="pixel" placeholder="Aragorn" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="class" variant="pixel" required>
          Class
        </Label>
        <Input id="class" variant="pixel" placeholder="Ranger" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="level" variant="pixel">
          Level
        </Label>
        <Input id="level" variant="pixel" type="number" placeholder="1" />
      </div>
    </div>
  ),
};

/**
 * Attribute labels in a stat block
 */
export const StatBlock: Story = {
  render: () => (
    <div className="grid grid-cols-3 gap-3 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none">
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">STR</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">16</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">+3</div>
      </div>
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">DEX</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">14</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">+2</div>
      </div>
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">CON</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">15</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">+2</div>
      </div>
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">INT</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">12</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">+1</div>
      </div>
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">WIS</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">10</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">+0</div>
      </div>
      <div className="text-center">
        <Label variant="pixel" className="text-[10px] block mb-1">CHA</Label>
        <div className="text-lg font-pixel text-[var(--foreground)]">8</div>
        <div className="text-xs font-mono text-[var(--foreground-muted)]">-1</div>
      </div>
    </div>
  ),
};
