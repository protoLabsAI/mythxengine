/**
 * Stories for StakesChips — position/effect/test readout ported from
 * the frame surface (ParserInput inline chips + OutcomeCard chip row).
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Button, StakesChips } from "@mythxengine/glyphkit";

const meta: Meta<typeof StakesChips> = {
  title: "4 Domain/StakesChips",
  component: StakesChips,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof StakesChips>;

export const Inline: Story = {
  render: () => (
    <StakesChips
      stakes={{ position: "risky", effect: "standard", ability: "WIT", difficulty: "hard" }}
      data-testid="stakes"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("stakes");
    await expect(el.textContent).toContain("risky");
    await expect(el.textContent).toContain("standard");
    await expect(el.textContent).toContain("WIT · hard");
    // #998 floor: text the player decides a roll on is at least --typo-label
    await expect(el.className).toContain("text-[length:var(--typo-label)]");
  },
};

export const Chips: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-2">
      <StakesChips
        variant="chips"
        stakes={{ position: "controlled", effect: "great", skill: "stealth", difficulty: "easy" }}
        data-testid="chips"
      />
      <StakesChips variant="chips" stakes={{ position: "risky", effect: "standard" }} />
      <StakesChips variant="chips" stakes={{ position: "desperate", effect: "limited" }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("chips");
    // skill wins over ability in the test line
    await expect(el.textContent).toContain("stealth · easy");
    const chips = el.querySelectorAll("span.border-pixel");
    await expect(chips.length).toBeGreaterThanOrEqual(3);
    for (const chip of Array.from(chips)) {
      await expect(chip.className).toContain("text-[length:var(--typo-label)]");
    }
  },
};

export const Tinted: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-2">
      <StakesChips
        variant="tinted"
        showTest={false}
        stakes={{ position: "controlled", effect: "great" }}
        data-testid="tinted"
      />
      <StakesChips
        variant="tinted"
        showTest={false}
        stakes={{ position: "risky", effect: "standard" }}
      />
      <StakesChips
        variant="tinted"
        stakes={{ position: "desperate", effect: "limited", ability: "MIGHT", difficulty: "hard" }}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const el = canvas.getByTestId("tinted");
    await expect(el.textContent).toContain("Controlled");
    await expect(el.textContent).toContain("Great");
    await expect(canvas.getByText("Desperate").className).toContain("var(--error)");
    await expect(canvas.getByText("MIGHT · hard")).toBeTruthy();
  },
};

export const OnActionButton: Story = {
  render: () => (
    <div className="flex flex-wrap gap-1.5">
      <Button variant="secondary" size="sm">
        SNEAK PAST
        <StakesChips
          className="ml-1"
          stakes={{ position: "controlled", effect: "limited", skill: "stealth" }}
        />
      </Button>
      <Button variant="secondary" size="sm">
        RUSH THE DOOR
        <StakesChips
          className="ml-1"
          stakes={{ position: "desperate", effect: "great", ability: "MIGHT", difficulty: "hard" }}
        />
      </Button>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("desperate")).toBeTruthy();
    await expect(canvas.getByText("MIGHT · hard")).toBeTruthy();
    // At --typo-label the inline stakes still fit inside the sm button's height
    const stakesRow = canvas.getByText("MIGHT · hard").parentElement!;
    const button = stakesRow.closest("button")!;
    await expect(stakesRow.getBoundingClientRect().height).toBeLessThanOrEqual(
      button.getBoundingClientRect().height
    );
  },
};
