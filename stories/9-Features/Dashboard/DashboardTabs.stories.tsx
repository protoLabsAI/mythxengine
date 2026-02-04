import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  DashboardTabs,
  TabContent,
  type TabDefinition,
} from "@/components/dashboard/DashboardTabs";

/**
 * DashboardTabs provides tab navigation for dashboard sections.
 * Supports icons, badges, and controlled/uncontrolled modes.
 */
const meta: Meta<typeof DashboardTabs> = {
  title: "9 Features/Dashboard/DashboardTabs",
  component: DashboardTabs,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof DashboardTabs>;

/**
 * Sample tab definitions
 */
const sampleTabs: TabDefinition[] = [
  { id: "sessions", label: "Sessions", icon: "ui-play", badge: 3 },
  { id: "characters", label: "Characters", icon: "ui-users", badge: 5 },
  { id: "worlds", label: "Worlds", icon: "ui-globe" },
  { id: "settings", label: "Settings", icon: "ui-settings" },
];

/**
 * Mock content for tabs
 */
const TabContentDemo = ({ tab }: { tab: string }) => (
  <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none min-h-[200px]">
    <h3 className="font-pixel text-sm text-[var(--foreground)] mb-2">
      {tab.charAt(0).toUpperCase() + tab.slice(1)} Content
    </h3>
    <p className="text-xs text-[var(--foreground-muted)]">
      This is the content for the {tab} tab.
    </p>
  </div>
);

/**
 * Default uncontrolled tabs
 */
export const Default: Story = {
  args: {
    tabs: sampleTabs,
    children: <TabContentDemo tab="sessions" />,
  },
};

/**
 * Controlled tabs with state
 */
export const Controlled: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("sessions");

    return (
      <DashboardTabs
        tabs={sampleTabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      >
        <TabContent id="sessions" activeTab={activeTab}>
          <TabContentDemo tab="sessions" />
        </TabContent>
        <TabContent id="characters" activeTab={activeTab}>
          <TabContentDemo tab="characters" />
        </TabContent>
        <TabContent id="worlds" activeTab={activeTab}>
          <TabContentDemo tab="worlds" />
        </TabContent>
        <TabContent id="settings" activeTab={activeTab}>
          <TabContentDemo tab="settings" />
        </TabContent>
      </DashboardTabs>
    );
  },
};

/**
 * Tabs without icons
 */
export const NoIcons: Story = {
  args: {
    tabs: [
      { id: "tab1", label: "First Tab" },
      { id: "tab2", label: "Second Tab" },
      { id: "tab3", label: "Third Tab" },
    ],
    children: <TabContentDemo tab="first" />,
  },
};

/**
 * Tabs without badges
 */
export const NoBadges: Story = {
  args: {
    tabs: [
      { id: "sessions", label: "Sessions", icon: "ui-play" },
      { id: "characters", label: "Characters", icon: "ui-users" },
      { id: "worlds", label: "Worlds", icon: "ui-globe" },
    ],
    children: <TabContentDemo tab="sessions" />,
  },
};

/**
 * Many tabs (horizontal scroll)
 */
export const ManyTabs: Story = {
  args: {
    tabs: [
      { id: "sessions", label: "Sessions", icon: "ui-play", badge: 3 },
      { id: "characters", label: "Characters", icon: "ui-users", badge: 5 },
      { id: "worlds", label: "Worlds", icon: "ui-globe" },
      { id: "inventory", label: "Inventory", icon: "ui-box", badge: 12 },
      { id: "quests", label: "Quests", icon: "ui-scroll", badge: 2 },
      { id: "achievements", label: "Achievements", icon: "ui-trophy" },
      { id: "settings", label: "Settings", icon: "ui-settings" },
    ],
    children: <TabContentDemo tab="sessions" />,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: "600px" }}>
        <Story />
      </div>
    ),
  ],
};

/**
 * High badge counts (99+ truncation)
 */
export const HighBadgeCounts: Story = {
  args: {
    tabs: [
      { id: "notifications", label: "Notifications", icon: "ui-bell", badge: 150 },
      { id: "messages", label: "Messages", icon: "ui-message", badge: 99 },
      { id: "alerts", label: "Alerts", icon: "ui-warning", badge: 5 },
    ],
    children: <TabContentDemo tab="notifications" />,
  },
};

/**
 * Two tabs only
 */
export const TwoTabs: Story = {
  args: {
    tabs: [
      { id: "overview", label: "Overview", icon: "ui-dashboard" },
      { id: "details", label: "Details", icon: "ui-info" },
    ],
    children: <TabContentDemo tab="overview" />,
  },
};

/**
 * In full dashboard context
 */
export const InContext: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("sessions");

    return (
      <div style={{ maxWidth: "800px" }}>
        <div className="mb-6">
          <h1 className="font-pixel text-lg text-[var(--foreground)] mb-1">
            My Dashboard
          </h1>
          <p className="text-sm text-[var(--foreground-muted)]">
            Manage your games and characters
          </p>
        </div>

        <DashboardTabs
          tabs={sampleTabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        >
          {activeTab === "sessions" && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--foreground-muted)]">
                Your active and recent game sessions
              </p>
              <div className="grid grid-cols-2 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none"
                  >
                    <p className="font-pixel text-sm text-[var(--foreground)]">
                      Session {i}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {activeTab === "characters" && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--foreground-muted)]">
                Your created characters
              </p>
              <div className="grid grid-cols-3 gap-4">
                {["Warrior", "Mage", "Rogue", "Cleric", "Ranger"].map((c) => (
                  <div
                    key={c}
                    className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-center"
                  >
                    <p className="font-pixel text-sm text-[var(--foreground)]">
                      {c}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {activeTab === "worlds" && (
            <TabContentDemo tab="worlds" />
          )}
          {activeTab === "settings" && (
            <TabContentDemo tab="settings" />
          )}
        </DashboardTabs>
      </div>
    );
  },
};
