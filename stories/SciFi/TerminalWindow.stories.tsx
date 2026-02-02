import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { TerminalWindow } from "../../apps/web/src/components/scifi/TerminalWindow";

const meta: Meta<typeof TerminalWindow> = {
  title: "SciFi/TerminalWindow",
  component: TerminalWindow,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    scanlines: {
      control: "boolean",
    },
    animated: {
      control: "boolean",
    },
    showCursor: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof TerminalWindow>;

export const Default: Story = {
  args: {
    title: "SYSTEM TERMINAL",
    lines: [
      "> System initialized.",
      "> All subsystems nominal.",
      "> Awaiting input...",
    ],
    scanlines: true,
    showCursor: true,
  },
};

export const Animated: Story = {
  args: {
    title: "BOOT SEQUENCE",
    lines: [
      "> Initializing neural interface...",
      "> Loading core systems...",
      "> Calibrating sensors...",
      "> Connection established.",
      "> Welcome, Operator.",
    ],
    animated: true,
    scanlines: true,
    typingSpeed: 25,
  },
  parameters: {
    docs: {
      description: {
        story: "Terminal with typing animation effect",
      },
    },
  },
};

export const NoScanlines: Story = {
  args: {
    title: "CLEAN DISPLAY",
    lines: [
      "Status: Online",
      "CPU: 45%",
      "Memory: 2.4GB / 8GB",
      "Network: Connected",
    ],
    scanlines: false,
    showCursor: true,
  },
};

export const SystemStatus: Story = {
  args: {
    title: "SHIP STATUS",
    scanlines: true,
    children: (
      <div className="space-y-2">
        <div className="flex justify-between">
          <span>Hull Integrity</span>
          <span style={{ color: "var(--success)" }}>98%</span>
        </div>
        <div className="flex justify-between">
          <span>Shield Power</span>
          <span style={{ color: "var(--warning)" }}>67%</span>
        </div>
        <div className="flex justify-between">
          <span>Fuel Reserves</span>
          <span style={{ color: "var(--success)" }}>85%</span>
        </div>
        <div className="flex justify-between">
          <span>Weapons</span>
          <span style={{ color: "var(--success)" }}>ONLINE</span>
        </div>
        <div className="flex justify-between">
          <span>FTL Drive</span>
          <span style={{ color: "var(--error)" }}>OFFLINE</span>
        </div>
      </div>
    ),
  },
};

export const ErrorState: Story = {
  args: {
    title: "ERROR LOG",
    lines: [
      "[ERROR] Connection timeout: Sector 7-G",
      "[ERROR] Failed to establish uplink",
      "[WARN] Attempting reconnection...",
      "[ERROR] Maximum retries exceeded",
      "[CRITICAL] Manual intervention required",
    ],
    scanlines: true,
  },
  decorators: [
    (Story) => (
      <div style={{ color: "var(--error)" }}>
        <Story />
      </div>
    ),
  ],
};

export const CustomContent: Story = {
  args: {
    title: "CREW MANIFEST",
    scanlines: true,
    children: (
      <table className="w-full">
        <thead>
          <tr style={{ borderBottom: "1px solid var(--primary)" }}>
            <th className="text-left pb-2">ID</th>
            <th className="text-left pb-2">NAME</th>
            <th className="text-left pb-2">ROLE</th>
            <th className="text-right pb-2">STATUS</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>001</td>
            <td>CHEN, M.</td>
            <td>CAPTAIN</td>
            <td className="text-right" style={{ color: "var(--success)" }}>
              ACTIVE
            </td>
          </tr>
          <tr>
            <td>002</td>
            <td>BROOKS, K.</td>
            <td>ENGINEER</td>
            <td className="text-right" style={{ color: "var(--success)" }}>
              ACTIVE
            </td>
          </tr>
          <tr>
            <td>003</td>
            <td>VANCE, R.</td>
            <td>PILOT</td>
            <td className="text-right" style={{ color: "var(--warning)" }}>
              EVA
            </td>
          </tr>
          <tr>
            <td>004</td>
            <td>SHAW, A.</td>
            <td>MEDIC</td>
            <td className="text-right" style={{ color: "var(--success)" }}>
              ACTIVE
            </td>
          </tr>
        </tbody>
      </table>
    ),
  },
};
