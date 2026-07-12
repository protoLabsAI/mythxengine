import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, userEvent, within } from "storybook/test";
import { Collapsible } from "@mythxengine/glyphkit";

const meta: Meta<typeof Collapsible> = {
  title: "3 Primitives/Collapsible",
  component: Collapsible,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Collapsible>;

export const Default: Story = {
  render: () => (
    <div style={{ width: 360 }}>
      <Collapsible trigger="Quest log">
        <ul style={{ padding: "8px 12px", display: "grid", gap: 4 }}>
          <li>◆ Recover the tide-charts</li>
          <li>◆ Parley with the Rustbound</li>
          <li>◆ Survive the Blazing Sun</li>
        </ul>
      </Collapsible>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: /Quest log/ });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(canvas.getByRole("region")).toBeVisible();
    await expect(canvas.getByText(/tide-charts/)).toBeVisible();

    await userEvent.click(trigger);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  },
};

export const DefaultOpen: Story = {
  render: () => (
    <div style={{ width: 360 }}>
      <Collapsible trigger="Party inventory" defaultOpen pixelFont>
        <p style={{ padding: "8px 12px" }}>3× torch · rope (50ft) · cursed compass</p>
      </Collapsible>
    </div>
  ),
};

export const Disabled: Story = {
  render: () => (
    <div style={{ width: 360 }}>
      <Collapsible trigger="Sealed archive" disabled>
        <p style={{ padding: "8px 12px" }}>You should not be reading this.</p>
      </Collapsible>
    </div>
  ),
};
