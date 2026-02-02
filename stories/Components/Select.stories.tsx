import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { Select } from "../../apps/web/src/components/ui/select";
import { Label } from "../../apps/web/src/components/ui/label";

/**
 * Select is a dropdown component with GlyphKit pixel-perfect theming.
 * Supports pixel variant styling and all standard select attributes.
 */
const meta: Meta<typeof Select> = {
  title: "Components/Select",
  component: Select,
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
    disabled: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof Select>;

/**
 * Default select with GlyphKit theming
 */
export const Default: Story = {
  render: () => (
    <Select>
      <option value="">Select a class...</option>
      <option value="fighter">Fighter</option>
      <option value="rogue">Rogue</option>
      <option value="wizard">Wizard</option>
      <option value="cleric">Cleric</option>
    </Select>
  ),
};

/**
 * Pixel-perfect retro variant
 */
export const PixelVariant: Story = {
  render: () => (
    <Select variant="pixel" pixelFont>
      <option value="">SELECT CLASS...</option>
      <option value="fighter">FIGHTER</option>
      <option value="rogue">ROGUE</option>
      <option value="wizard">WIZARD</option>
      <option value="cleric">CLERIC</option>
    </Select>
  ),
};

/**
 * Select with label
 */
export const WithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="class-select">Character Class</Label>
      <Select id="class-select">
        <option value="">Select a class...</option>
        <option value="fighter">Fighter</option>
        <option value="rogue">Rogue</option>
        <option value="wizard">Wizard</option>
        <option value="cleric">Cleric</option>
      </Select>
    </div>
  ),
};

/**
 * Pixel select with pixel label
 */
export const PixelWithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="race" variant="pixel" required>
        Race
      </Label>
      <Select id="race" variant="pixel" pixelFont>
        <option value="">SELECT RACE...</option>
        <option value="human">HUMAN</option>
        <option value="elf">ELF</option>
        <option value="dwarf">DWARF</option>
        <option value="halfling">HALFLING</option>
      </Select>
    </div>
  ),
};

/**
 * Disabled select
 */
export const Disabled: Story = {
  render: () => (
    <Select disabled>
      <option value="locked">Locked Option</option>
    </Select>
  ),
};

/**
 * Controlled select
 */
export const Controlled: Story = {
  render: () => {
    const [value, setValue] = useState("");

    return (
      <div className="space-y-4">
        <Select
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">Select difficulty...</option>
          <option value="easy">Easy</option>
          <option value="normal">Normal</option>
          <option value="hard">Hard</option>
          <option value="nightmare">Nightmare</option>
        </Select>
        <div className="text-sm text-[var(--foreground-muted)]">
          Selected: <span className="text-[var(--foreground)]">{value || "(none)"}</span>
        </div>
      </div>
    );
  },
};

/**
 * Character creation form with multiple selects
 */
export const CharacterForm: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-4">
      <div className="text-sm font-pixel text-[var(--foreground)] mb-4">CREATE CHARACTER</div>

      <div className="space-y-2">
        <Label htmlFor="form-race" variant="pixel" required>
          Race
        </Label>
        <Select id="form-race" variant="pixel">
          <option value="">Select...</option>
          <option value="human">Human</option>
          <option value="elf">Elf</option>
          <option value="dwarf">Dwarf</option>
          <option value="halfling">Halfling</option>
          <option value="dragonborn">Dragonborn</option>
          <option value="tiefling">Tiefling</option>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="form-class" variant="pixel" required>
          Class
        </Label>
        <Select id="form-class" variant="pixel">
          <option value="">Select...</option>
          <option value="fighter">Fighter</option>
          <option value="rogue">Rogue</option>
          <option value="wizard">Wizard</option>
          <option value="cleric">Cleric</option>
          <option value="ranger">Ranger</option>
          <option value="paladin">Paladin</option>
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor="form-background" variant="pixel">
          Background
        </Label>
        <Select id="form-background" variant="pixel">
          <option value="">Select...</option>
          <option value="soldier">Soldier</option>
          <option value="scholar">Scholar</option>
          <option value="criminal">Criminal</option>
          <option value="noble">Noble</option>
          <option value="outlander">Outlander</option>
        </Select>
      </div>
    </div>
  ),
};

/**
 * Dice size selector
 */
export const DiceSelector: Story = {
  render: () => (
    <div className="space-y-2">
      <Label variant="pixel">Hit Dice</Label>
      <Select variant="pixel">
        <option value="d4">d4</option>
        <option value="d6">d6</option>
        <option value="d8">d8</option>
        <option value="d10">d10</option>
        <option value="d12">d12</option>
        <option value="d20">d20</option>
      </Select>
    </div>
  ),
};

/**
 * Multiple selects in a row
 */
export const MultipleInRow: Story = {
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <div className="grid grid-cols-3 gap-3">
      <div className="space-y-1">
        <Label variant="pixel" className="text-[10px]">Qty</Label>
        <Select variant="pixel" className="text-xs">
          <option value="1">1</option>
          <option value="2">2</option>
          <option value="3">3</option>
          <option value="4">4</option>
        </Select>
      </div>
      <div className="space-y-1">
        <Label variant="pixel" className="text-[10px]">Dice</Label>
        <Select variant="pixel" className="text-xs">
          <option value="d4">d4</option>
          <option value="d6">d6</option>
          <option value="d8">d8</option>
          <option value="d10">d10</option>
          <option value="d12">d12</option>
          <option value="d20">d20</option>
        </Select>
      </div>
      <div className="space-y-1">
        <Label variant="pixel" className="text-[10px]">Mod</Label>
        <Select variant="pixel" className="text-xs">
          <option value="0">+0</option>
          <option value="1">+1</option>
          <option value="2">+2</option>
          <option value="3">+3</option>
          <option value="4">+4</option>
          <option value="5">+5</option>
        </Select>
      </div>
    </div>
  ),
};
