import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, within } from "storybook/test";
import { Accordion } from "@mythxengine/glyphkit";

const meta: Meta<typeof Accordion> = {
  title: "3 Primitives/Accordion",
  component: Accordion,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Accordion>;

const items = [
  { value: "gear", trigger: "Gear", content: "Longsword, tower shield, 3 torches." },
  { value: "spells", trigger: "Spells", content: "Fireball, Mage Armor, Feather Fall." },
  { value: "notes", trigger: "Notes", content: "The lighthouse keeper lied about the tide." },
];

export const Single: Story = {
  render: () => (
    <div style={{ width: 400 }}>
      <Accordion items={items} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gear = canvas.getByRole("button", { name: /Gear/ });
    const spells = canvas.getByRole("button", { name: /Spells/ });

    // Single mode: opening one closes the other.
    await userEvent.click(gear);
    await expect(gear).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(spells);
    await expect(spells).toHaveAttribute("aria-expanded", "true");
    await expect(gear).toHaveAttribute("aria-expanded", "false");

    // APG: ArrowDown moves focus between headers.
    spells.focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("button", { name: /Notes/ })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect(gear).toHaveFocus();
  },
};

export const Multiple: Story = {
  render: () => (
    <div style={{ width: 400 }}>
      <Accordion items={items} mode="multiple" defaultValue={["gear", "notes"]} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: /Gear/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await expect(canvas.getByRole("button", { name: /Notes/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    // Opening a third keeps the others open in multiple mode.
    await userEvent.click(canvas.getByRole("button", { name: /Spells/ }));
    await expect(canvas.getByRole("button", { name: /Gear/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  },
};

export const PixelFont: Story = {
  render: () => (
    <div style={{ width: 400 }}>
      <Accordion
        items={[...items, { value: "locked", trigger: "Locked", content: "…", disabled: true }]}
        pixelFont
      />
    </div>
  ),
};
