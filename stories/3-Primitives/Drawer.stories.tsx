import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  Drawer,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerFooter,
  Button,
} from "@mythxengine/glyphkit";

const meta: Meta<typeof Drawer> = {
  title: "3 Primitives/Drawer",
  component: Drawer,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof Drawer>;

function Demo({
  side,
  size,
}: {
  side?: React.ComponentProps<typeof Drawer>["side"];
  size?: React.ComponentProps<typeof Drawer>["size"];
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ padding: 32 }}>
      <Button onClick={() => setOpen(true)}>Open {side ?? "right"} drawer</Button>
      <Drawer open={open} onClose={() => setOpen(false)} side={side} size={size}>
        <DrawerHeader>
          <DrawerTitle>Inventory</DrawerTitle>
        </DrawerHeader>
        <DrawerBody>
          <ul style={{ listStyle: "none", padding: 0, lineHeight: 1.8 }}>
            <li>Iron Sword</li>
            <li>Health Potion × 3</li>
            <li>Rope (50ft)</li>
            <li>Torch × 2</li>
            <li>Bedroll</li>
          </ul>
        </DrawerBody>
        <DrawerFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DrawerFooter>
      </Drawer>
    </div>
  );
}

export const Right: Story = { render: () => <Demo side="right" /> };
export const Left: Story = { render: () => <Demo side="left" /> };
export const Top: Story = { render: () => <Demo side="top" /> };
export const Bottom: Story = { render: () => <Demo side="bottom" /> };
export const Large: Story = { render: () => <Demo side="right" size="lg" /> };
