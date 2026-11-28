/**
 * Stories for ConditionBadge — status effects coloured by polarity only
 * (negative --error, positive --success, neutral --foreground-muted), with
 * the condition icon carrying identity. Promoted from the app badge (#998).
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { ConditionBadge, ConditionList } from "@mythxengine/glyphkit";

const meta: Meta<typeof ConditionBadge> = {
  title: "4 Domain/ConditionBadge",
  component: ConditionBadge,
  parameters: { layout: "centered" },
  args: { name: "poisoned", duration: 3, size: "default" },
  argTypes: {
    polarity: { control: "inline-radio", options: [undefined, "negative", "positive", "neutral"] },
    size: { control: "inline-radio", options: ["default", "compact", "icon"] },
  },
};
export default meta;
type Story = StoryObj<typeof ConditionBadge>;

const SIZES = ["default", "compact", "icon"] as const;
const SAMPLES = [
  { name: "poisoned", duration: 3 },
  { name: "blessed", duration: 2 },
  { name: "concentrating" },
] as const;

export const Playground: Story = {};

/** Every size × polarity (negative, positive, neutral — looked up by name). */
export const Matrix: Story = {
  render: () => (
    <div className="flex flex-col gap-3" data-testid="matrix">
      {SIZES.map((size) => (
        <div key={size} className="flex items-center gap-2">
          <span className="w-16 text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
            {size}
          </span>
          {SAMPLES.map((c) => (
            <ConditionBadge key={c.name} {...c} size={size} />
          ))}
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Poisoned, 3 rounds" })).toBeTruthy();
    await expect(canvas.getByRole("img", { name: "Concentrating" })).toBeTruthy();
    const polarities = Array.from(
      canvasElement.querySelectorAll<HTMLElement>('[data-size="default"]')
    ).map((el) => el.dataset.polarity);
    await expect(polarities).toEqual(["negative", "positive", "neutral"]);
  },
};

/** Explicit polarity overrides the name lookup (homebrew conditions). */
export const ExplicitPolarity: Story = {
  render: () => (
    <div className="flex gap-2">
      <ConditionBadge name="marked" polarity="negative" duration={1} />
      <ConditionBadge name="warded" polarity="positive" />
      <ConditionBadge name="disguised" polarity="neutral" />
    </div>
  ),
};

export const List: Story = {
  render: () => (
    <ConditionList
      conditions={["stunned", { name: "hasted", duration: 2 }, "hidden", "bleeding"]}
      onConditionClick={() => {}}
    />
  ),
};

export const IconList: Story = {
  render: () => (
    <ConditionList
      size="icon"
      conditions={["frightened", { name: "regenerating", duration: 4 }, "dodging"]}
    />
  ),
};
