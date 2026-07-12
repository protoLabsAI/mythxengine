/**
 * Stories for SegmentClock — situation-clock display ported from
 * apps/web ClockDisplay + the frame surface's paused/redacted treatments.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { SegmentClock, REDACTED_CLOCK_LABEL } from "@mythxengine/glyphkit";

const meta: Meta<typeof SegmentClock> = {
  title: "4 Domain/SegmentClock",
  component: SegmentClock,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof SegmentClock>;

export const Countdown: Story = {
  render: () => (
    <div style={{ width: 280 }}>
      <SegmentClock
        label="The Ritual Completes"
        filled={4}
        total={6}
        mode="countdown"
        doom="The choir goes silent and the tide turns black."
        data-testid="clock"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clock = canvas.getByTestId("clock");
    await expect(canvas.getByText("The Ritual Completes")).toBeTruthy();
    await expect(canvas.getByText("4/6")).toBeTruthy();
    // 6 segments rendered
    await expect(clock.querySelectorAll(".h-4.w-4")).toHaveLength(6);
    // doom text as tooltip
    await expect(clock.getAttribute("title")).toContain("choir");
  },
};

export const Doom: Story = {
  render: () => (
    <div style={{ width: 280 }}>
      <SegmentClock
        label="The Ritual Completes"
        filled={6}
        total={6}
        mode="countdown"
        data-testid="doom-clock"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("TIME'S UP!")).toBeTruthy();
    await expect(canvas.getByTestId("doom-clock").className).toContain("animate-pixel-pulse");
  },
};

export const Progress: Story = {
  render: () => (
    <div className="flex flex-col gap-3" style={{ width: 280 }}>
      <SegmentClock label="Repair the Hull" filled={3} total={8} mode="progress" />
      <SegmentClock
        label="Win the Crew"
        filled={4}
        total={4}
        mode="progress"
        data-testid="complete"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("COMPLETE")).toBeTruthy();
  },
};

export const Paused: Story = {
  render: () => (
    <SegmentClock label="Harbor Patrol" filled={2} total={6} paused data-testid="paused" />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clock = canvas.getByTestId("paused");
    await expect(clock.className).toContain("opacity-60");
    await expect(clock.textContent).toContain("⏸");
  },
};

export const Redacted: Story = {
  render: () => (
    <div className="flex flex-col gap-3" style={{ width: 280 }}>
      <SegmentClock label="The Betrayal" filled={3} total={4} redacted data-testid="redacted" />
      <SegmentClock label="The Betrayal" filled={3} total={4} redacted variant="compact" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const clock = canvas.getByTestId("redacted");
    // Hidden clocks arrive redacted: block label, no stage numbers.
    await expect(clock.textContent).toContain(REDACTED_CLOCK_LABEL);
    await expect(clock.textContent).not.toContain("The Betrayal");
    await expect(clock.textContent).toContain("?/?");
  },
};

export const Compact: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <SegmentClock label="Alarm" filled={2} total={4} variant="compact" />
      <SegmentClock label="Reinforcements" filled={5} total={6} variant="compact" />
      <SegmentClock label="Escape Route" filled={1} total={4} mode="progress" variant="compact" />
    </div>
  ),
};

export const Pie: Story = {
  render: () => (
    <div className="flex gap-4">
      <SegmentClock label="Ritual" filled={4} total={6} variant="pie" data-testid="pie" />
      <SegmentClock label="Rescue" filled={2} total={8} mode="progress" variant="pie" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pie = canvas.getByTestId("pie");
    await expect(pie.querySelector("svg")).not.toBeNull();
    await expect(pie.textContent).toContain("4/6");
  },
};
