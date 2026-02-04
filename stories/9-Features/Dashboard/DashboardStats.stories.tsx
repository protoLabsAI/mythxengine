import type { Meta, StoryObj } from "@storybook/react";
import { DashboardStats, type StatCardData } from "@/components/dashboard/DashboardStats";

/**
 * DashboardStats displays a grid of stat cards showing key metrics.
 * Supports loading states, trends, and accent colors.
 */
const meta: Meta<typeof DashboardStats> = {
  title: "9 Features/Dashboard/DashboardStats",
  component: DashboardStats,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof DashboardStats>;

/**
 * Sample stats data
 */
const sampleStats: StatCardData[] = [
  {
    label: "Active Sessions",
    value: 12,
    icon: "ui-play",
    accent: "success",
    trend: "up",
    trendValue: "+3",
  },
  {
    label: "Characters",
    value: 5,
    icon: "ui-users",
    accent: "primary",
  },
  {
    label: "Worlds Played",
    value: 8,
    icon: "ui-globe",
    accent: "info",
    trend: "up",
    trendValue: "+2",
  },
  {
    label: "Hours Played",
    value: "47h",
    icon: "ui-clock",
    accent: "warning",
    trend: "neutral",
    trendValue: "0",
  },
];

/**
 * Default stats grid
 */
export const Default: Story = {
  args: {
    stats: sampleStats,
  },
};

/**
 * Loading state
 */
export const Loading: Story = {
  args: {
    stats: [],
    loading: true,
  },
};

/**
 * With downward trends
 */
export const WithDownTrends: Story = {
  args: {
    stats: [
      {
        label: "Active Sessions",
        value: 8,
        icon: "ui-play",
        accent: "success",
        trend: "down",
        trendValue: "-4",
      },
      {
        label: "Online Players",
        value: 23,
        icon: "ui-users",
        accent: "primary",
        trend: "down",
        trendValue: "-12%",
      },
      {
        label: "New Worlds",
        value: 2,
        icon: "ui-globe",
        accent: "info",
        trend: "neutral",
        trendValue: "0",
      },
      {
        label: "XP Earned",
        value: "1.2k",
        icon: "ui-star",
        accent: "warning",
        trend: "up",
        trendValue: "+500",
      },
    ],
  },
};

/**
 * Different accent colors
 */
export const AccentColors: Story = {
  args: {
    stats: [
      { label: "Primary", value: 100, icon: "ui-star", accent: "primary" },
      { label: "Success", value: 200, icon: "ui-check", accent: "success" },
      { label: "Warning", value: 300, icon: "ui-warning", accent: "warning" },
      { label: "Destructive", value: 400, icon: "ui-close", accent: "destructive" },
    ],
  },
};

/**
 * No trends shown
 */
export const NoTrends: Story = {
  args: {
    stats: [
      { label: "Sessions", value: 12, icon: "ui-play", accent: "primary" },
      { label: "Characters", value: 5, icon: "ui-users", accent: "success" },
      { label: "Worlds", value: 8, icon: "ui-globe", accent: "info" },
      { label: "Hours", value: "47h", icon: "ui-clock", accent: "warning" },
    ],
  },
};

/**
 * Two column layout
 */
export const TwoColumns: Story = {
  args: {
    stats: sampleStats.slice(0, 2),
  },
};

/**
 * Single stat
 */
export const SingleStat: Story = {
  args: {
    stats: [sampleStats[0]],
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: "300px" }}>
        <Story />
      </div>
    ),
  ],
};

/**
 * Large values
 */
export const LargeValues: Story = {
  args: {
    stats: [
      { label: "Total XP", value: "1,234,567", icon: "ui-star", accent: "warning" },
      { label: "Monsters Slain", value: "99,999", icon: "ui-target", accent: "destructive" },
      { label: "Gold Collected", value: "5.2M", icon: "ui-coin", accent: "warning" },
      { label: "Hours Played", value: "2,500h", icon: "ui-clock", accent: "info" },
    ],
  },
};

/**
 * In dashboard context
 */
export const InContext: Story = {
  render: () => (
    <div style={{ maxWidth: "900px" }}>
      <div className="mb-6">
        <h1 className="font-pixel text-lg text-[var(--foreground)] mb-1">
          Dashboard
        </h1>
        <p className="text-sm text-[var(--foreground-muted)]">
          Welcome back, Adventurer
        </p>
      </div>

      <DashboardStats stats={sampleStats} />

      <div className="mt-8 pt-6 border-t border-[var(--foreground-muted)]/20">
        <h2 className="font-pixel text-sm text-[var(--foreground)] mb-4">
          Recent Activity
        </h2>
        <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none text-sm text-[var(--foreground-muted)]">
          Activity feed would go here...
        </div>
      </div>
    </div>
  ),
};
