import type { Meta, StoryObj } from "@storybook/react";
import React, { useState, useEffect, useRef } from "react";
import { GenerateInput } from "@/components/generate/generate-input";
import { SuggestionBadges } from "@/components/generate/suggestion-badges";

// No-op handler for stories - see Interactive story for actual submission feedback
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const onSubmitAction = (value: string) => {};

/**
 * GenerateInput is the main text input for world generation.
 * Features a textarea with submit button and loading state.
 */
const meta: Meta<typeof GenerateInput> = {
  title: "9 Features/WorldGeneration/GenerateInput",
  component: GenerateInput,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    disabled: { control: "boolean" },
    placeholder: { control: "text" },
    onSubmit: { action: "onSubmit" },
  },
};

export default meta;
type Story = StoryObj<typeof GenerateInput>;

/**
 * Default state - ready for input
 */
export const Default: Story = {
  args: {
    onSubmit: onSubmitAction,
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
    onSubmit: onSubmitAction,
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
    onSubmit: onSubmitAction,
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
    const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      return () => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
        }
      };
    }, []);

    const handleSubmit = (value: string) => {
      onSubmitAction(value);
      setSubmitted(value);
      setIsGenerating(true);
      timeoutRef.current = setTimeout(() => {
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
          onSubmit={onSubmitAction}
          placeholder="Describe your world..."
        />
      </div>
    );
  },
};

/**
 * Various world prompts showcase using SuggestionBadges
 */
export const WorldPromptExamples: Story = {
  render: () => {
    const [selectedSeed, setSelectedSeed] = useState("");

    const suggestions = [
      { label: "🏰 High Fantasy", seed: "A high-fantasy realm with warring kingdoms and ancient dragons" },
      { label: "☢️ Post-Apocalyptic", seed: "Post-apocalyptic wasteland with mutant creatures and scavenger tribes" },
      { label: "🔍 Victorian Mystery", seed: "Victorian-era mystery setting with occult secrets" },
      { label: "🚀 Space Opera", seed: "Space opera with warring factions across the galaxy" },
      { label: "🏯 Mythic Japan", seed: "Mythic Japan with yokai, samurai, and hidden shrines" },
    ];

    const handleSelect = (seed: string) => {
      setSelectedSeed(seed);
    };

    const handleSubmit = (value: string) => {
      onSubmitAction(value);
      setSelectedSeed("");
    };

    return (
      <div className="w-[600px] space-y-4">
        <div className="text-sm text-[var(--foreground-muted)] mb-2">Quick start with a genre:</div>
        <SuggestionBadges
          suggestions={suggestions}
          onSelect={handleSelect}
        />
        <div className="pt-4">
          <GenerateInput
            onSubmit={handleSubmit}
            placeholder={selectedSeed || "Or describe your own world..."}
          />
        </div>
      </div>
    );
  },
};
