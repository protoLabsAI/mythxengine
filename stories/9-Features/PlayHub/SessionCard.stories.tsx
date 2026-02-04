import type { Meta, StoryObj } from "@storybook/react";
import { SessionCard, SessionCardSkeleton } from "@/components/play-hub/SessionCard";

/**
 * SessionCard displays a preview of a game session with status,
 * player count, and join functionality. Used in the play hub.
 */
const meta: Meta<typeof SessionCard> = {
  title: "9 Features/PlayHub/SessionCard",
  component: SessionCard,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    status: {
      control: "select",
      options: ["active", "paused", "ended"],
    },
  },
  decorators: [
    (Story) => (
      <div style={{ width: "320px" }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SessionCard>;

/**
 * Active session that can be joined
 */
export const Active: Story = {
  args: {
    id: "session-1",
    name: "The Dragon's Lair",
    worldName: "Darkwood Chronicles",
    playerCount: 3,
    maxPlayers: 4,
    status: "active",
    lastActivity: "2 minutes ago",
    joinable: true,
    joinCode: "ABC123",
  },
};

/**
 * Paused session
 */
export const Paused: Story = {
  args: {
    id: "session-2",
    name: "Cyberpunk Heist",
    worldName: "Neon Sprawl",
    playerCount: 2,
    maxPlayers: 5,
    status: "paused",
    lastActivity: "1 hour ago",
  },
};

/**
 * Ended session
 */
export const Ended: Story = {
  args: {
    id: "session-3",
    name: "The Final Battle",
    worldName: "Fantasy Realms",
    playerCount: 4,
    maxPlayers: 4,
    status: "ended",
    lastActivity: "Yesterday",
  },
};

/**
 * Full session (cannot join)
 */
export const Full: Story = {
  args: {
    id: "session-4",
    name: "Epic Adventure",
    worldName: "Darkwood Chronicles",
    playerCount: 4,
    maxPlayers: 4,
    status: "active",
    lastActivity: "Just now",
    joinable: true,
    joinCode: "XYZ789",
  },
};

/**
 * Session without join code
 */
export const NoJoinCode: Story = {
  args: {
    id: "session-5",
    name: "Private Game",
    worldName: "Custom World",
    playerCount: 2,
    maxPlayers: 3,
    status: "active",
    lastActivity: "5 minutes ago",
    joinable: false,
  },
};

/**
 * Minimal session (few details)
 */
export const Minimal: Story = {
  args: {
    id: "session-6",
    name: "New Session",
    playerCount: 1,
    maxPlayers: 4,
    status: "active",
  },
};

/**
 * Loading skeleton
 */
export const Skeleton: Story = {
  render: () => <SessionCardSkeleton />,
};

/**
 * Grid of sessions (as they appear in the hub)
 */
export const Grid: Story = {
  render: () => (
    <div style={{ width: "680px" }}>
      <div className="grid grid-cols-2 gap-4">
        <SessionCard
          id="s1"
          name="The Dragon's Lair"
          worldName="Darkwood Chronicles"
          playerCount={3}
          maxPlayers={4}
          status="active"
          joinable
          joinCode="ABC123"
        />
        <SessionCard
          id="s2"
          name="Cyberpunk Heist"
          worldName="Neon Sprawl"
          playerCount={2}
          maxPlayers={5}
          status="paused"
        />
        <SessionCard
          id="s3"
          name="Horror Night"
          worldName="The Haunting"
          playerCount={4}
          maxPlayers={4}
          status="active"
          joinable
        />
        <SessionCard
          id="s4"
          name="Classic Dungeon"
          worldName="Starter Pack"
          playerCount={1}
          maxPlayers={4}
          status="ended"
        />
      </div>
    </div>
  ),
  parameters: {
    layout: "padded",
  },
};
