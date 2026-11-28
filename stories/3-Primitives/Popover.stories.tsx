import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Popover, Button, Input, Label } from "@mythxengine/glyphkit";

const meta: Meta<typeof Popover> = {
  title: "3 Primitives/Popover",
  component: Popover,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Popover>;

export const Default: Story = {
  render: () => {
    const [open, setOpen] = React.useState(false);
    return (
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger={<Button>Open popover</Button>}
        aria-label="Quick edit"
      >
        <div className="p-3 w-56">
          <Label htmlFor="popover-input">Quick edit</Label>
          <Input id="popover-input" placeholder="…" className="mt-2" />
        </div>
      </Popover>
    );
  },
};

export const Placements: Story = {
  render: () => {
    const placements = ["top", "right", "bottom", "left"] as const;
    return (
      <div
        style={{ display: "grid", gap: 80, gridTemplateColumns: "auto auto", placeItems: "center" }}
      >
        {placements.map((p) => {
          const [open, setOpen] = React.useState(false);
          return (
            <Popover
              key={p}
              open={open}
              onOpenChange={setOpen}
              placement={p}
              aria-label={`${p}-placed popover`}
              trigger={<Button size="sm">{p}</Button>}
            >
              <div className="p-3 text-[length:var(--typo-body,14px)]">{p}-placed popover</div>
            </Popover>
          );
        })}
      </div>
    );
  },
};
