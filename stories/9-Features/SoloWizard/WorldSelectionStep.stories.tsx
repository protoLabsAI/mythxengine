import type { Meta, StoryObj } from "@storybook/react";
import { WorldSelectionStep } from "@/components/solo-wizard/WorldSelectionStep";

const meta: Meta<typeof WorldSelectionStep> = {
  title: "9 Features/SoloWizard/WorldSelectionStep",
  component: WorldSelectionStep,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof WorldSelectionStep>;

export const Default: Story = {
  args: {
    onSelect: (worldId: string) => console.log("Selected world:", worldId),
  },
};
