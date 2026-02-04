import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ConnectionStatus, ConnectionStatusInline } from "@/components/ui/connection-status";

/**
 * ConnectionStatus is a small indicator showing connection state.
 * Used across views to show real-time connection status.
 */
const meta: Meta<typeof ConnectionStatus> = {
  title: "3 Primitives/ConnectionStatus",
  component: ConnectionStatus,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    status: {
      control: "select",
      options: ["connected", "connecting", "disconnected", "error"],
    },
    showLabel: { control: "boolean" },
    size: {
      control: "select",
      options: ["sm", "md"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof ConnectionStatus>;

/**
 * Connected state - green indicator
 */
export const Connected: Story = {
  args: {
    status: "connected",
  },
};

/**
 * Connecting state - yellow pulsing indicator
 */
export const Connecting: Story = {
  args: {
    status: "connecting",
  },
};

/**
 * Disconnected state - red indicator
 */
export const Disconnected: Story = {
  args: {
    status: "disconnected",
  },
};

/**
 * Error state - red indicator
 */
export const Error: Story = {
  args: {
    status: "error",
  },
};

/**
 * With label visible
 */
export const WithLabel: Story = {
  args: {
    status: "connected",
    showLabel: true,
  },
};

/**
 * With custom label
 */
export const CustomLabel: Story = {
  args: {
    status: "connected",
    showLabel: true,
    label: "Live",
  },
};

/**
 * Medium size
 */
export const MediumSize: Story = {
  args: {
    status: "connected",
    size: "md",
    showLabel: true,
  },
};

/**
 * All status states comparison
 */
export const AllStates: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <span className="text-sm text-[var(--foreground-muted)] w-24">Connected:</span>
        <ConnectionStatus status="connected" showLabel />
      </div>
      <div className="flex items-center gap-4">
        <span className="text-sm text-[var(--foreground-muted)] w-24">Connecting:</span>
        <ConnectionStatus status="connecting" showLabel />
      </div>
      <div className="flex items-center gap-4">
        <span className="text-sm text-[var(--foreground-muted)] w-24">Disconnected:</span>
        <ConnectionStatus status="disconnected" showLabel />
      </div>
      <div className="flex items-center gap-4">
        <span className="text-sm text-[var(--foreground-muted)] w-24">Error:</span>
        <ConnectionStatus status="error" showLabel />
      </div>
    </div>
  ),
};

/**
 * In a sidebar header context
 */
export const InSidebarHeader: Story = {
  render: () => (
    <div className="w-64 bg-gray-900 border border-gray-800">
      <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between">
        <span className="text-xs text-gray-500 uppercase">GM View</span>
        <ConnectionStatus status="connected" />
      </div>
    </div>
  ),
};

/**
 * ConnectionStatusInline variant
 */
export const InlineVariant: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <ConnectionStatusInline status="connected" label="Live" />
      <ConnectionStatusInline status="disconnected" label="Disconnected" />
    </div>
  ),
};
