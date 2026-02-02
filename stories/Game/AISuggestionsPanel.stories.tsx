import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  AISuggestionsPanel,
  AISuggestionInline,
  type AISuggestion,
} from "../../apps/web/src/components/game/AISuggestionsPanel";

/**
 * AISuggestionsPanel displays AI-generated action suggestions in Assist mode.
 * Users can accept, modify, or ignore suggestions.
 */
const meta: Meta<typeof AISuggestionsPanel> = {
  title: "Game/AISuggestionsPanel",
  component: AISuggestionsPanel,
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj<typeof AISuggestionsPanel>;

// Sample suggestions
const mockSuggestions: AISuggestion[] = [
  {
    id: "1",
    action: "Search the bookshelf for hidden compartments",
    reasoning: "The dust patterns suggest some books have been moved recently",
    confidence: 0.85,
    category: "exploration",
  },
  {
    id: "2",
    action: "Ask the innkeeper about the stranger who left yesterday",
    reasoning: "They seemed nervous when you mentioned the robbery",
    confidence: 0.72,
    category: "dialogue",
  },
  {
    id: "3",
    action: "Ready your shield and advance cautiously",
    reasoning: "The enemy appears to be preparing a ranged attack",
    confidence: 0.91,
    category: "combat",
  },
];

/**
 * Default panel with multiple suggestions
 */
export const Default: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={mockSuggestions}
        onAccept={(id) => console.log("Accept:", id)}
        onModify={(id, text) => console.log("Modify:", id, text)}
        onIgnore={() => console.log("Ignore all")}
      />
    </div>
  ),
};

/**
 * Interactive panel with state
 */
export const Interactive: Story = {
  render: () => {
    const InteractivePanel = () => {
      const [suggestions, setSuggestions] = useState(mockSuggestions);
      const [lastAction, setLastAction] = useState<string | null>(null);

      const handleAccept = (id: string) => {
        const suggestion = suggestions.find((s) => s.id === id);
        setLastAction(`Accepted: ${suggestion?.action}`);
        setSuggestions((prev) => prev.filter((s) => s.id !== id));
      };

      const handleModify = (id: string, text: string) => {
        setLastAction(`Modified: ${text}`);
        setSuggestions((prev) => prev.filter((s) => s.id !== id));
      };

      const handleIgnore = () => {
        setLastAction("Ignored all suggestions");
        setSuggestions([]);
      };

      return (
        <div className="w-96 space-y-4">
          <AISuggestionsPanel
            suggestions={suggestions}
            onAccept={handleAccept}
            onModify={handleModify}
            onIgnore={handleIgnore}
          />
          {lastAction && (
            <div className="p-2 bg-gray-800 rounded text-xs text-green-400">
              {lastAction}
            </div>
          )}
          {suggestions.length === 0 && (
            <button
              type="button"
              onClick={() => setSuggestions(mockSuggestions)}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              Reset suggestions
            </button>
          )}
        </div>
      );
    };
    return <InteractivePanel />;
  },
};

/**
 * Loading state
 */
export const Loading: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={[]}
        onAccept={() => {}}
        onModify={() => {}}
        onIgnore={() => {}}
        isLoading={true}
      />
    </div>
  ),
};

/**
 * Single suggestion
 */
export const SingleSuggestion: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={[mockSuggestions[0]]}
        onAccept={(id) => console.log("Accept:", id)}
        onModify={(id, text) => console.log("Modify:", id, text)}
        onIgnore={() => console.log("Ignore")}
      />
    </div>
  ),
};

/**
 * High confidence suggestions
 */
export const HighConfidence: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={[
          {
            id: "1",
            action: "Cast Healing Word on the fallen fighter",
            reasoning: "Critical health, high priority target",
            confidence: 0.95,
            category: "action",
          },
          {
            id: "2",
            action: "Move to cover behind the pillar",
            reasoning: "Multiple ranged enemies in line of sight",
            confidence: 0.88,
            category: "combat",
          },
        ]}
        onAccept={(id) => console.log("Accept:", id)}
        onModify={(id, text) => console.log("Modify:", id, text)}
        onIgnore={() => console.log("Ignore")}
      />
    </div>
  ),
};

/**
 * Low confidence suggestions
 */
export const LowConfidence: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={[
          {
            id: "1",
            action: "Try bluffing your way past the guard",
            reasoning: "Low chance of success but minimal risk",
            confidence: 0.35,
            category: "dialogue",
          },
          {
            id: "2",
            action: "Check if the lever does anything",
            reasoning: "Unknown mechanism, could be anything",
            confidence: 0.45,
            category: "exploration",
          },
        ]}
        onAccept={(id) => console.log("Accept:", id)}
        onModify={(id, text) => console.log("Modify:", id, text)}
        onIgnore={() => console.log("Ignore")}
      />
    </div>
  ),
};

/**
 * Inline suggestion variant
 */
export const InlineVariant: Story = {
  render: () => (
    <div className="space-y-2">
      <h3 className="text-xs text-gray-500">Inline suggestions:</h3>
      {mockSuggestions.map((suggestion) => (
        <AISuggestionInline
          key={suggestion.id}
          suggestion={suggestion}
          onAccept={() => console.log("Accept:", suggestion.id)}
        />
      ))}
    </div>
  ),
};

/**
 * In chat context
 */
export const InChatContext: Story = {
  render: () => (
    <div className="w-[600px] bg-gray-900 border border-gray-800 rounded-lg">
      {/* Suggestions at top */}
      <div className="p-3 border-b border-gray-800">
        <AISuggestionsPanel
          suggestions={mockSuggestions.slice(0, 2)}
          onAccept={(id) => console.log("Accept:", id)}
          onModify={(id, text) => console.log("Modify:", id, text)}
          onIgnore={() => console.log("Ignore")}
        />
      </div>

      {/* Chat messages */}
      <div className="p-4 space-y-3">
        <div className="text-sm">
          <span className="text-blue-400 font-medium">GM:</span>
          <span className="text-gray-300 ml-2">
            The ancient library stretches before you, dusty tomes lining endless shelves.
          </span>
        </div>
        <div className="text-sm">
          <span className="text-green-400 font-medium">Elara:</span>
          <span className="text-gray-300 ml-2">
            I carefully examine the room, looking for anything out of place.
          </span>
        </div>
      </div>

      {/* Input */}
      <div className="p-3 border-t border-gray-800">
        <input
          type="text"
          placeholder="Type your action..."
          className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-sm"
        />
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};

/**
 * Empty state (no suggestions)
 */
export const Empty: Story = {
  render: () => (
    <div className="w-96">
      <AISuggestionsPanel
        suggestions={[]}
        onAccept={() => {}}
        onModify={() => {}}
        onIgnore={() => {}}
      />
      <p className="text-xs text-gray-500 mt-2">
        (Panel renders nothing when empty)
      </p>
    </div>
  ),
};
