import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { SuggestionBadges } from "../../apps/web/src/components/generate/suggestion-badges";

/**
 * SuggestionBadges displays clickable suggestion pills for quick world generation.
 * Each badge triggers onSelect with a predefined seed text.
 */
const meta: Meta<typeof SuggestionBadges> = {
  title: "Generate/SuggestionBadges",
  component: SuggestionBadges,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    disabled: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof SuggestionBadges>;

/**
 * Default suggestions
 */
const defaultSuggestions = [
  { label: "🏰 High Fantasy", seed: "A high-fantasy realm with warring kingdoms and ancient dragons" },
  { label: "🔮 Dark Fantasy", seed: "A grim dark fantasy world where hope is scarce and evil lurks everywhere" },
  { label: "⚙️ Steampunk", seed: "A Victorian steampunk city powered by magical ley lines" },
  { label: "🚀 Space Opera", seed: "A galactic empire torn by civil war and ancient alien threats" },
  { label: "🗡️ Sword & Sorcery", seed: "A brutal world of mercenaries, sorcerers, and cursed artifacts" },
];

/**
 * Default state - interactive badges
 */
export const Default: Story = {
  args: {
    suggestions: defaultSuggestions,
    onSelect: (seed) => console.log("Selected:", seed),
    disabled: false,
  },
};

/**
 * Disabled state - during generation
 */
export const Disabled: Story = {
  args: {
    suggestions: defaultSuggestions,
    onSelect: (seed) => console.log("Selected:", seed),
    disabled: true,
  },
};

/**
 * Different genres
 */
export const GenreSuggestions: Story = {
  args: {
    suggestions: [
      { label: "🏯 Mythic Japan", seed: "Feudal Japan with yokai, samurai, and hidden shrines" },
      { label: "🌵 Weird West", seed: "Supernatural Wild West with gunslingers and demons" },
      { label: "🏛️ Ancient Greece", seed: "Mythological Greece with gods, heroes, and monsters" },
      { label: "🧛 Gothic Horror", seed: "Victorian gothic setting with vampires and secret societies" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};

/**
 * Tone-based suggestions
 */
export const ToneSuggestions: Story = {
  args: {
    suggestions: [
      { label: "🌟 Heroic", seed: "A world of epic heroes and noble quests" },
      { label: "⚔️ Gritty", seed: "A harsh, morally gray world of survival" },
      { label: "🎭 Whimsical", seed: "A fantastical land of wonder and absurdity" },
      { label: "💀 Grimdark", seed: "A nihilistic world where suffering is constant" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};

/**
 * Small set of suggestions
 */
export const FewSuggestions: Story = {
  args: {
    suggestions: [
      { label: "🏰 Fantasy", seed: "Classic fantasy with magic and monsters" },
      { label: "🔬 Sci-Fi", seed: "Futuristic science fiction setting" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};

/**
 * Many suggestions
 */
export const ManySuggestions: Story = {
  args: {
    suggestions: [
      { label: "🏰 High Fantasy", seed: "A high-fantasy realm with warring kingdoms" },
      { label: "🔮 Dark Fantasy", seed: "A grim dark fantasy world" },
      { label: "⚙️ Steampunk", seed: "Victorian steampunk city" },
      { label: "🚀 Space Opera", seed: "Galactic empire torn by war" },
      { label: "🗡️ Sword & Sorcery", seed: "Brutal world of mercenaries" },
      { label: "🏯 Mythic Japan", seed: "Feudal Japan with yokai" },
      { label: "🌵 Weird West", seed: "Supernatural Wild West" },
      { label: "🧛 Gothic Horror", seed: "Victorian gothic setting" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};

/**
 * Interactive demo with selection feedback
 */
export const Interactive: Story = {
  render: () => {
    const [selected, setSelected] = useState<string | null>(null);

    return (
      <div className="space-y-6">
        <SuggestionBadges
          suggestions={defaultSuggestions}
          onSelect={setSelected}
        />
        {selected && (
          <div className="p-4 bg-gray-800 rounded-lg max-w-md">
            <div className="text-xs text-gray-500 mb-1">Selected seed:</div>
            <div className="text-gray-200 text-sm">{selected}</div>
          </div>
        )}
      </div>
    );
  },
};

/**
 * With longer labels
 */
export const LongLabels: Story = {
  args: {
    suggestions: [
      { label: "🏰 Classic High Fantasy Adventure", seed: "A high-fantasy realm" },
      { label: "⚙️ Clockwork & Steam", seed: "A steampunk world" },
      { label: "🌌 Far Future Space Exploration", seed: "A space opera setting" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};

/**
 * Plain text labels (no emoji)
 */
export const PlainLabels: Story = {
  args: {
    suggestions: [
      { label: "Fantasy", seed: "A fantasy world" },
      { label: "Sci-Fi", seed: "A science fiction setting" },
      { label: "Horror", seed: "A horror setting" },
      { label: "Mystery", seed: "A mystery setting" },
    ],
    onSelect: (seed) => console.log("Selected:", seed),
  },
};
