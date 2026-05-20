import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  Badge,
  Input,
  Textarea,
  Label,
  Select,
  Separator,
  PixelCheckbox,
  PixelSlider,
} from "@mythxengine/glyphkit";

const meta: Meta = {
  title: "3 Primitives/Form Primitives",
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj;

export const Badges: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-start" }}>
      <Badge>Default</Badge>
      <Badge variant="secondary">Secondary</Badge>
      <Badge variant="success">Active</Badge>
      <Badge variant="warning">Wounded</Badge>
      <Badge variant="error">Dead</Badge>
      <Badge variant="info">Info</Badge>
      <Badge variant="outline">Outline</Badge>
    </div>
  ),
};

export const InputAndLabel: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 280 }}>
      <Label htmlFor="char-name" required pixelFont>
        Player name
      </Label>
      <Input id="char-name" placeholder="Enter name" />
    </div>
  ),
};

export const TextareaDemo: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, width: 320 }}>
      <Label htmlFor="backstory">Backstory</Label>
      <Textarea id="backstory" placeholder="Describe your character…" />
    </div>
  ),
};

export const SelectDemo: Story = {
  render: () => (
    <Select defaultValue="rogue" style={{ width: 240 }}>
      <option value="fighter">Fighter</option>
      <option value="rogue">Rogue</option>
      <option value="wizard">Wizard</option>
    </Select>
  ),
};

export const Checkbox: Story = {
  render: () => {
    const [a, setA] = React.useState(true);
    const [b, setB] = React.useState(false);
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <PixelCheckbox checked={a} onChange={setA} label="Enable sound effects" pixelFont />
        <PixelCheckbox checked={b} onChange={setB} label="Permadeath mode" />
        <PixelCheckbox checked={false} onChange={() => {}} label="Disabled" disabled />
      </div>
    );
  },
};

export const Slider: Story = {
  render: () => {
    const [v, setV] = React.useState(45);
    return <PixelSlider value={v} onChange={setV} label="Volume" showValue pixelFont />;
  },
};

export const SeparatorDemo: Story = {
  render: () => (
    <div style={{ width: 240 }}>
      Above
      <Separator />
      Below
    </div>
  ),
};
