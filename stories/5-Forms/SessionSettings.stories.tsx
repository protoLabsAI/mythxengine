import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SessionTab, type SessionInfo } from "@/components/settings";

/**
 * SessionTab provides session information display and data management controls.
 * This is one of the tabs in the Settings overlay.
 */
const meta: Meta<typeof SessionTab> = {
  title: "5 Forms/SessionSettings",
  component: SessionTab,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SessionTab>;

const mockSessionInfo: SessionInfo = {
  id: "sess_abc123def456",
  name: "Dragon's Lair Campaign",
  worldName: "Forgotten Realms",
  lastActivity: new Date().toISOString(),
  characterCount: 4,
  noteCount: 12,
};

const mockHandlers = {
  onClearData: () => alert("Clear data clicked"),
  onExportData: () => alert("Export data clicked"),
  onResetDefaults: () => alert("Reset defaults clicked"),
};

/**
 * Session tab with active session
 */
export const WithSession: Story = {
  render: () => (
    <SessionTab sessionInfo={mockSessionInfo} {...mockHandlers} />
  ),
};

/**
 * Session tab with no active session
 */
export const NoSession: Story = {
  render: () => <SessionTab {...mockHandlers} />,
};

/**
 * Session tab with minimal info
 */
export const MinimalSession: Story = {
  render: () => (
    <SessionTab
      sessionInfo={{
        id: "quick-session",
        name: "Quick Game",
        lastActivity: new Date().toISOString(),
      }}
      {...mockHandlers}
    />
  ),
};

/**
 * Session tab with loading state
 */
export const Loading: Story = {
  render: () => (
    <SessionTab sessionInfo={mockSessionInfo} {...mockHandlers} isLoading />
  ),
};

/**
 * Long session name and ID
 */
export const LongNames: Story = {
  render: () => (
    <SessionTab
      sessionInfo={{
        id: "sess_very_long_session_id_that_might_overflow_the_container_abc123",
        name: "The Grand Adventure of the Brave Heroes in the Land of Eternal Darkness",
        worldName: "The Mystical Realm of Forgotten Kingdoms and Ancient Secrets",
        lastActivity: new Date().toISOString(),
        characterCount: 8,
        noteCount: 156,
      }}
      {...mockHandlers}
    />
  ),
};

/**
 * Interactive with action logging
 */
export const Interactive: Story = {
  decorators: [
    (Story) => (
      <div className="w-[450px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [log, setLog] = React.useState<string[]>([]);

    const addLog = (action: string) => {
      setLog((prev) => [...prev, `${new Date().toLocaleTimeString()}: ${action}`]);
    };

    return (
      <div className="space-y-4">
        <SessionTab
          sessionInfo={mockSessionInfo}
          onClearData={() => addLog("Clear data requested")}
          onExportData={() => addLog("Export data requested")}
          onResetDefaults={() => addLog("Reset defaults requested")}
        />

        {log.length > 0 && (
          <div className="border-t-2 border-[var(--foreground-muted)]/30 pt-4 mt-4">
            <div className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
              ACTION LOG
            </div>
            <div className="text-xs text-[var(--foreground)] bg-[var(--background)] p-2 max-h-24 overflow-auto">
              {log.map((entry, i) => (
                <div key={i}>{entry}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  },
};
