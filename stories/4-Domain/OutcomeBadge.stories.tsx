/**
 * Stories for OutcomeBadge + the outcome-tier tokens — the five-tier
 * resolution vocabulary ported from apps/web OutcomeBadge/OutcomeCard.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { OutcomeBadge, OUTCOME_TIERS, OUTCOME_TIER_IDS } from "@mythxengine/glyphkit";

const meta: Meta<typeof OutcomeBadge> = {
  title: "4 Domain/OutcomeBadge",
  component: OutcomeBadge,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof OutcomeBadge>;

export const AllTiers: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-2" data-testid="tiers">
      {OUTCOME_TIER_IDS.map((tier) => (
        <OutcomeBadge key={tier} outcome={tier} />
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const tier of OUTCOME_TIER_IDS) {
      await expect(canvas.getByText(OUTCOME_TIERS[tier].label)).toBeTruthy();
    }
    // Colors read the outcome-tier theme tokens.
    const badges = canvas.getByTestId("tiers").querySelectorAll(":scope > span");
    await expect(badges).toHaveLength(5);
    await expect(badges[0].className).toContain("--outcome-critical-success");
    await expect(badges[4].className).toContain("--outcome-critical-failure");
  },
};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-2">
      <OutcomeBadge outcome="critical_success" variant="large" />
      <OutcomeBadge outcome="success" variant="default" />
      <OutcomeBadge outcome="partial" variant="compact" />
      <OutcomeBadge outcome="failure" variant="mini" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // mini uses the short label
    await expect(canvas.getByText("FAIL")).toBeTruthy();
    await expect(canvas.getByText("Partial Success")).toBeTruthy();
  },
};

export const WithoutIcon: Story = {
  render: () => <OutcomeBadge outcome="success" showIcon={false} data-testid="no-icon" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("no-icon").querySelector("svg")).toBeNull();
  },
};

export const TierMetadata: Story = {
  render: () => (
    <table className="font-terminal text-[13px] text-[var(--foreground)]">
      <thead>
        <tr className="font-pixel text-[9px] uppercase text-[var(--foreground-muted)]">
          <th className="px-2 py-1 text-left">tier</th>
          <th className="px-2 py-1 text-left">banner label</th>
          <th className="px-2 py-1 text-left">token</th>
          <th className="px-2 py-1 text-left">swatch</th>
        </tr>
      </thead>
      <tbody>
        {OUTCOME_TIER_IDS.map((tier) => (
          <tr key={tier}>
            <td className="px-2 py-1">{tier}</td>
            <td className="px-2 py-1">{OUTCOME_TIERS[tier].bannerLabel}</td>
            <td className="px-2 py-1 font-mono">{OUTCOME_TIERS[tier].cssVar}</td>
            <td className="px-2 py-1">
              <span
                className="inline-block h-4 w-10 border border-[var(--foreground-muted)]"
                style={{ background: `var(${OUTCOME_TIERS[tier].cssVar})` }}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("PARTIAL — YES, BUT…")).toBeTruthy();
    // The tokens resolve to real colors under the active theme.
    const swatch = canvasElement.querySelector("tbody span") as HTMLElement;
    const resolved = getComputedStyle(swatch).backgroundColor;
    await expect(resolved).not.toBe("");
    await expect(resolved).not.toBe("rgba(0, 0, 0, 0)");
  },
};
