import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ChatHeader } from "@/components/chat/ChatHeader";
import { fn } from "@storybook/test";

const meta: Meta<typeof ChatHeader> = {
  title: "4 Game/Chat/ChatHeader",
  component: ChatHeader,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    onToggleSidebar: fn(),
    onNewChat: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: "100%", maxWidth: 800, background: "var(--background)" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ChatHeader>;

/** Default header with no session title */
export const Default: Story = {
  args: {
    sidebarOpen: true,
  },
};

/** With a session title */
export const WithTitle: Story = {
  args: {
    sessionTitle: "World-building brainstorm for desert campaign",
    sidebarOpen: true,
  },
};

/** Streaming state with thinking indicator */
export const Streaming: Story = {
  args: {
    sessionTitle: "NPC ideas for tavern encounter",
    isStreaming: true,
    sidebarOpen: true,
  },
};

/** Sidebar collapsed */
export const SidebarClosed: Story = {
  args: {
    sessionTitle: "Rules question about grappling",
    sidebarOpen: false,
  },
};
