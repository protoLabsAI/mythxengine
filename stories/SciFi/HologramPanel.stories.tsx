import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { HologramPanel } from "../../apps/web/src/components/scifi/HologramPanel";

const meta: Meta<typeof HologramPanel> = {
  title: "SciFi/HologramPanel",
  component: HologramPanel,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    glowIntensity: {
      control: "select",
      options: ["low", "medium", "high"],
    },
    status: {
      control: "select",
      options: ["active", "standby", "error", "offline"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof HologramPanel>;

export const Default: Story = {
  args: {
    title: "SYSTEM STATUS",
    status: "active",
    glowIntensity: "medium",
    children: (
      <div className="space-y-2">
        <p>All systems operational.</p>
        <p>No anomalies detected.</p>
      </div>
    ),
  },
};

export const HighGlow: Story = {
  args: {
    title: "PRIORITY ALERT",
    status: "active",
    glowIntensity: "high",
    children: (
      <div className="text-center">
        <p className="text-xl mb-2">INCOMING TRANSMISSION</p>
        <p style={{ color: "var(--foreground-muted)" }}>
          Decrypting message...
        </p>
      </div>
    ),
  },
};

export const Standby: Story = {
  args: {
    title: "NAVIGATION",
    status: "standby",
    glowIntensity: "low",
    children: (
      <div className="space-y-2">
        <p>Awaiting destination coordinates.</p>
        <p style={{ color: "var(--foreground-muted)" }}>
          Enter target system to begin calculation.
        </p>
      </div>
    ),
  },
};

export const Error: Story = {
  args: {
    title: "SYSTEM DIAGNOSTICS",
    status: "error",
    glowIntensity: "medium",
    children: (
      <div className="space-y-2" style={{ color: "var(--error)" }}>
        <p>ERROR: Subsystem malfunction detected</p>
        <p>Component: FTL Drive</p>
        <p>Status: Requires maintenance</p>
      </div>
    ),
  },
};

export const Offline: Story = {
  args: {
    title: "WEAPONS ARRAY",
    status: "offline",
    glowIntensity: "low",
    children: (
      <div className="space-y-2" style={{ color: "var(--foreground-muted)" }}>
        <p>System powered down.</p>
        <p>Reactivation requires command authorization.</p>
      </div>
    ),
  },
};

export const DataDisplay: Story = {
  args: {
    title: "SECTOR SCAN",
    status: "active",
    glowIntensity: "medium",
    children: (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-sm">
          <span style={{ color: "var(--foreground-muted)" }}>Sector:</span>
          <span>7-GAMMA</span>
          <span style={{ color: "var(--foreground-muted)" }}>Distance:</span>
          <span>12.4 LY</span>
          <span style={{ color: "var(--foreground-muted)" }}>Objects:</span>
          <span>47</span>
          <span style={{ color: "var(--foreground-muted)" }}>Hostiles:</span>
          <span style={{ color: "var(--warning)" }}>3 DETECTED</span>
        </div>
        <div
          className="pt-2 border-t"
          style={{ borderColor: "var(--primary)" }}
        >
          <p className="text-xs" style={{ color: "var(--foreground-muted)" }}>
            RECOMMENDATION: Proceed with caution
          </p>
        </div>
      </div>
    ),
  },
};

export const NoTitle: Story = {
  args: {
    status: "active",
    glowIntensity: "medium",
    children: (
      <div className="text-center py-4">
        <p className="text-2xl mb-2" style={{ color: "var(--accent)" }}>
          47
        </p>
        <p className="text-sm" style={{ color: "var(--foreground-muted)" }}>
          Crew Members Active
        </p>
      </div>
    ),
  },
};

export const MultipleStatuses: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-4 w-[500px]">
      <HologramPanel title="LIFE SUPPORT" status="active" glowIntensity="low">
        <p className="text-sm">Nominal</p>
      </HologramPanel>
      <HologramPanel title="SHIELDS" status="standby" glowIntensity="low">
        <p className="text-sm">Ready</p>
      </HologramPanel>
      <HologramPanel title="FTL DRIVE" status="error" glowIntensity="low">
        <p className="text-sm">Damaged</p>
      </HologramPanel>
      <HologramPanel title="COMMS" status="offline" glowIntensity="low">
        <p className="text-sm">Disabled</p>
      </HologramPanel>
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Multiple panels showing different status indicators",
      },
    },
  },
};
