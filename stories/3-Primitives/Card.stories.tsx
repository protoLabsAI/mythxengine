import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Button,
} from "@mythxengine/glyphkit";

const meta: Meta<typeof Card> = {
  title: "3 Primitives/Card",
  component: Card,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Card>;

export const Default: Story = {
  render: () => (
    <Card style={{ width: 320 }}>
      <CardHeader>
        <CardTitle>Iron Sword</CardTitle>
        <CardDescription>+2 attack, +1 to-hit</CardDescription>
      </CardHeader>
      <CardContent>A trusty blade, well-balanced for parry and thrust.</CardContent>
      <CardFooter>
        <Button variant="ghost" size="sm">
          Inspect
        </Button>
        <Button size="sm">Equip</Button>
      </CardFooter>
    </Card>
  ),
};

export const Elevated: Story = {
  render: () => (
    <Card variant="elevated" style={{ width: 320 }}>
      <CardHeader>
        <CardTitle>Quest Available</CardTitle>
      </CardHeader>
      <CardContent>The miller's daughter is missing.</CardContent>
    </Card>
  ),
};

export const Outlined: Story = {
  render: () => (
    <Card variant="outlined" style={{ width: 320 }}>
      <CardContent>Outlined card — transparent background.</CardContent>
    </Card>
  ),
};

export const Selectable: Story = {
  render: () => {
    const [selected, setSelected] = React.useState(false);
    return (
      <Card
        variant="selectable"
        motion="selectable"
        selected={selected}
        onClick={() => setSelected((s) => !s)}
        style={{ width: 320 }}
      >
        <CardHeader>
          <CardTitle>Click to select</CardTitle>
          <CardDescription>{selected ? "Selected" : "Not selected"}</CardDescription>
        </CardHeader>
      </Card>
    );
  },
};
