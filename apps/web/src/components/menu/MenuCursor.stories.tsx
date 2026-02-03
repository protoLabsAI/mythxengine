import type { Meta, StoryObj } from "@storybook/react";
import { MenuCursor } from "./MenuCursor";

const meta: Meta<typeof MenuCursor> = {
  title: "Menu/MenuCursor",
  component: MenuCursor,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof MenuCursor>;

export const Idle: Story = {
  args: {
    isSelected: false,
    isHovered: false,
  },
};

export const Hovered: Story = {
  args: {
    isSelected: false,
    isHovered: true,
  },
};

export const Selected: Story = {
  args: {
    isSelected: true,
    isHovered: false,
  },
};
