import type { Meta, StoryObj } from "@storybook/react";
import {
  PositionSelector,
  EffectSelector,
  PositionEffectSelector,
} from "./PositionSelector";

const meta: Meta<typeof PositionSelector> = {
  title: "Game/PositionSelector",
  component: PositionSelector,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof PositionSelector>;

export const Controlled: Story = {
  args: {
    value: "controlled",
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const Risky: Story = {
  args: {
    value: "risky",
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const Desperate: Story = {
  args: {
    value: "desperate",
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const WithDescriptions: Story = {
  args: {
    value: "risky",
    showDescriptions: true,
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const CompactVariant: Story = {
  args: {
    value: "risky",
    variant: "compact",
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const ButtonsVariant: Story = {
  args: {
    value: "risky",
    variant: "buttons",
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const Disabled: Story = {
  args: {
    value: "risky",
    disabled: true,
    onChange: (pos) => console.log("Position:", pos),
  },
};

export const EffectSelectorStandard: StoryObj<typeof EffectSelector> = {
  render: (args) => <EffectSelector {...args} />,
  args: {
    value: "standard",
    onChange: (eff) => console.log("Effect:", eff),
  },
};

export const EffectWithDescriptions: StoryObj<typeof EffectSelector> = {
  render: (args) => <EffectSelector {...args} />,
  args: {
    value: "great",
    showDescriptions: true,
    onChange: (eff) => console.log("Effect:", eff),
  },
};

export const Combined: StoryObj<typeof PositionEffectSelector> = {
  render: (args) => <PositionEffectSelector {...args} />,
  args: {
    position: "risky",
    effect: "standard",
    onPositionChange: (pos) => console.log("Position:", pos),
    onEffectChange: (eff) => console.log("Effect:", eff),
  },
};

export const CombinedCompact: StoryObj<typeof PositionEffectSelector> = {
  render: (args) => <PositionEffectSelector {...args} />,
  args: {
    position: "desperate",
    effect: "great",
    variant: "compact",
    onPositionChange: (pos) => console.log("Position:", pos),
    onEffectChange: (eff) => console.log("Effect:", eff),
  },
};
