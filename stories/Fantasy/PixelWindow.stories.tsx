import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelWindow } from "../../apps/web/src/components/fantasy/PixelWindow";
import { StatBar } from "../../apps/web/src/components/fantasy/StatBar";

const meta: Meta<typeof PixelWindow> = {
  title: "Fantasy/PixelWindow",
  component: PixelWindow,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "ornate", "simple"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelWindow>;

export const Default: Story = {
  args: {
    title: "Character Info",
    children: (
      <div className="space-y-2" style={{ color: "var(--foreground)" }}>
        <p>Name: Sir Galahad</p>
        <p>Class: Knight</p>
        <p>Level: 12</p>
      </div>
    ),
  },
};

export const Ornate: Story = {
  args: {
    title: "Royal Decree",
    variant: "ornate",
    children: (
      <p style={{ color: "var(--foreground)" }}>
        By order of the King, all adventurers must report to the castle
        immediately.
      </p>
    ),
  },
};

export const Simple: Story = {
  args: {
    title: "Quick Stats",
    variant: "simple",
    children: (
      <div className="space-y-2">
        <StatBar label="HP" current={75} max={100} variant="health" showValues />
        <StatBar label="MP" current={30} max={50} variant="mana" showValues />
      </div>
    ),
  },
};

export const Inventory: Story = {
  args: {
    title: "Inventory",
    variant: "default",
    children: (
      <div className="space-y-2" style={{ color: "var(--foreground-secondary)" }}>
        <div className="flex justify-between">
          <span>\u2694\uFE0F Iron Sword</span>
          <span className="text-xs" style={{ color: "var(--foreground-muted)" }}>
            x1
          </span>
        </div>
        <div className="flex justify-between">
          <span>\uD83D\uDEE1\uFE0F Leather Shield</span>
          <span className="text-xs" style={{ color: "var(--foreground-muted)" }}>
            x1
          </span>
        </div>
        <div className="flex justify-between">
          <span>\u2764\uFE0F Health Potion</span>
          <span className="text-xs" style={{ color: "var(--foreground-muted)" }}>
            x5
          </span>
        </div>
        <div className="flex justify-between">
          <span>\uD83D\uDCA0 Magic Crystal</span>
          <span className="text-xs" style={{ color: "var(--foreground-muted)" }}>
            x2
          </span>
        </div>
        <hr style={{ borderColor: "var(--foreground-muted)" }} />
        <div className="flex justify-between font-pixel text-[10px]">
          <span style={{ color: "var(--accent)" }}>Gold</span>
          <span style={{ color: "var(--accent)" }}>1,250</span>
        </div>
      </div>
    ),
  },
};

export const QuestLog: Story = {
  args: {
    title: "Active Quests",
    variant: "ornate",
    children: (
      <div className="space-y-4" style={{ color: "var(--foreground)" }}>
        <div>
          <h4
            className="font-pixel text-[10px] mb-1"
            style={{ color: "var(--accent)" }}
          >
            The Dragon&apos;s Lair
          </h4>
          <p className="text-sm" style={{ color: "var(--foreground-muted)" }}>
            Defeat the dragon terrorizing the village.
          </p>
          <div className="mt-2">
            <StatBar current={2} max={5} variant="xp" label="" showValues />
          </div>
        </div>
        <div>
          <h4
            className="font-pixel text-[10px] mb-1"
            style={{ color: "var(--accent)" }}
          >
            Herb Collection
          </h4>
          <p className="text-sm" style={{ color: "var(--foreground-muted)" }}>
            Gather 10 healing herbs for the alchemist.
          </p>
          <div className="mt-2">
            <StatBar current={7} max={10} variant="xp" label="" showValues />
          </div>
        </div>
      </div>
    ),
  },
};

export const NoTitle: Story = {
  args: {
    children: (
      <p style={{ color: "var(--foreground)" }}>
        A simple window without a title bar.
      </p>
    ),
  },
};
