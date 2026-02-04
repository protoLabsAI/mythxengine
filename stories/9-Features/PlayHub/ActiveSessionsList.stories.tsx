import type { Meta, StoryObj } from "@storybook/react";
import {
  ActiveSessionsList,
  ActiveSessionsHeader,
  type SessionData,
} from "@/components/play-hub/ActiveSessionsList";

/**
 * ActiveSessionsList displays a responsive grid of game sessions
 * with loading, error, and empty states.
 */
const meta: Meta<typeof ActiveSessionsList> = {
  title: "9 Features/PlayHub/ActiveSessionsList",
  component: ActiveSessionsList,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof ActiveSessionsList>;

/**
 * Mock session data
 */
const mockSessions: SessionData[] = [
  {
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
  {
    id: "session-2",
    name: "Cyberpunk Heist",
    worldName: "Neon Sprawl",
    playerCount: 2,
    maxPlayers: 5,
    status: "active",
    lastActivity: "10 minutes ago",
    joinable: true,
    joinCode: "XYZ789",
  },
  {
    id: "session-3",
    name: "Horror Night",
    worldName: "The Haunting",
    playerCount: 4,
    maxPlayers: 4,
    status: "active",
    lastActivity: "1 hour ago",
    joinable: true,
  },
  {
    id: "session-4",
    name: "Classic Dungeon",
    worldName: "Starter Pack",
    playerCount: 1,
    maxPlayers: 4,
    status: "paused",
    lastActivity: "Yesterday",
  },
  {
    id: "session-5",
    name: "Space Opera",
    worldName: "Galactic Frontier",
    playerCount: 3,
    maxPlayers: 6,
    status: "active",
    lastActivity: "5 minutes ago",
    joinable: true,
    joinCode: "SPACE1",
  },
];

/**
 * Default with active sessions
 */
export const Default: Story = {
  args: {
    sessions: mockSessions,
  },
};

/**
 * With header showing count
 */
export const WithHeader: Story = {
  render: () => (
    <div>
      <ActiveSessionsHeader count={mockSessions.length} />
      <ActiveSessionsList sessions={mockSessions} />
    </div>
  ),
};

/**
 * Loading state with skeleton cards
 */
export const Loading: Story = {
  args: {
    sessions: [],
    loading: true,
  },
};

/**
 * Error state
 */
export const Error: Story = {
  args: {
    sessions: [],
    error: "Failed to load sessions. Please try again.",
  },
};

/**
 * Empty state
 */
export const Empty: Story = {
  args: {
    sessions: [],
  },
};

/**
 * Custom empty message
 */
export const CustomEmptyMessage: Story = {
  args: {
    sessions: [],
    emptyMessage: "No sessions match your search",
  },
};

/**
 * Single session
 */
export const SingleSession: Story = {
  args: {
    sessions: [mockSessions[0]],
  },
};

/**
 * Many sessions (scrollable)
 */
export const ManySessions: Story = {
  args: {
    sessions: [
      ...mockSessions,
      ...mockSessions.map((s, i) => ({ ...s, id: `extra-${i}`, name: `${s.name} ${i + 2}` })),
    ],
  },
};

/**
 * With click handler
 */
export const WithClickHandler: Story = {
  args: {
    sessions: mockSessions,
    onSessionClick: (id: string) => {
      console.log("[Story] Session clicked:", id);
      alert(`Clicked session: ${id}`);
    },
  },
};

/**
 * Complete hub section
 */
export const CompleteSection: Story = {
  render: () => (
    <div style={{ maxWidth: "900px" }}>
      <div className="mb-6">
        <h1 className="font-pixel text-lg text-[var(--foreground)] mb-2">
          Play Hub
        </h1>
        <p className="text-sm text-[var(--foreground-muted)]">
          Join an active session or start your own adventure
        </p>
      </div>

      <ActiveSessionsHeader title="Join a Session" count={mockSessions.length} />
      <ActiveSessionsList
        sessions={mockSessions}
        onSessionClick={(id) => console.log("Join:", id)}
      />

      <div className="mt-8 border-t-2 border-[var(--foreground-muted)]/20 pt-8">
        <ActiveSessionsHeader title="Your Recent Sessions" count={2} />
        <ActiveSessionsList
          sessions={mockSessions.slice(0, 2).map((s) => ({ ...s, joinable: false }))}
        />
      </div>
    </div>
  ),
};
