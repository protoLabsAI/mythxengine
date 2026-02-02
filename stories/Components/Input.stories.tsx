import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { Input } from "../../apps/web/src/components/ui/input";

/**
 * Input is a basic text input component with consistent styling.
 * Supports all standard HTML input attributes.
 */
const meta: Meta<typeof Input> = {
  title: "Components/Input",
  component: Input,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    type: {
      control: "select",
      options: ["text", "password", "email", "number", "search", "tel", "url"],
    },
    disabled: { control: "boolean" },
    placeholder: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof Input>;

/**
 * Default text input
 */
export const Default: Story = {
  args: {
    type: "text",
    placeholder: "Enter text...",
  },
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
};

/**
 * Input with label
 */
export const WithLabel: Story = {
  render: () => (
    <div className="w-[300px] space-y-2">
      <label htmlFor="name" className="text-sm text-gray-300">
        Character Name
      </label>
      <Input id="name" placeholder="Enter your character's name" />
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
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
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
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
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
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
};

/**
 * Search input
 */
export const Search: Story = {
  args: {
    type: "search",
    placeholder: "Search...",
  },
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
};

/**
 * Email input
 */
export const Email: Story = {
  args: {
    type: "email",
    placeholder: "email@example.com",
  },
  render: (args) => (
    <div className="w-[300px]">
      <Input {...args} />
    </div>
  ),
};

/**
 * Interactive controlled input
 */
export const Controlled: Story = {
  render: () => {
    const [value, setValue] = useState("");

    return (
      <div className="w-[300px] space-y-4">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Type something..."
        />
        <div className="text-sm text-gray-400">
          Value: <span className="text-gray-200">{value || "(empty)"}</span>
        </div>
        <div className="text-sm text-gray-400">
          Length: <span className="text-gray-200">{value.length}</span>
        </div>
      </div>
    );
  },
};

/**
 * Form with multiple inputs
 */
export const FormExample: Story = {
  render: () => (
    <form className="w-[350px] space-y-4 p-4 bg-gray-800 rounded-lg">
      <div className="space-y-2">
        <label htmlFor="char-name" className="text-sm text-gray-300">
          Character Name
        </label>
        <Input id="char-name" placeholder="Aragorn" />
      </div>

      <div className="space-y-2">
        <label htmlFor="char-class" className="text-sm text-gray-300">
          Class
        </label>
        <Input id="char-class" placeholder="Ranger" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-2">
          <label htmlFor="str" className="text-xs text-gray-400">
            STR
          </label>
          <Input id="str" type="number" placeholder="10" />
        </div>
        <div className="space-y-2">
          <label htmlFor="dex" className="text-xs text-gray-400">
            DEX
          </label>
          <Input id="dex" type="number" placeholder="10" />
        </div>
        <div className="space-y-2">
          <label htmlFor="con" className="text-xs text-gray-400">
            CON
          </label>
          <Input id="con" type="number" placeholder="10" />
        </div>
      </div>

      <button
        type="submit"
        className="w-full py-2 bg-purple-600 text-white rounded hover:bg-purple-700"
        onClick={(e) => e.preventDefault()}
      >
        Create Character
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
        <div className="text-xs text-gray-500">Default (h-9)</div>
        <Input placeholder="Default size" className="w-[300px]" />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-gray-500">Small (h-8)</div>
        <Input placeholder="Small size" className="w-[300px] h-8 text-xs" />
      </div>
      <div className="space-y-1">
        <div className="text-xs text-gray-500">Large (h-11)</div>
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
    <div className="w-[300px] relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
        🔍
      </span>
      <Input placeholder="Search characters..." className="pl-10" />
    </div>
  ),
};
