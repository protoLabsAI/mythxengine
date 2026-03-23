import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelChatInput } from "@/components/chat/PixelChatInput";
import { fn } from "@storybook/test";

/**
 * Pixel-art chat input component for the GlyphKit game interface.
 *
 * Provides the player action input bar at the bottom of the chat pane:
 * hard pixel borders, retro button style, and stepped animations.
 * Shows "Stop" button while the GM is generating a response.
 */
const meta: Meta<typeof PixelChatInput> = {
  title: "4 Game/Chat/PixelChatInput",
  component: PixelChatInput,
  parameters: {
    layout: "centered",
  },
  args: {
    onSend: fn(),
    onStop: fn(),
  },
  decorators: [
    (Story) => (
      <div
        style={{
          width: 480,
          background: "var(--background)",
          border: "2px solid var(--foreground-muted)",
        }}
      >
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PixelChatInput>;

/** Idle state — player can type an action */
export const Idle: Story = {
  args: {
    inProgress: false,
  },
};

/** Loading state — GM is generating a response */
export const Loading: Story = {
  args: {
    inProgress: true,
  },
  name: "Loading (GM generating)",
};
