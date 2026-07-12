import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button, ToastProvider, Toaster, useToast, type ToastVariant } from "@mythxengine/glyphkit";

const meta: Meta<typeof Toaster> = {
  title: "3 Primitives/Toast",
  component: Toaster,
  parameters: { layout: "fullscreen" },
};
export default meta;
type Story = StoryObj<typeof Toaster>;

function VariantButtons() {
  const { toast } = useToast();
  const variants: ToastVariant[] = ["info", "success", "warning", "error", "loading"];
  return (
    <div style={{ display: "flex", gap: 8, padding: 32, flexWrap: "wrap" }}>
      {variants.map((variant) => (
        <Button
          key={variant}
          variant="outline"
          onClick={() =>
            toast({
              title: variant.toUpperCase(),
              message: `A ${variant} toast from the queue.`,
              variant,
            })
          }
        >
          {variant}
        </Button>
      ))}
    </div>
  );
}

export const Variants: Story = {
  render: () => (
    <ToastProvider>
      <VariantButtons />
      <Toaster />
    </ToastProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "success" }));
    const region = await canvas.findByRole("region", { name: "Notifications" });
    await expect(region).toBeVisible();
    await expect(within(region).getByText("SUCCESS")).toBeVisible();

    // Dismiss removes the toast (and the empty viewport unmounts).
    await userEvent.click(within(region).getByRole("button", { name: "Dismiss" }));
    await waitFor(() =>
      expect(canvas.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument()
    );
  },
};

function QueueDemo() {
  const { toast, dismissAll } = useToast();
  const counter = React.useRef(0);
  return (
    <div style={{ display: "flex", gap: 8, padding: 32 }}>
      <Button
        onClick={() =>
          toast({ title: `TOAST #${++counter.current}`, message: "FIFO queue, max 3 visible." })
        }
      >
        Enqueue
      </Button>
      <Button variant="ghost" onClick={dismissAll}>
        Dismiss all
      </Button>
    </div>
  );
}

export const QueueMaxVisible: Story = {
  render: () => (
    <ToastProvider maxVisible={3} duration={30_000}>
      <QueueDemo />
      <Toaster placement="bottom-right" />
    </ToastProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const enqueue = canvas.getByRole("button", { name: "Enqueue" });
    for (let i = 0; i < 5; i++) await userEvent.click(enqueue);

    // Only the first three of five are visible; the rest wait FIFO.
    const region = await canvas.findByRole("region", { name: "Notifications" });
    await expect(within(region).getAllByRole("status")).toHaveLength(3);
    await expect(within(region).getByText("TOAST #1")).toBeVisible();
    await expect(within(region).queryByText("TOAST #4")).not.toBeInTheDocument();

    // Dismissing the head promotes the next queued toast.
    await userEvent.click(within(region).getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() => expect(within(region).getByText("TOAST #4")).toBeVisible());

    await userEvent.click(canvas.getByRole("button", { name: "Dismiss all" }));
  },
};

function LoadingFlowDemo() {
  const { toast, update } = useToast();
  const run = () => {
    const id = toast({ title: "CONSULTING THE FATES…", variant: "loading" });
    setTimeout(() => {
      update(id, {
        title: "FATE SEALED",
        message: "The ritual is complete.",
        variant: "success",
        duration: 4000,
      });
    }, 1500);
  };
  return (
    <div style={{ padding: 32 }}>
      <Button onClick={run}>Run ritual</Button>
    </div>
  );
}

export const LoadingToSuccess: Story = {
  render: () => (
    <ToastProvider>
      <LoadingFlowDemo />
      <Toaster />
    </ToastProvider>
  ),
};

function ActionDemo() {
  const { toast } = useToast();
  return (
    <div style={{ padding: 32 }}>
      <Button
        onClick={() =>
          toast({
            title: "UPDATE AVAILABLE",
            message: "GlyphKit 0.2.0 is ready.",
            actionLabel: "APPLY",
            onAction: () => console.log("applied"),
            duration: 60_000,
          })
        }
      >
        Notify
      </Button>
    </div>
  );
}

export const WithAction: Story = {
  render: () => (
    <ToastProvider>
      <ActionDemo />
      <Toaster />
    </ToastProvider>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Notify" }));
    const region = await canvas.findByRole("region", { name: "Notifications" });
    await userEvent.click(within(region).getByRole("button", { name: "APPLY" }));
    await waitFor(() =>
      expect(canvas.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument()
    );
  },
};
