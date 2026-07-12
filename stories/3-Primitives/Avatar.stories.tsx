import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Avatar, AvatarGroup } from "@mythxengine/glyphkit";

const meta: Meta<typeof Avatar> = {
  title: "3 Primitives/Avatar",
  component: Avatar,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Avatar>;

export const Initials: Story = {
  args: { name: "Kestrel Vane" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const avatar = canvas.getByRole("img", { name: "Kestrel Vane" });
    await expect(avatar).toBeVisible();
    await expect(avatar.textContent).toBe("KV");
    // Deterministic hashed background — same name, same color, every render.
    await expect(avatar.style.backgroundColor).not.toBe("");
  },
};

export const WithImage: Story = {
  args: {
    name: "Moss Harrow",
    src: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23446644'/></svg>",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const avatar = canvas.getByRole("img", { name: "Moss Harrow" });
    await expect(avatar.querySelector("img")).not.toBeNull();
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      <Avatar name="Xs Size" size="xs" />
      <Avatar name="Sm Size" size="sm" />
      <Avatar name="Md Size" size="md" />
      <Avatar name="Lg Size" size="lg" />
      <Avatar name="Xl Size" size="xl" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("img")).toHaveLength(5);
  },
};

export const Group: Story = {
  render: () => (
    <AvatarGroup max={3} data-testid="party">
      <Avatar name="Kestrel Vane" />
      <Avatar name="Moss Harrow" />
      <Avatar name="Pell" />
      <Avatar name="The Lantern Keeper" />
      <Avatar name="Sable Finch" />
    </AvatarGroup>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // 3 visible avatars + a "+2" overflow block
    await expect(canvas.getAllByRole("img")).toHaveLength(3);
    await expect(canvas.getByText("+2")).toBeVisible();
  },
};
