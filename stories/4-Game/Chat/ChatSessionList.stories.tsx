import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ChatSessionList } from "@/components/chat/ChatSessionList";
import type { ChatSession } from "@/stores/chat-store";
import { fn } from "@storybook/test";

const meta: Meta<typeof ChatSessionList> = {
  title: "4 Game/Chat/ChatSessionList",
  component: ChatSessionList,
  parameters: {
    layout: "centered",
  },
  args: {
    onSelectSession: fn(),
    onNewChat: fn(),
    onDeleteSession: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ width: 224, height: 500, background: "var(--background)" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ChatSessionList>;

const now = new Date();

function makeSession(
  id: string,
  title: string,
  minutesAgo: number,
  messageCount: number
): ChatSession {
  const date = new Date(now.getTime() - minutesAgo * 60 * 1000);
  return {
    id,
    title,
    createdAt: date.toISOString(),
    updatedAt: date.toISOString(),
    messageCount,
  };
}

const threeSessions: ChatSession[] = [
  makeSession("s1", "World-building brainstorm for desert campaign", 2, 12),
  makeSession("s2", "NPC ideas for tavern encounter", 45, 8),
  makeSession("s3", "Rules question about grappling", 180, 3),
];

const manySessions: ChatSession[] = [
  makeSession("s1", "World-building brainstorm for desert campaign", 2, 12),
  makeSession("s2", "NPC ideas for tavern encounter", 45, 8),
  makeSession("s3", "Rules question about grappling", 180, 3),
  makeSession("s4", "Dungeon map layout planning", 360, 15),
  makeSession("s5", "Monster CR calculations", 720, 6),
  makeSession("s6", "Session zero prep notes", 1440, 22),
  makeSession("s7", "Magic item homebrew ideas", 2880, 9),
  makeSession("s8", "Encounter balance for level 5 party", 4320, 11),
  makeSession("s9", "Backstory for elven ranger PC", 5760, 7),
  makeSession("s10", "Plot hooks for pirate adventure", 7200, 4),
  makeSession("s11", "Trap design for ancient temple", 8640, 18),
  makeSession("s12", "Weather system mechanics", 10080, 5),
];

/** Default with 3 sessions, one active */
export const Default: Story = {
  args: {
    sessions: threeSessions,
    currentSessionId: "s1",
  },
};

/** Empty state -- no sessions yet */
export const Empty: Story = {
  args: {
    sessions: [],
    currentSessionId: null,
  },
};

/** Many sessions with scrolling */
export const ManySessions: Story = {
  args: {
    sessions: manySessions,
    currentSessionId: "s3",
  },
};

/** Middle session active */
export const MiddleActive: Story = {
  args: {
    sessions: threeSessions,
    currentSessionId: "s2",
  },
};
