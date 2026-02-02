import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { Textarea } from "../../apps/web/src/components/ui/textarea";
import { Label } from "../../apps/web/src/components/ui/label";

/**
 * Textarea is a multi-line text input with GlyphKit pixel-perfect theming.
 * Supports pixel variant styling and all standard textarea attributes.
 */
const meta: Meta<typeof Textarea> = {
  title: "Components/Textarea",
  component: Textarea,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[350px] bg-[var(--background)] p-4">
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
    placeholder: { control: "text" },
    rows: { control: "number" },
  },
};

export default meta;
type Story = StoryObj<typeof Textarea>;

/**
 * Default textarea with GlyphKit theming
 */
export const Default: Story = {
  args: {
    placeholder: "Enter description...",
  },
};

/**
 * Pixel-perfect retro variant
 */
export const PixelVariant: Story = {
  args: {
    variant: "pixel",
    pixelFont: true,
    placeholder: "ENTER BACKSTORY...",
  },
};

/**
 * Textarea with label
 */
export const WithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="backstory">Character Backstory</Label>
      <Textarea id="backstory" placeholder="Describe your character's history..." rows={5} />
    </div>
  ),
};

/**
 * Pixel textarea with pixel label
 */
export const PixelWithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="lore" variant="pixel" required>
        World Lore
      </Label>
      <Textarea
        id="lore"
        variant="pixel"
        pixelFont
        placeholder="DESCRIBE THE WORLD..."
        rows={5}
      />
    </div>
  ),
};

/**
 * Disabled textarea
 */
export const Disabled: Story = {
  args: {
    disabled: true,
    value: "This content cannot be edited",
    placeholder: "Disabled textarea",
  },
};

/**
 * Controlled textarea with character count
 */
export const WithCharacterCount: Story = {
  render: () => {
    const [value, setValue] = useState("");
    const maxLength = 500;

    return (
      <div className="space-y-2">
        <Label htmlFor="notes" variant="pixel">
          Session Notes
        </Label>
        <Textarea
          id="notes"
          variant="pixel"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Enter notes..."
          maxLength={maxLength}
          rows={5}
        />
        <div className="text-xs text-[var(--foreground-muted)] text-right font-mono">
          {value.length} / {maxLength}
        </div>
      </div>
    );
  },
};

/**
 * Textarea sizes comparison
 */
export const Sizes: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Small (3 rows)</div>
        <Textarea placeholder="Small textarea" rows={3} />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Medium (5 rows)</div>
        <Textarea placeholder="Medium textarea" rows={5} />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Large (8 rows)</div>
        <Textarea placeholder="Large textarea" rows={8} />
      </div>
    </div>
  ),
};

/**
 * GM Notes textarea
 */
export const GMNotes: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-3">
      <div className="flex items-center justify-between">
        <Label variant="pixel">GM Notes</Label>
        <span className="text-[10px] font-pixel text-[var(--foreground-muted)]">PRIVATE</span>
      </div>
      <Textarea
        variant="pixel"
        placeholder="Secret notes only the GM can see..."
        rows={6}
        defaultValue="The merchant is actually a polymorphed dragon. The party doesn't know yet that he's been watching them since they entered the city. He will reveal himself if they try to steal from his shop."
      />
    </div>
  ),
};

/**
 * Character description textarea
 */
export const CharacterDescription: Story = {
  render: () => (
    <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none space-y-4">
      <div className="text-sm font-pixel text-[var(--foreground)]">Elara the Swift</div>

      <div className="space-y-2">
        <Label variant="pixel" className="text-[10px]">Appearance</Label>
        <Textarea
          variant="pixel"
          rows={3}
          defaultValue="A lithe half-elf with silver-streaked black hair tied in a practical braid. Her eyes are an unusual amber color that seem to catch the light."
        />
      </div>

      <div className="space-y-2">
        <Label variant="pixel" className="text-[10px]">Personality</Label>
        <Textarea
          variant="pixel"
          rows={3}
          defaultValue="Quick-witted and observant, Elara prefers to watch and listen before acting. She has a dry sense of humor and a weakness for ancient riddles."
        />
      </div>
    </div>
  ),
};

/**
 * Error state textarea
 */
export const ErrorState: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="error-textarea">Description</Label>
      <Textarea
        id="error-textarea"
        placeholder="Enter description..."
        defaultValue="Too short"
        className="border-[var(--error)] focus:border-[var(--error)] focus:ring-[var(--error)]"
      />
      <p className="text-xs text-[var(--error)]">Description must be at least 20 characters</p>
    </div>
  ),
};
