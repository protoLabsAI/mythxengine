import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelUserMessage } from "@/components/chat/PixelUserMessage";
import { PixelAssistantMessage } from "@/components/chat/PixelAssistantMessage";

/**
 * Pixel-art styled message bubbles for the GlyphKit chat system.
 *
 * These components render individual user/GM messages with retro
 * pixel-art styling: hard borders, pixel fonts, stepped animations.
 */
const meta: Meta = {
  title: "4 Game/Chat/PixelMessages",
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div
        style={{
          width: 480,
          padding: "16px",
          background: "var(--background)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <Story />
      </div>
    ),
  ],
};

export default meta;

// ─── PixelUserMessage ───────────────────────────────────────────────────────

type UserStory = StoryObj<typeof PixelUserMessage>;

export const UserMessage: UserStory = {
  render: () => (
    <PixelUserMessage
      message={{ content: "I want to search the ancient tome for clues about the dragon cult." }}
    />
  ),
};

export const UserMessageShort: UserStory = {
  render: () => <PixelUserMessage message={{ content: "I attack the goblin!" }} />,
};

export const UserMessageEmpty: UserStory = {
  render: () => <PixelUserMessage message={{ content: "" }} />,
  name: "User Message (empty — renders null)",
};

// ─── PixelAssistantMessage ──────────────────────────────────────────────────

type AssistantStory = StoryObj<typeof PixelAssistantMessage>;

export const AssistantIdle: AssistantStory = {
  render: () => (
    <PixelAssistantMessage
      message={{
        content:
          "The tome crumbles at your touch. Inked in blood, the pages reveal a map — the dragon cult's lair lies beneath the city, accessible only through the old sewer gate.",
      }}
    />
  ),
  name: "GM Message — Idle",
};

export const AssistantGenerating: AssistantStory = {
  render: () => (
    <PixelAssistantMessage
      message={{ content: "The goblin" }}
      isGenerating
      isCurrentMessage
    />
  ),
  name: "GM Message — Generating",
};

export const AssistantLoading: AssistantStory = {
  render: () => (
    <PixelAssistantMessage message={{ content: "" }} isLoading isCurrentMessage />
  ),
  name: "GM Message — Loading (no content)",
};

export const AssistantWithMarkdown: AssistantStory = {
  render: () => (
    <PixelAssistantMessage
      message={{
        content:
          "**Critical Success!** The goblin falls, its **health drops to 0**. You gain *15 XP* and find a rusty dagger.\n\nThe dungeon grows quiet.",
      }}
    />
  ),
  name: "GM Message — With Markdown",
};

// ─── Conversation Pair ──────────────────────────────────────────────────────

export const ConversationPair: AssistantStory = {
  render: () => (
    <>
      <PixelUserMessage
        message={{ content: "I draw my sword and charge at the skeleton warrior!" }}
      />
      <PixelAssistantMessage
        message={{
          content:
            "Bold move! Roll your attack — you have advantage since the skeleton hasn't spotted you yet.",
        }}
      />
    </>
  ),
  name: "Conversation Pair",
};
