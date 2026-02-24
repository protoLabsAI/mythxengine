import type { Meta, StoryObj } from "@storybook/react";
import { ConditionBadge, ConditionList } from "./ConditionBadge";

const meta: Meta<typeof ConditionBadge> = {
  title: "Game/ConditionBadge",
  component: ConditionBadge,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof ConditionBadge>;

export const Poisoned: Story = {
  args: {
    name: "poisoned",
    duration: 3,
  },
};

export const Stunned: Story = {
  args: {
    name: "stunned",
    duration: 1,
  },
};

export const Blessed: Story = {
  args: {
    name: "blessed",
  },
};

export const Frightened: Story = {
  args: {
    name: "frightened",
    duration: 2,
    durationUnit: "rounds",
  },
};

export const Entering: Story = {
  args: {
    name: "burning",
    entering: true,
  },
};

export const Removing: Story = {
  args: {
    name: "poisoned",
    removing: true,
  },
};

export const CompactVariant: Story = {
  args: {
    name: "regenerating",
    variant: "compact",
    duration: 5,
  },
};

export const IconOnly: Story = {
  args: {
    name: "invisible",
    variant: "icon-only",
    duration: 4,
  },
};

export const ConditionListStory: StoryObj<typeof ConditionList> = {
  render: (args) => <ConditionList {...args} />,
  args: {
    conditions: [
      { name: "poisoned", duration: 3 },
      { name: "stunned", duration: 1 },
      "blessed",
      { name: "burning", duration: 2 },
    ],
  },
};

export const ConditionListIconOnly: StoryObj<typeof ConditionList> = {
  render: (args) => <ConditionList {...args} />,
  args: {
    conditions: ["poisoned", "stunned", "blessed", "burning", "frightened", "hasted"],
    variant: "icon-only",
  },
};
