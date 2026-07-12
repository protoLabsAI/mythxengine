import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, within } from "storybook/test";
import { Breadcrumb } from "@mythxengine/glyphkit";

const meta: Meta<typeof Breadcrumb> = {
  title: "3 Primitives/Breadcrumb",
  component: Breadcrumb,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Breadcrumb>;

const items = [
  { label: "Worlds", href: "#worlds" },
  { label: "Doomed Seas", href: "#doomed-seas" },
  { label: "Act II", href: "#act-2" },
  { label: "The Sunken Crypt", href: "#crypt" },
  { label: "The Blazing Sun" },
];

export const Default: Story = {
  render: () => <Breadcrumb items={items} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = canvas.getByRole("navigation", { name: "Breadcrumb" });
    await expect(nav).toBeVisible();
    // Current page is a non-link with aria-current.
    const current = canvas.getByText("The Blazing Sun");
    await expect(current).toHaveAttribute("aria-current", "page");
    await expect(current.tagName).not.toBe("A");
    await expect(canvas.getAllByRole("link")).toHaveLength(4);
  },
};

export const CollapsedMiddle: Story = {
  render: () => <Breadcrumb items={items} maxItems={3} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Middle collapsed behind the … expander.
    await expect(canvas.queryByText("Doomed Seas")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Show all breadcrumbs" }));
    await expect(canvas.getByText("Doomed Seas")).toBeVisible();
  },
};

export const PixelFont: Story = {
  render: () => <Breadcrumb items={items.slice(0, 3)} pixelFont separator="/" />,
};
