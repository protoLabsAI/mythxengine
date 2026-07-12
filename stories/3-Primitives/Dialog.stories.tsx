import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogClose,
  Button,
} from "@mythxengine/glyphkit";

const meta: Meta<typeof Dialog> = {
  title: "3 Primitives/Dialog",
  component: Dialog,
  parameters: { layout: "fullscreen" },
};
export default meta;

type Story = StoryObj<typeof Dialog>;

function Demo({
  variant,
  size,
}: {
  variant?: React.ComponentProps<typeof Dialog>["variant"];
  size?: React.ComponentProps<typeof Dialog>["size"];
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ padding: 32 }}>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Dialog open={open} onClose={() => setOpen(false)} variant={variant} size={size}>
        <DialogClose onClose={() => setOpen(false)} />
        <DialogHeader>
          <DialogTitle>Confirm action</DialogTitle>
          <DialogDescription>This change cannot be undone.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p>You're about to abandon the current quest. Any progress will be lost.</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => setOpen(false)}>
            Abandon
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

/** Open the dialog, assert its contents, close it via Cancel, and wait for
 * the exit animation to finish unmounting the surface. */
async function openAssertClose(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(canvas.queryByRole("dialog")).not.toBeInTheDocument();

  await userEvent.click(canvas.getByRole("button", { name: "Open dialog" }));
  const dialog = await canvas.findByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(canvas.getByText("Confirm action")).toBeVisible();

  await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(canvas.queryByRole("dialog")).not.toBeInTheDocument());
}

export const Default: Story = {
  render: () => <Demo />,
  play: async ({ canvasElement }) => {
    await openAssertClose(canvasElement);
  },
};
export const Destructive: Story = { render: () => <Demo variant="destructive" /> };
export const Primary: Story = { render: () => <Demo variant="primary" /> };
export const Neon: Story = { render: () => <Demo variant="neon" /> };
export const Small: Story = { render: () => <Demo size="sm" /> };
export const Large: Story = {
  render: () => <Demo size="lg" />,
  play: async ({ canvasElement }) => {
    await openAssertClose(canvasElement);
  },
};

export const EscapeKey: Story = {
  render: () => <Demo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open dialog" }));
    await canvas.findByRole("dialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvas.queryByRole("dialog")).not.toBeInTheDocument());
  },
};
