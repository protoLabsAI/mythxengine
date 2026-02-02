import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { Input } from "../../apps/web/src/components/ui/input";
import { Label } from "../../apps/web/src/components/ui/label";

/**
 * Input is a text input component with GlyphKit pixel-perfect theming.
 * Supports all standard HTML input attributes plus pixel variant styling.
 */
const meta: Meta<typeof Input> = {
  title: "Components/Input",
  component: Input,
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
    type: {
      control: "select",
      options: ["text", "password", "email", "number", "search", "tel", "url"],
    },
    variant: {
      control: "select",
      options: ["default", "pixel"],
    },
    disabled: { control: "boolean" },
    pixelFont: { control: "boolean" },
    placeholder: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof Input>;

/**
 * Default text input with GlyphKit theming
 */
export const Default: Story = {
  args: {
    type: "text",
    placeholder: "Enter text...",
  },
};

/**
 * Pixel-perfect retro variant with sharp edges and 2px border
 */
export const PixelVariant: Story = {
  args: {
    type: "text",
    variant: "pixel",
    pixelFont: true,
    placeholder: "ENTER NAME...",
  },
};

/**
 * Input with label using GlyphKit components
 */
export const WithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="name">Character Name</Label>
      <Input id="name" placeholder="Enter your character's name" />
    </div>
  ),
};

/**
 * Pixel-style input with pixel-style label
 */
export const PixelWithLabel: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="char" variant="pixel" required>
        Character Name
      </Label>
      <Input id="char" variant="pixel" pixelFont placeholder="ARAGORN" />
    </div>
  ),
};

/**
 * Password input
 */
export const Password: Story = {
  args: {
    type: "password",
    placeholder: "Enter password",
  },
};

/**
 * Disabled input
 */
export const Disabled: Story = {
  args: {
    disabled: true,
    value: "Cannot edit this",
    placeholder: "Disabled input",
  },
};

/**
 * Number input
 */
export const NumberInput: Story = {
  args: {
    type: "number",
    placeholder: "Enter a number",
    min: 0,
    max: 100,
  },
};

/**
 * Search input
 */
export const Search: Story = {
  args: {
    type: "search",
    placeholder: "Search...",
  },
};

/**
 * Email input
 */
export const Email: Story = {
  args: {
    type: "email",
    placeholder: "email@example.com",
  },
};

/**
 * Interactive controlled input
 */
export const Controlled: Story = {
  render: () => {
    const [value, setValue] = useState("");

    return (
      <div className="space-y-4">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Type something..."
        />
        <div className="text-sm text-[var(--foreground-muted)]">
          Value: <span className="text-[var(--foreground)]">{value || "(empty)"}</span>
        </div>
        <div className="text-sm text-[var(--foreground-muted)]">
          Length: <span className="text-[var(--foreground)]">{value.length}</span>
        </div>
      </div>
    );
  },
};

/**
 * Form with multiple inputs using GlyphKit styling
 */
export const FormExample: Story = {
  render: () => (
    <form className="w-[350px] space-y-4 p-4 bg-[var(--surface)] rounded-none border-2 border-[var(--foreground-muted)]/30">
      <div className="space-y-2">
        <Label htmlFor="char-name" variant="pixel">
          Character Name
        </Label>
        <Input id="char-name" variant="pixel" placeholder="Aragorn" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="char-class" variant="pixel">
          Class
        </Label>
        <Input id="char-class" variant="pixel" placeholder="Ranger" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-2">
          <Label htmlFor="str" variant="pixel" className="text-[10px]">
            STR
          </Label>
          <Input id="str" type="number" variant="pixel" placeholder="10" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="dex" variant="pixel" className="text-[10px]">
            DEX
          </Label>
          <Input id="dex" type="number" variant="pixel" placeholder="10" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="con" variant="pixel" className="text-[10px]">
            CON
          </Label>
          <Input id="con" type="number" variant="pixel" placeholder="10" />
        </div>
      </div>

      <button
        type="button"
        className="w-full py-2 bg-[var(--primary)] text-white rounded-none border-2 border-[var(--primary)] font-pixel text-sm hover:brightness-110 transition-all"
      >
        CREATE CHARACTER
      </button>
    </form>
  ),
};

/**
 * Input sizes comparison
 */
export const Sizes: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Default (h-9)</div>
        <Input placeholder="Default size" className="w-[300px]" />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Small (h-8)</div>
        <Input placeholder="Small size" className="w-[300px] h-8 text-xs" />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-[var(--foreground-muted)] font-pixel">Large (h-11)</div>
        <Input placeholder="Large size" className="w-[300px] h-11 text-base" />
      </div>
    </div>
  ),
};

/**
 * Input with icon (simulated)
 */
export const WithIcon: Story = {
  render: () => (
    <div className="relative">
      <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--foreground-muted)]">
        🔍
      </span>
      <Input placeholder="Search characters..." className="pl-10" aria-label="Search" />
    </div>
  ),
};

/**
 * Input with error state
 */
export const ErrorState: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="error-input">Email Address</Label>
      <Input
        id="error-input"
        type="email"
        placeholder="email@example.com"
        defaultValue="invalid-email"
        className="border-[var(--error)] focus:border-[var(--error)] focus:ring-[var(--error)]"
      />
      <p className="text-xs text-[var(--error)]">Please enter a valid email address</p>
    </div>
  ),
};

/**
 * Required input with indicator
 */
export const Required: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="required-input" required>
        Character Name
      </Label>
      <Input
        id="required-input"
        placeholder="Enter your character's name"
        required
      />
    </div>
  ),
};

/**
 * Read-only input (selectable but not editable)
 */
export const ReadOnly: Story = {
  render: () => (
    <div className="space-y-2">
      <Label htmlFor="readonly-input">Session ID</Label>
      <Input
        id="readonly-input"
        value="abc-123-xyz-789"
        readOnly
        className="bg-[var(--surface-elevated)] cursor-default"
      />
      <p className="text-xs text-[var(--foreground-muted)]">This value can be selected and copied but not edited</p>
    </div>
  ),
};
