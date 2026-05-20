import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Tooltip, Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof Tooltip> = {
  title: "3 Primitives/Tooltip",
  component: Tooltip,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Tooltip>;

export const Default: Story = {
  args: {
    label: "Save (⌘S)",
    children: <Button size="sm">Save</Button>,
  },
};

export const Placements: Story = {
  render: () => (
    <div
      style={{ display: "grid", gap: 64, gridTemplateColumns: "auto auto", placeItems: "center" }}
    >
      <Tooltip label="Top tooltip" placement="top">
        <Button size="sm">Top</Button>
      </Tooltip>
      <Tooltip label="Right tooltip" placement="right">
        <Button size="sm">Right</Button>
      </Tooltip>
      <Tooltip label="Bottom tooltip" placement="bottom">
        <Button size="sm">Bottom</Button>
      </Tooltip>
      <Tooltip label="Left tooltip" placement="left">
        <Button size="sm">Left</Button>
      </Tooltip>
    </div>
  ),
};

export const PixelFont: Story = {
  args: {
    label: "LEVEL UP",
    pixelFont: true,
    children: (
      <Button variant="pixel" size="sm">
        +1
      </Button>
    ),
  },
};
