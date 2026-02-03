import type { Meta, StoryObj } from "@storybook/react";
import { MenuItem } from "./MenuItem";
import { fn } from "@storybook/test";

const meta: Meta<typeof MenuItem> = {
  title: "Menu/MenuItem",
  component: MenuItem,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  args: {
    onSelect: fn(),
    onHover: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof MenuItem>;

export const Default: Story = {
  args: {
    label: "PLAY",
    isSelected: false,
    isHovered: false,
  },
};

export const WithDescription: Story = {
  args: {
    label: "PLAY",
    description: "Continue or start a new adventure",
    isSelected: false,
    isHovered: false,
  },
};

export const Hovered: Story = {
  args: {
    label: "PLAY",
    description: "Continue or start a new adventure",
    isSelected: false,
    isHovered: true,
  },
};

export const Selected: Story = {
  args: {
    label: "PLAY",
    description: "Continue or start a new adventure",
    isSelected: true,
    isHovered: false,
  },
};
