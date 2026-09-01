/**
 * Stories for the frame loop's play surface
 * (apps/web/src/components/frame) — layout **A (Crawler)**.
 *
 * The June 2026 pick was C (Terminal), on the stated grounds that it
 * handled the 4:3 window best. That constraint did not exist:
 * `tauri.conf.json` opens at 1024×768 with a 960×720 floor and `/frame`
 * renders into a fixed 1024×768 box, so `frame-loop-design.md`'s
 * "degrade to 800×600" was unreachable — and C was the most
 * transcript-like of the three layouts, which is the shape the product
 * has been trying to escape since February. A is now the surface; the
 * Terminal component and its A/B comps are deleted (greenfield rule —
 * git history has them). See handoffs/036-feb-vision-restoration.md.
 *
 * Fixtures are real GameFrame envelopes; selection state lives here the
 * way the live page owns it.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { GameFrame } from "@mythxengine/types";
import { FrameSurface } from "../../apps/web/src/components/frame";
import {
  ALL_FRAMES,
  COMBAT_FRAME,
  DIALOGUE_FRAME,
  EXPLORATION_FRAME,
  PENDING_IMAGE_FRAME,
  REST_FRAME,
  SHOP_FRAME,
} from "./fixtures";

/** No scene art at all — a pack without art, or a generation that failed. */
const NO_ART_FRAME: GameFrame = {
  ...EXPLORATION_FRAME,
  image: { url: null, status: "none" },
};

/** Turn nav is page-owned state; stories drive it so the controls are exercised. */
function useTurnNav(current: number, total: number) {
  const [turn, setTurn] = React.useState(current);
  return {
    current: turn,
    total,
    canPrev: turn > 1,
    canNext: turn < total,
    onPrev: () => setTurn((t) => Math.max(1, t - 1)),
    onNext: () => setTurn((t) => Math.min(total, t + 1)),
  };
}

function Harness({
  frame,
  width = 1024,
  height = 768,
  withNav = false,
}: {
  frame: GameFrame;
  width?: number;
  height?: number;
  withNav?: boolean;
}) {
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = React.useState<string | null>(null);
  const turnNav = useTurnNav(frame.turn, frame.turn + 3);

  return (
    <div style={{ width, height }} className="border border-[var(--foreground-muted)]/30">
      <FrameSurface
        frame={frame}
        targetEnemyId={targetEnemyId}
        selectedChoiceId={selectedChoiceId}
        onTargetEnemy={setTargetEnemyId}
        onSelectDialogueResponse={setSelectedChoiceId}
        onSelectShopItem={setSelectedChoiceId}
        onSelectRestOption={setSelectedChoiceId}
        onSubmit={(s) => console.log("[story] submit", s)}
        turnNav={withNav ? turnNav : undefined}
        instantNarration
      />
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Frame Surface",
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

// ------------------------------------------------ scene types at 1024×768

export const Exploration: Story = { args: { frame: EXPLORATION_FRAME } };

export const Combat: Story = {
  name: "Combat (band pinned under the tableau)",
  args: { frame: COMBAT_FRAME },
  parameters: {
    docs: {
      description: {
        story:
          "The combat band sits outside the narration scroll, directly under the encounter " +
          "tableau — targeting has to stay reachable while you read. Dialogue, shop and rest " +
          "bands follow their prose inside the scroll instead, because those choices only " +
          "make sense after the line lands.",
      },
    },
  },
};

export const Dialogue: Story = { args: { frame: DIALOGUE_FRAME } };
export const Shop: Story = { args: { frame: SHOP_FRAME } };
export const Rest: Story = { args: { frame: REST_FRAME } };

export const TurnHistory: Story = {
  name: "Turn history (nav overlays the art)",
  args: { frame: EXPLORATION_FRAME, withNav: true },
};

// ---------------------------------------------------------- degrade paths

export const ImagePending: Story = {
  name: "Image pending (frame never waits on art)",
  args: { frame: PENDING_IMAGE_FRAME },
};

export const NoArt: Story = {
  name: "No art at all (viewport collapses)",
  args: { frame: NO_ART_FRAME },
  parameters: {
    docs: {
      description: {
        story:
          '`image.status: "none"` drops the viewport entirely and narration takes the height. ' +
          "The location, time and turn controls normally drawn on the art move into the " +
          "narration panel rather than vanishing with it. This is the fallback that makes an " +
          "image-forward layout safe to ship: a pack with no art, or a generation that failed, " +
          "degrades to a text-first screen instead of leaving a hole.",
      },
    },
  },
};

export const FloorSize: Story = {
  name: "Smallest real window (960×720)",
  args: { frame: COMBAT_FRAME, width: 960, height: 720 },
  parameters: {
    docs: {
      description: {
        story:
          "The smallest window the play surface can actually be handed, on the densest scene " +
          "type. `tauri.conf.json` opens at 1024×768 and sets `minWidth: 960 / minHeight: 720`, " +
          "and `/frame` renders into a fixed 1024×768 box clamped by the viewport — so nothing " +
          "smaller is reachable in the shipped app. The scene viewport is the slot that yields " +
          "when height gets tight; narration holds a floor of roughly three lines.",
      },
    },
  },
};
