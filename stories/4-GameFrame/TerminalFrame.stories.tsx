/**
 * Stories for the PROMOTED TerminalFrame play surface
 * (apps/web/src/components/frame) — the frame loop's chosen direction.
 * Fixtures are real GameFrame envelopes; selection state lives here
 * the way the live page will own it.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { GameFrame } from "@mythxengine/types";
import { TerminalFrame } from "../../apps/web/src/components/frame";
import {
  ALL_FRAMES,
  COMBAT_FRAME,
  DIALOGUE_FRAME,
  EXPLORATION_FRAME,
  PENDING_IMAGE_FRAME,
  REST_FRAME,
  SHOP_FRAME,
} from "./fixtures";

function Harness({ frame }: { frame: GameFrame }) {
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = React.useState<string | null>(null);
  return (
    <div style={{ width: 1000, height: 730 }}>
      <TerminalFrame
        frame={frame}
        targetEnemyId={targetEnemyId}
        selectedChoiceId={selectedChoiceId}
        onTargetEnemy={setTargetEnemyId}
        onSelectDialogueResponse={setSelectedChoiceId}
        onSelectShopItem={setSelectedChoiceId}
        onSelectRestOption={setSelectedChoiceId}
        onSubmit={(s) => console.log("[story] submit", s)}
      />
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Terminal (promoted)",
  component: Harness,
  parameters: { layout: "centered" },
  argTypes: {
    frame: {
      options: Object.keys(ALL_FRAMES),
      mapping: ALL_FRAMES,
      control: { type: "select" },
    },
  },
};
export default meta;
type Story = StoryObj<typeof Harness>;

export const Exploration: Story = { args: { frame: EXPLORATION_FRAME } };
export const Combat: Story = { args: { frame: COMBAT_FRAME } };
export const Dialogue: Story = { args: { frame: DIALOGUE_FRAME } };
export const Shop: Story = { args: { frame: SHOP_FRAME } };
export const Rest: Story = { args: { frame: REST_FRAME } };
export const ImagePending: Story = {
  name: "Image Pending (frame never waits)",
  args: { frame: PENDING_IMAGE_FRAME },
};
