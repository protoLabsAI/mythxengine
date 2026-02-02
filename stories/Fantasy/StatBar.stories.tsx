import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { StatBar } from "../../apps/web/src/components/fantasy/StatBar";

const meta: Meta<typeof StatBar> = {
  title: "Fantasy/StatBar",
  component: StatBar,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["health", "mana", "stamina", "xp", "custom"],
    },
    current: {
      control: { type: "range", min: 0, max: 100 },
    },
    max: {
      control: { type: "range", min: 1, max: 100 },
    },
  },
};

export default meta;
type Story = StoryObj<typeof StatBar>;

export const Health: Story = {
  args: {
    label: "HP",
    current: 75,
    max: 100,
    variant: "health",
    showValues: true,
  },
};

export const Mana: Story = {
  args: {
    label: "MP",
    current: 30,
    max: 50,
    variant: "mana",
    showValues: true,
  },
};

export const Stamina: Story = {
  args: {
    label: "STA",
    current: 80,
    max: 100,
    variant: "stamina",
    showValues: true,
  },
};

export const Experience: Story = {
  args: {
    label: "XP",
    current: 450,
    max: 1000,
    variant: "xp",
    showValues: true,
  },
};

export const Custom: Story = {
  args: {
    label: "RAGE",
    current: 60,
    max: 100,
    variant: "custom",
    customColor: "#ff4444",
    showValues: true,
  },
};

export const Low: Story = {
  args: {
    label: "HP",
    current: 15,
    max: 100,
    variant: "health",
    showValues: true,
  },
  parameters: {
    docs: {
      description: {
        story: "Health bar at critical level",
      },
    },
  },
};

export const Full: Story = {
  args: {
    label: "HP",
    current: 100,
    max: 100,
    variant: "health",
    showValues: true,
  },
};

export const NoLabel: Story = {
  args: {
    current: 50,
    max: 100,
    variant: "health",
    showValues: true,
  },
};

export const NoValues: Story = {
  args: {
    label: "HP",
    current: 75,
    max: 100,
    variant: "health",
    showValues: false,
  },
};

export const AllStats: Story = {
  render: () => (
    <div className="space-y-4 w-64">
      <StatBar label="HP" current={85} max={100} variant="health" showValues />
      <StatBar label="MP" current={45} max={60} variant="mana" showValues />
      <StatBar label="STA" current={70} max={100} variant="stamina" showValues />
      <StatBar label="XP" current={750} max={1000} variant="xp" showValues />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story: "Complete character stat display",
      },
    },
  },
};

export const CharacterSheet: Story = {
  render: () => (
    <div
      className="p-4 border-4 border-double w-72"
      style={{
        background: "var(--surface)",
        borderColor: "var(--accent)",
      }}
    >
      <h3
        className="font-pixel text-sm mb-4 text-center"
        style={{ color: "var(--accent)" }}
      >
        SIR GALAHAD
      </h3>
      <p
        className="text-xs mb-4 text-center"
        style={{ color: "var(--foreground-muted)" }}
      >
        Level 12 Knight
      </p>
      <div className="space-y-3">
        <StatBar label="HP" current={85} max={120} variant="health" showValues />
        <StatBar label="MP" current={25} max={40} variant="mana" showValues />
        <StatBar label="STA" current={90} max={100} variant="stamina" showValues />
        <hr style={{ borderColor: "var(--foreground-muted)" }} />
        <StatBar label="XP" current={4500} max={6000} variant="xp" showValues />
      </div>
    </div>
  ),
};
