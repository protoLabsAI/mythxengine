import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SidebarHeader } from "@/components/ui/sidebar-header";
import { TimeTrackerInline } from "@/components/game/TimeTracker";

/**
 * SidebarHeader is a reusable header for sidebar panels.
 * Supports different variants for different view contexts.
 */
const meta: Meta<typeof SidebarHeader> = {
  title: "3 Primitives/SidebarHeader",
  component: SidebarHeader,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-64 bg-gray-900 border border-gray-800">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    title: { control: "text" },
    variant: {
      control: "select",
      options: ["default", "compact", "pixel"],
    },
    connectionStatus: {
      control: "select",
      options: ["connected", "connecting", "disconnected", "error"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof SidebarHeader>;

/**
 * Default variant - used in GMView, PlayerView
 */
export const Default: Story = {
  args: {
    title: "GM View",
    connectionStatus: "connected",
  },
};

/**
 * Pixel variant - used in SoloView with retro styling
 */
export const Pixel: Story = {
  args: {
    title: "SOLO",
    variant: "pixel",
    connectionStatus: "connected",
  },
};

/**
 * Compact variant - reduced padding
 */
export const Compact: Story = {
  args: {
    title: "Party",
    variant: "compact",
    connectionStatus: "connected",
  },
};

/**
 * Without connection status
 */
export const WithoutStatus: Story = {
  args: {
    title: "Characters",
  },
};

/**
 * With action button
 */
export const WithAction: Story = {
  args: {
    title: "Party",
    action: {
      label: "Add",
      onClick: () => alert("Add clicked"),
    },
  },
};

/**
 * With children (like TimeTracker)
 */
export const WithChildren: Story = {
  render: () => (
    <SidebarHeader
      title="SOLO"
      variant="pixel"
      connectionStatus="connected"
    >
      <TimeTrackerInline
        time={{
          day: 1,
          hour: 14,
          minute: 30,
          phase: "afternoon",
        }}
      />
    </SidebarHeader>
  ),
};

/**
 * Disconnected state
 */
export const Disconnected: Story = {
  args: {
    title: "GM View",
    connectionStatus: "disconnected",
  },
};

/**
 * All variants comparison
 */
export const AllVariants: Story = {
  decorators: [
    (Story) => (
      <div className="space-y-4">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <>
      <div className="w-64 bg-gray-900 border border-gray-800">
        <SidebarHeader
          title="Default"
          connectionStatus="connected"
        />
      </div>
      <div className="w-64 bg-gray-900 border border-gray-800">
        <SidebarHeader
          title="PIXEL"
          variant="pixel"
          connectionStatus="connected"
        />
      </div>
      <div className="w-64 bg-gray-900 border border-gray-800">
        <SidebarHeader
          title="Compact"
          variant="compact"
          connectionStatus="connected"
        />
      </div>
    </>
  ),
};

/**
 * As used in GMView
 */
export const GMViewHeader: Story = {
  render: () => (
    <SidebarHeader
      title="GM View"
      connectionStatus="connected"
    />
  ),
};

/**
 * As used in SoloView
 */
export const SoloViewHeader: Story = {
  render: () => (
    <SidebarHeader
      title="SOLO"
      variant="pixel"
      connectionStatus="connected"
    >
      <TimeTrackerInline
        time={{
          day: 3,
          hour: 9,
          minute: 15,
          phase: "morning",
        }}
      />
    </SidebarHeader>
  ),
};
