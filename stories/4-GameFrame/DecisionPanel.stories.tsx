/**
 * Stories for the DecisionPanel (apps/web/src/components/frame) — the one
 * shell for every in-turn choice of the phased turn (#863 Phase 1):
 * confirm the stakes, push, resist, take a bargain.
 *
 * The panel is docked in the action-bar slot, not a modal (KJ decision 1,
 * #863, 2026-11-26), so each story renders it at the action bar's width
 * inside the 1024×768 play box: the bar spans the full surface minus the
 * frame padding.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import type { CharacterSnapshot, FrameAwaiting, OutcomeTier } from "@mythxengine/types";
import { DecisionPanel } from "../../apps/web/src/components/frame";
import {
  AWAITING_BARGAIN,
  AWAITING_PUSH,
  AWAITING_PUSH_CANNOT_IMPROVE,
  AWAITING_PUSH_TRAUMA,
  AWAITING_RESIST,
  AWAITING_STAKES,
  DECISION_ACTOR,
  DECISION_ACTOR_FRAYED,
} from "./fixtures";

function Harness({
  awaiting,
  actor = DECISION_ACTOR,
  currentTier,
  submitting,
  error,
}: {
  awaiting: FrameAwaiting;
  actor?: CharacterSnapshot;
  currentTier?: OutcomeTier;
  submitting?: boolean;
  error?: string;
}) {
  return (
    // 1024×768 play box; the action bar sits at the bottom, full width.
    <div
      style={{ width: 1024, height: 768 }}
      className="flex flex-col justify-end border border-[var(--foreground-muted)]/30 bg-[var(--background)] p-2"
    >
      <DecisionPanel
        awaiting={awaiting}
        actor={actor}
        currentTier={currentTier}
        submitting={submitting}
        error={error}
        onCommit={() => console.log("[story] commit", awaiting.decisionId)}
        onDecline={() => console.log("[story] decline", awaiting.decisionId)}
      />
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Decision Panel",
  component: Harness,
  parameters: { layout: "centered", viewport: { defaultViewport: "retro4x3" } },
};
export default meta;
type Story = StoryObj<typeof Harness>;

export const Stakes: Story = {
  args: { awaiting: AWAITING_STAKES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Roll" })).toHaveFocus();
    await expect(canvas.getByRole("button", { name: "Rethink" })).toBeInTheDocument();
  },
};

export const Push: Story = {
  args: { awaiting: AWAITING_PUSH, currentTier: "partial" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The safe choice holds focus: a stray Enter never spends stress.
    await expect(canvas.getByRole("button", { name: "Accept" })).toHaveFocus();
    await expect(canvas.getByRole("button", { name: "Push · 2 stress" })).toBeInTheDocument();
  },
};
export const PushKingdomQuest: Story = {
  ...Push,
  name: "Push (kingdom-quest)",
  globals: { theme: "kingdom-quest" },
};
export const PushNeonTerminal: Story = {
  ...Push,
  name: "Push (neon-terminal)",
  globals: { theme: "neon-terminal" },
};

export const PushTraumaCertain: Story = {
  args: { awaiting: AWAITING_PUSH_TRAUMA, actor: DECISION_ACTOR_FRAYED, currentTier: "failure" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This will break Wren/)).toBeInTheDocument();
  },
};
export const PushTraumaCertainKingdomQuest: Story = {
  ...PushTraumaCertain,
  name: "Push, trauma certain (kingdom-quest)",
  globals: { theme: "kingdom-quest" },
};
export const PushTraumaCertainNeonTerminal: Story = {
  ...PushTraumaCertain,
  name: "Push, trauma certain (neon-terminal)",
  globals: { theme: "neon-terminal" },
};

export const PushCannotImprove: Story = {
  args: { awaiting: AWAITING_PUSH_CANNOT_IMPROVE, currentTier: "partial" },
};

export const Resist: Story = {
  args: { awaiting: AWAITING_RESIST },
};

export const Bargain: Story = {
  args: { awaiting: AWAITING_BARGAIN },
};

export const Submitting: Story = {
  args: { awaiting: AWAITING_PUSH, currentTier: "partial", submitting: true },
};

export const SubmitError: Story = {
  args: {
    awaiting: AWAITING_PUSH,
    currentTier: "partial",
    error: "The GM didn't answer. Try again.",
  },
};
