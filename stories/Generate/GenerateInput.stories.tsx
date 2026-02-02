import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { GenerateInput } from "../../apps/web/src/components/generate/generate-input";

/**
 * GenerateInput is the main text input for world generation.
 * Features a textarea with submit button and loading state.
 */
const meta: Meta<typeof GenerateInput> = {
  title: "Generate/GenerateInput",
  component: GenerateInput,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    disabled: { control: "boolean" },
    placeholder: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof GenerateInput>;

/**
 * Default state - ready for input
 */
export const Default: Story = {
  args: {
    onSubmit: (value) => console.log("Submitted:", value),
    placeholder: "Describe your world...",
    disabled: false,
  },
  render: (args) => (
    <div className="w-[600px]">
      <GenerateInput {...args} />
    </div>
  ),
};

/**
 * Disabled state - during generation
 */
export const Disabled: Story = {
  args: {
    onSubmit: (value) => console.log("Submitted:", value),
    placeholder: "Describe your world...",
    disabled: true,
  },
  render: (args) => (
    <div className="w-[600px]">
      <GenerateInput {...args} />
    </div>
  ),
};

/**
 * Custom placeholder text
 */
export const CustomPlaceholder: Story = {
  args: {
    onSubmit: (value) => console.log("Submitted:", value),
    placeholder: "A dark fantasy realm where ancient gods still walk among mortals...",
    disabled: false,
  },
  render: (args) => (
    <div className="w-[600px]">
      <GenerateInput {...args} />
    </div>
  ),
};

/**
 * Interactive example showing submit behavior
 */
export const Interactive: Story = {
  render: () => {
    const [submitted, setSubmitted] = useState<string | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    const handleSubmit = (value: string) => {
      setSubmitted(value);
      setIsGenerating(true);
      setTimeout(() => {
        setIsGenerating(false);
      }, 2000);
    };

    return (
      <div className="w-[600px] space-y-4">
        <GenerateInput
          onSubmit={handleSubmit}
          disabled={isGenerating}
          placeholder="Describe your world..."
        />
        {submitted && (
          <div className="p-4 bg-gray-800 rounded-lg">
            <div className="text-xs text-gray-500 mb-1">Submitted:</div>
            <div className="text-gray-200 text-sm">{submitted}</div>
          </div>
        )}
      </div>
    );
  },
};

/**
 * With example world description
 */
export const WithExampleText: Story = {
  render: () => {
    return (
      <div className="w-[600px]">
        <div className="text-sm text-gray-400 mb-2">
          Try editing and submitting this example:
        </div>
        <GenerateInput
          onSubmit={(v) => console.log("Submitted:", v)}
          placeholder="Describe your world..."
        />
      </div>
    );
  },
};

/**
 * Various world prompts showcase
 */
export const WorldPromptExamples: Story = {
  render: () => {
    const examples = [
      "A high-fantasy realm with warring kingdoms and ancient dragons",
      "Post-apocalyptic wasteland with mutant creatures and scavenger tribes",
      "Victorian-era mystery setting with occult secrets",
      "Space opera with warring factions across the galaxy",
      "Mythic Japan with yokai, samurai, and hidden shrines",
    ];

    return (
      <div className="w-[600px] space-y-4">
        <div className="text-sm text-gray-400 mb-2">Example world prompts:</div>
        {examples.map((example, i) => (
          <div key={i} className="p-3 bg-gray-800/50 rounded border border-gray-700 text-sm text-gray-300">
            {example}
          </div>
        ))}
        <div className="pt-4">
          <GenerateInput
            onSubmit={(v) => console.log("Submitted:", v)}
            placeholder="Or describe your own world..."
          />
        </div>
      </div>
    );
  },
};
