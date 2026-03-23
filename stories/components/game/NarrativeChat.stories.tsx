import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { UIMessage } from "ai";
import { NarrativeChat } from "@/components/game/NarrativeChat";

/**
 * NarrativeChat is the story-text panel in the split-pane game view.
 *
 * Renders narrative text, interactive UI elements (dialogue, combat, choices),
 * and inline dice results. Filters out all system messages and internal
 * tool call details. Includes auto-scroll-to-bottom and player input bar.
 *
 * Wrapped in a GlyphKit PixelWindow frame.
 */
const meta: Meta<typeof NarrativeChat> = {
  title: "Components/Game/NarrativeChat",
  component: NarrativeChat,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-screen bg-[var(--background)] p-4">
        <div className="h-full max-w-2xl mx-auto">
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    sendMessage: async () => {},
    stop: () => {},
    addToolOutput: async () => {},
    isStreaming: false,
    status: "ready",
    playMode: "interactive",
    onTogglePlayMode: async () => {},
    isMyTurn: false,
  },
};

export default meta;
type Story = StoryObj<typeof NarrativeChat>;

// ─── Mock Messages ──────────────────────────────────────────────────────────

const emptyMessages: UIMessage[] = [];

const explorationMessages: UIMessage[] = [
  {
    id: "sys-1",
    role: "user",
    content: "[SYSTEM:START]",
    parts: [{ type: "text", text: "[SYSTEM:START]" }],
  },
  {
    id: "gm-1",
    role: "assistant",
    content:
      "You stand at the entrance to the Darkwood Forest. Ancient trees loom overhead, their gnarled branches blocking most of the sunlight. A narrow path winds deeper into the shadows.",
    parts: [
      {
        type: "text",
        text: "You stand at the entrance to the Darkwood Forest. Ancient trees loom overhead, their gnarled branches blocking most of the sunlight. A narrow path winds deeper into the shadows.",
      },
    ],
  },
  {
    id: "user-1",
    role: "user",
    content: "I draw my sword and scout ahead carefully.",
    parts: [{ type: "text", text: "I draw my sword and scout ahead carefully." }],
  },
  {
    id: "gm-2",
    role: "assistant",
    content:
      "You creep through the dense foliage, blade drawn. The forest floor is carpeted with fallen leaves. Ahead, you spot a small clearing where three goblins huddle around a campfire. They haven't noticed you yet. What do you do?",
    parts: [
      {
        type: "text",
        text: "You creep through the dense foliage, blade drawn. The forest floor is carpeted with fallen leaves. Ahead, you spot a small clearing where three goblins huddle around a campfire. They haven't noticed you yet. What do you do?",
      },
    ],
  },
];

const systemFilteredMessages: UIMessage[] = [
  {
    id: "sys-cmd-1",
    role: "user",
    content: "[SYSTEM:SET_PLAY_MODE] mode=interactive",
    parts: [{ type: "text", text: "[SYSTEM:SET_PLAY_MODE] mode=interactive" }],
  },
  {
    id: "sys-msg-1",
    role: "system",
    content: "System: Combat initiated. Roll for initiative.",
    parts: [{ type: "text", text: "System: Combat initiated. Roll for initiative." }],
  },
  {
    id: "gm-1",
    role: "assistant",
    content:
      "The goblin chieftain snarls and lunges toward you! Steel rings as the battle begins.",
    parts: [
      {
        type: "text",
        text: "The goblin chieftain snarls and lunges toward you! Steel rings as the battle begins.",
      },
    ],
  },
];

const longScrollMessages: UIMessage[] = Array.from({ length: 12 }, (_, i) => ({
  id: `msg-${i}`,
  role: i % 2 === 0 ? ("assistant" as const) : ("user" as const),
  content:
    i % 2 === 0
      ? `The Game Master narrates the ${i + 1}th event of your adventure. The world unfolds around you in vivid detail.`
      : `I take action number ${i + 1} and see what happens next.`,
  parts: [
    {
      type: "text" as const,
      text:
        i % 2 === 0
          ? `The Game Master narrates the ${i + 1}th event of your adventure. The world unfolds around you in vivid detail.`
          : `I take action number ${i + 1} and see what happens next.`,
    },
  ],
}));

// ─── Stories ─────────────────────────────────────────────────────────────────

/** Empty state — shows adventure awaits placeholder */
export const Empty: Story = {
  args: {
    messages: emptyMessages,
  },
};

/** Active exploration with story text and player input */
export const Exploration: Story = {
  args: {
    messages: explorationMessages,
  },
};

/**
 * System messages filtered — [SYSTEM:...] user messages and system role
 * messages are hidden from the narrative. Only GM text is shown.
 */
export const SystemMessagesFiltered: Story = {
  name: "System Messages Filtered",
  args: {
    messages: systemFilteredMessages,
  },
};

/** Long conversation — auto-scroll to bottom on load */
export const LongScrolled: Story = {
  name: "Long (Auto-scrolled)",
  args: {
    messages: longScrollMessages,
  },
};

/** Streaming / GM thinking state */
export const Streaming: Story = {
  args: {
    messages: explorationMessages,
    isStreaming: true,
    status: "streaming",
  },
};

/** Auto mode active — mode toggle shows ◉ Auto */
export const AutoMode: Story = {
  name: "Auto Mode Active",
  args: {
    messages: explorationMessages,
    playMode: "auto",
  },
};

/** Player's combat turn — placeholder shows combat prompt */
export const CombatTurn: Story = {
  name: "Combat Turn (My Turn)",
  args: {
    messages: explorationMessages,
    isMyTurn: true,
  },
};
