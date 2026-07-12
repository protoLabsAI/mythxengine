import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AlertDialog, Button } from "@mythxengine/glyphkit";

const meta: Meta<typeof AlertDialog> = {
  title: "3 Primitives/AlertDialog",
  component: AlertDialog,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof AlertDialog>;

const onConfirm = fn();
const onCancel = fn();

function Demo({ danger, cancelLabel }: { danger?: boolean; cancelLabel?: string | null }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ padding: 32 }}>
      <Button onClick={() => setOpen(true)}>{danger ? "Delete world" : "Save world"}</Button>
      <AlertDialog
        open={open}
        onOpenChange={setOpen}
        title={danger ? "Delete this world?" : "Save changes?"}
        description={
          danger
            ? "Doomed Seas and all its sessions will be gone forever."
            : "Your edits to Doomed Seas will be published."
        }
        confirmLabel={danger ? "Delete" : "Save"}
        cancelLabel={cancelLabel}
        danger={danger}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    </div>
  );
}

export const Confirm: Story = {
  render: () => <Demo />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onConfirm.mockClear();

    const opener = canvas.getByRole("button", { name: "Save world" });
    await userEvent.click(opener);
    const dialog = await canvas.findByRole("alertdialog");
    await expect(dialog).toBeVisible();

    // Focus lands on the least-destructive action (Cancel).
    await expect(canvas.getByRole("button", { name: "Cancel" })).toHaveFocus();

    // Tab is trapped inside the dialog.
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Save" })).toHaveFocus();
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Cancel" })).toHaveFocus();

    // Confirm fires and closes; focus returns to the opener.
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.queryByRole("alertdialog")).not.toBeInTheDocument());
    await expect(opener).toHaveFocus();
  },
};

export const Danger: Story = {
  render: () => <Demo danger />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onCancel.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: "Delete world" }));
    await canvas.findByRole("alertdialog");

    // Escape cancels.
    await userEvent.keyboard("{Escape}");
    await expect(onCancel).toHaveBeenCalledOnce();
    await waitFor(() => expect(canvas.queryByRole("alertdialog")).not.toBeInTheDocument());
  },
};

export const ConfirmOnly: Story = {
  render: () => <Demo cancelLabel={null} />,
};
