import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button, Command, CommandDialog, type CommandItem } from "@mythxengine/glyphkit";

const meta: Meta<typeof Command> = {
  title: "3 Primitives/Command",
  component: Command,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Command>;

const onRoll = fn();
const onMap = fn();

const ITEMS: CommandItem[] = [
  { label: "Roll dice", onSelect: onRoll, group: "Play", shortcut: "R", icon: "🎲" },
  { label: "Open map", onSelect: onMap, group: "Play", shortcut: "M", icon: "🗺" },
  { label: "Take rest", onSelect: () => {}, group: "Play", disabled: true },
  { label: "Toggle theme", onSelect: () => {}, group: "System" },
  { label: "Delete session", onSelect: () => {}, group: "System" },
];

export const InlinePalette: Story = {
  render: () => (
    <div style={{ width: 420 }}>
      <Command aria-label="Actions" items={ITEMS} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onRoll.mockClear();
    const input = canvas.getByRole("combobox");

    // Always-expanded listbox with grouped results and Kbd shortcuts.
    await expect(canvas.getByRole("listbox")).toBeVisible();
    await expect(canvas.getAllByRole("option")).toHaveLength(5);
    await expect(canvas.getByText("Play")).toBeVisible();

    // Type to filter with highlight, Enter to run the active item.
    await userEvent.click(input);
    await userEvent.keyboard("roll");
    await expect(canvas.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{Enter}");
    await expect(onRoll).toHaveBeenCalledOnce();

    // Escape clears the filter (palette state unwinds before any host).
    await userEvent.keyboard("{Escape}");
    await expect(input).toHaveValue("");
    await expect(canvas.getAllByRole("option")).toHaveLength(5);
  },
};

export const KeyboardNavigation: Story = {
  render: () => (
    <div style={{ width: 420 }}>
      <Command aria-label="Actions" items={ITEMS} pixelFont />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    await userEvent.click(input);

    // ArrowDown skips the disabled item and wraps at the end.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}"); // Open map → Toggle theme (skips Take rest)
    await expect(input).toHaveAttribute(
      "aria-activedescendant",
      canvas.getByRole("option", { name: /Toggle theme/ }).id
    );
    await userEvent.keyboard("{ArrowDown}{ArrowDown}"); // Delete session → wrap → Roll dice
    await expect(input).toHaveAttribute(
      "aria-activedescendant",
      canvas.getByRole("option", { name: /Roll dice/ }).id
    );
  },
};

function CommandDialogDemo() {
  const [open, setOpen] = React.useState(false);
  return (
    <div style={{ padding: 32 }}>
      <Button onClick={() => setOpen(true)}>Open palette (⌘K)</Button>
      <CommandDialog open={open} onClose={() => setOpen(false)} items={ITEMS} />
    </div>
  );
}

export const InDialog: Story = {
  render: () => <CommandDialogDemo />,
  parameters: { layout: "fullscreen" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onMap.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: /Open palette/ }));

    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Command palette" });
    await expect(dialog).toBeVisible();

    // Escape layering: while filtering, Escape #1 clears ONLY the query…
    await userEvent.keyboard("map");
    await userEvent.keyboard("{Escape}");
    await expect(body.getByRole("combobox")).toHaveValue("");
    await expect(body.getByRole("dialog", { name: "Command palette" })).toBeVisible();

    // …selecting an item runs it and closes the dialog.
    await userEvent.keyboard("map");
    await userEvent.keyboard("{Enter}");
    await expect(onMap).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(body.queryByRole("dialog", { name: "Command palette" })).not.toBeInTheDocument()
    );
  },
};
