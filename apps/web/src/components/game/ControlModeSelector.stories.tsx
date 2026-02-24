import type { Meta, StoryObj } from "@storybook/react";
import { ControlModeSelector, ControlModeBadge } from "./ControlModeSelector";

const meta: Meta<typeof ControlModeSelector> = {
  title: "Game/ControlModeSelector",
  component: ControlModeSelector,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ControlModeSelector>;

export const Manual: Story = {
  args: {
    currentMode: "manual",
    onChange: (mode) => console.log("Mode:", mode),
  },
};

export const Assist: Story = {
  args: {
    currentMode: "assist",
    onChange: (mode) => console.log("Mode:", mode),
  },
};

export const Auto: Story = {
  args: {
    currentMode: "auto",
    onChange: (mode) => console.log("Mode:", mode),
  },
};

export const Compact: Story = {
  args: {
    currentMode: "assist",
    variant: "compact",
    onChange: (mode) => console.log("Mode:", mode),
  },
};

export const Disabled: Story = {
  args: {
    currentMode: "manual",
    canChangeMode: false,
    onChange: (mode) => console.log("Mode:", mode),
  },
};

export const ManualBadge: StoryObj<typeof ControlModeBadge> = {
  render: (args) => <ControlModeBadge {...args} />,
  args: { mode: "manual" },
};

export const AssistBadge: StoryObj<typeof ControlModeBadge> = {
  render: (args) => <ControlModeBadge {...args} />,
  args: { mode: "assist" },
};

export const AutoBadge: StoryObj<typeof ControlModeBadge> = {
  render: (args) => <ControlModeBadge {...args} />,
  args: { mode: "auto" },
};
