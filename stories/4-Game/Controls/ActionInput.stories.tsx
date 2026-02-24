import type { Meta, StoryObj } from "@storybook/react";
import { ActionInput } from "@/components/game/ActionInput";

const meta: Meta<typeof ActionInput> = {
  title: "4 Game/Controls/ActionInput",
  component: ActionInput,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div style={{ width: 400 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ActionInput>;

export const Default: Story = {
  args: {
    onSubmit: (action) => console.log("Action:", action),
    onQuickAction: (action) => console.log("Quick:", action),
  },
};

export const CustomPlaceholder: Story = {
  args: {
    placeholder: "Describe your next move...",
    onSubmit: (action) => console.log("Action:", action),
  },
};

export const Loading: Story = {
  args: {
    loading: true,
    onSubmit: (action) => console.log("Action:", action),
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    onSubmit: (action) => console.log("Action:", action),
  },
};

export const NoQuickActions: Story = {
  args: {
    showQuickActions: false,
    onSubmit: (action) => console.log("Action:", action),
  },
};
