/**
 * Layout A (Crawler) comp — the February-vision restoration candidate
 * for the play surface (handoffs/036-feb-vision-restoration.md).
 *
 * These stories exist to settle two things with real GameFrame
 * fixtures rather than argument:
 *
 *   C1  Does an image-forward layout hold at 1024×768, and does it
 *       still work when the window degrades to 800×600? See the
 *       `Degrade800x600` story — that is the decision surface.
 *   —   Is A actually better than the shipped C? See `AvsC`, which
 *       renders both layouts on the same frame at the same size.
 *
 * Window sizes are the real ones: tauri.conf.json sets the desktop
 * window to 1024×768 with a 960×720 minimum, so 1024×768 is the design
 * target and 800×600 is the honest worst case.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { GameFrame } from "@mythxengine/types";
import { TerminalFrame } from "../../apps/web/src/components/frame";
import { CrawlerFrame } from "./layouts/CrawlerFrame";
import {
  ALL_FRAMES,
  COMBAT_FRAME,
  DIALOGUE_FRAME,
  EXPLORATION_FRAME,
  PENDING_IMAGE_FRAME,
  REST_FRAME,
  SHOP_FRAME,
} from "./fixtures";

/** The degrade case that has no scene art at all — pack without art, or a failed generation. */
const NO_ART_FRAME: GameFrame = {
  ...EXPLORATION_FRAME,
  image: { url: null, status: "none" },
};

/** Turn nav is page-owned state; stories drive it so the overlay is exercised. */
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
      <CrawlerFrame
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
  title: "4 Game Frame/Crawler (layout A candidate)",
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

// ---------------------------------------------------------------- 1024×768

export const Exploration: Story = { args: { frame: EXPLORATION_FRAME } };

export const Combat: Story = {
  name: "Combat (band pinned under the tableau)",
  args: { frame: COMBAT_FRAME },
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
          "This is the fallback that makes an image-forward layout safe to ship: a pack with no " +
          "art, or a generation that failed, degrades toward Terminal instead of leaving a hole.",
      },
    },
  },
};

export const Degrade800x600: Story = {
  name: "◆ C1 — degrade to 800×600",
  args: { frame: COMBAT_FRAME, width: 800, height: 600 },
  parameters: {
    docs: {
      description: {
        story:
          "The decision surface for open call C1. Combat is the densest scene type — pinned " +
          "enemy band plus party, world, narration and the action bar all at once. If A holds " +
          "here it holds everywhere; if it does not, the options are raising the window floor " +
          "to 1024×768 or dropping to a Terminal-shaped fallback below a breakpoint.",
      },
    },
  },
};

// ------------------------------------------------------------- A versus C

function AvsC({
  frame,
  width = 1024,
  height = 768,
}: {
  frame: GameFrame;
  width?: number;
  height?: number;
}) {
  const [aTarget, setATarget] = React.useState<string | null>(null);
  const [cTarget, setCTarget] = React.useState<string | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-6">
        <figure className="m-0 flex flex-col gap-2">
          <figcaption className="font-pixel text-[10px] uppercase tracking-widest text-[var(--accent)]">
            A · Crawler — candidate
          </figcaption>
          <div style={{ width, height }} className="border border-[var(--foreground-muted)]/30">
            <CrawlerFrame
              frame={frame}
              targetEnemyId={aTarget}
              onTargetEnemy={setATarget}
              instantNarration
            />
          </div>
        </figure>

        <figure className="m-0 flex flex-col gap-2">
          <figcaption className="font-pixel text-[10px] uppercase tracking-widest text-[var(--foreground-muted)]">
            C · Terminal — shipped
          </figcaption>
          <div style={{ width, height }} className="border border-[var(--foreground-muted)]/30">
            <TerminalFrame
              frame={frame}
              targetEnemyId={cTarget}
              onTargetEnemy={setCTarget}
              instantNarration
            />
          </div>
        </figure>
      </div>
    </div>
  );
}

export const AvsCComparison: StoryObj<typeof AvsC> = {
  name: "◆ A vs C — same frame, same size",
  render: (args) => <AvsC {...args} />,
  args: { frame: EXPLORATION_FRAME },
  parameters: {
    layout: "padded",
    docs: {
      description: {
        story:
          "The comparison the June pick was made without. Same GameFrame, same 1024×768 window. " +
          "C treats the scene art as a 266×150 inset floated into a monospace column; A treats " +
          "it as the viewport and moves location, time and turn nav onto it.",
      },
    },
  },
};

export const AvsCCombat: StoryObj<typeof AvsC> = {
  name: "◆ A vs C — combat",
  render: (args) => <AvsC {...args} />,
  args: { frame: COMBAT_FRAME },
  parameters: { layout: "padded" },
};
