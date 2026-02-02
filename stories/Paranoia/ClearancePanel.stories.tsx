import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ClearancePanel, type ClearanceLevel } from "../../apps/web/src/components/paranoia/ClearancePanel";

const meta: Meta<typeof ClearancePanel> = {
  title: "Paranoia/ClearancePanel",
  component: ClearancePanel,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    clearance: {
      control: "select",
      options: [
        "infrared",
        "red",
        "orange",
        "yellow",
        "green",
        "blue",
        "indigo",
        "violet",
        "ultraviolet",
      ],
    },
    showSpectrum: {
      control: "boolean",
    },
  },
};

export default meta;
type Story = StoryObj<typeof ClearancePanel>;

export const Red: Story = {
  args: {
    clearance: "red",
    citizenId: "JOH-R-SON-1",
    showSpectrum: true,
  },
};

export const Infrared: Story = {
  args: {
    clearance: "infrared",
    citizenId: "ANO-IR-NYM-0",
    showSpectrum: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Lowest clearance level - essentially no access",
      },
    },
  },
};

export const Orange: Story = {
  args: {
    clearance: "orange",
    citizenId: "SAR-O-AH-2",
    showSpectrum: true,
  },
};

export const Yellow: Story = {
  args: {
    clearance: "yellow",
    citizenId: "TEC-Y-NIC-3",
    showSpectrum: true,
  },
};

export const Green: Story = {
  args: {
    clearance: "green",
    citizenId: "DOC-G-TOR-4",
    showSpectrum: true,
  },
};

export const Blue: Story = {
  args: {
    clearance: "blue",
    citizenId: "CAP-B-AIN-5",
    showSpectrum: true,
  },
};

export const Indigo: Story = {
  args: {
    clearance: "indigo",
    citizenId: "PRO-I-GRM-6",
    showSpectrum: true,
  },
};

export const Violet: Story = {
  args: {
    clearance: "violet",
    citizenId: "HIG-V-PRG-7",
    showSpectrum: true,
  },
};

export const Ultraviolet: Story = {
  args: {
    clearance: "ultraviolet",
    citizenId: "[REDACTED]",
    showSpectrum: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Highest clearance level - High Programmers only",
      },
    },
  },
};

export const NoSpectrum: Story = {
  args: {
    clearance: "red",
    citizenId: "JOH-R-SON-1",
    showSpectrum: false,
  },
};

export const NoCitizenId: Story = {
  args: {
    clearance: "yellow",
    showSpectrum: true,
  },
};

export const WithContent: Story = {
  args: {
    clearance: "red",
    citizenId: "JOH-R-SON-1",
    showSpectrum: true,
    children: (
      <div className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span>Clone Number:</span>
          <span>1 of 6</span>
        </div>
        <div className="flex justify-between">
          <span>Treason Points:</span>
          <span style={{ color: "var(--color-yellow)" }}>2</span>
        </div>
        <div className="flex justify-between">
          <span>Service Group:</span>
          <span>Troubleshooters</span>
        </div>
      </div>
    ),
  },
};

export const AllClearances: Story = {
  render: () => (
    <div className="space-y-4 w-80">
      {[
        "infrared",
        "red",
        "orange",
        "yellow",
        "green",
        "blue",
        "indigo",
        "violet",
        "ultraviolet",
      ].map((level) => (
        <ClearancePanel
          key={level}
          clearance={level as ClearanceLevel}
          showSpectrum={false}
        />
      ))}
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "All clearance levels for reference",
      },
    },
  },
};
