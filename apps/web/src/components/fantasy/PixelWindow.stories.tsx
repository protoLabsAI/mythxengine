import type { Meta, StoryObj } from "@storybook/react";
import { PixelWindow } from "./PixelWindow";

const meta: Meta<typeof PixelWindow> = {
  title: "Fantasy/PixelWindow",
  component: PixelWindow,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PixelWindow>;

export const Default: Story = {
  args: {
    title: "Inventory",
    children: (
      <ul style={{ color: "var(--foreground)", listStyle: "none", padding: 0, margin: 0 }}>
        <li>Iron Sword</li>
        <li>Health Potion x3</li>
        <li>Leather Armor</li>
      </ul>
    ),
  },
};

export const Ornate: Story = {
  args: {
    title: "Quest Log",
    variant: "ornate",
    children: (
      <p style={{ color: "var(--foreground)", margin: 0, fontSize: 14 }}>
        Defeat the dragon terrorizing the northern villages.
      </p>
    ),
  },
};

export const Simple: Story = {
  args: {
    title: "Status",
    variant: "simple",
    children: (
      <p style={{ color: "var(--foreground)", margin: 0, fontSize: 14 }}>
        HP: 28/30 | Level 5 Ranger
      </p>
    ),
  },
};

export const NoTitle: Story = {
  args: {
    children: (
      <p style={{ color: "var(--foreground)", margin: 0, fontSize: 14 }}>
        A mysterious message appears before you...
      </p>
    ),
  },
};

export const CustomAccent: Story = {
  args: {
    title: "Warning",
    accentColor: "var(--error)",
    children: (
      <p style={{ color: "var(--foreground)", margin: 0, fontSize: 14 }}>
        Danger lies ahead. Turn back now.
      </p>
    ),
  },
};
