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
import { expect, within } from "storybook/test";
import type { FrameResolution, FrameStressCosts, GameFrame } from "@mythxengine/types";
import {
  DecisionPanel,
  FrameSurface,
  RollStrip,
  type BeatDecisionChoice,
} from "../../apps/web/src/components/frame";
import {
  ALL_FRAMES,
  AWAITING_PUSH,
  AWAITING_TURN_BEATS,
  BEAT_NARRATION,
  BEAT_OUTCOME_GRATE,
  BEAT_OUTCOME_LANTERN,
  COMBAT_FRAME,
  DECISION_ACTOR,
  DIALOGUE_FRAME,
  EXPLORATION_FRAME,
  PENDING_IMAGE_FRAME,
  REST_FRAME,
  SHOP_FRAME,
  STACKED_TURN_CHOICES,
  STREAMING_TEXT,
  STREAMING_TURN_BEATS,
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
  beats,
  beatChoices,
  streamingText,
  decision,
}: {
  frame: GameFrame;
  width?: number;
  height?: number;
  withNav?: boolean;
  beats?: GameFrame[];
  beatChoices?: Record<string, BeatDecisionChoice>;
  streamingText?: string;
  decision?: React.ReactNode;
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
        beats={beats}
        beatChoices={beatChoices}
        streamingText={streamingText}
        busy={streamingText !== undefined}
        decision={decision}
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

// ------------------------------------------------ beat-based turn (#863)

/** Two rolls, no decision on either, then the prose. */
const MULTI_BEAT_TURN: GameFrame[] = [
  BEAT_OUTCOME_LANTERN,
  { ...BEAT_OUTCOME_GRATE, awaiting: undefined },
  BEAT_NARRATION,
];

export const MultiBeatTurn: Story = {
  name: "Multi-beat turn (two outcomes, then prose, stacked)",
  args: { frame: BEAT_NARRATION, beats: MULTI_BEAT_TURN },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("img", { name: /^d20 rolled/ })).toHaveLength(2);
  },
};

export const StreamingAfterBeats: Story = {
  name: "Streaming after beats (prose arriving under the dice)",
  args: {
    frame: BEAT_OUTCOME_GRATE,
    beats: STREAMING_TURN_BEATS,
    beatChoices: STACKED_TURN_CHOICES,
    streamingText: STREAMING_TEXT,
  },
};

export const AwaitingPush: Story = {
  name: "Awaiting push (DecisionPanel docks in the action bar)",
  args: {
    frame: BEAT_OUTCOME_GRATE,
    beats: AWAITING_TURN_BEATS,
    decision: (
      <DecisionPanel
        awaiting={AWAITING_PUSH}
        actor={DECISION_ACTOR}
        currentTier={BEAT_OUTCOME_GRATE.resolution?.tier}
        onCommit={() => console.log("[story] push")}
        onDecline={() => console.log("[story] accept")}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByPlaceholderText("what do you do?")).not.toBeInTheDocument();
  },
};

// ---------------------------------------------- RollStrip (action-bar dock)

/**
 * RollStrip comps (KJ playtest 2026-11-28: "show the roll somewhere else so
 * its not where images should render and doesnt shift the prose down").
 * One fixed 32px line meant to dock directly above the action bar; the
 * FrameSurface wiring is the next card. Each story stacks the strip on a
 * stand-in action bar at the 960px floor width, in deep-dungeon and
 * kingdom-quest.
 */
const STRIP_SUCCESS: FrameResolution = {
  ...(BEAT_OUTCOME_LANTERN.resolution as FrameResolution),
};

const STRIP_PARTIAL: FrameResolution = {
  ...(BEAT_OUTCOME_GRATE.resolution as FrameResolution),
};

const STRIP_CRIT_FAIL: FrameResolution = {
  tier: "critical_failure",
  summary: "The rung snaps; Bram drops into the black water and the bell stops.",
  testLabel: "MIGHT · DC 16",
  roll: { natural: 1, total: 3, margin: -13 },
  position: "desperate",
  effect: "limited",
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: false,
};

const STRIP_LONG_LABEL: FrameResolution = {
  ...STRIP_PARTIAL,
  testLabel:
    "Rusted Grappling Hook of the Drowned Bellwarden vs Silt-Choked Iron Grate · DC 18 · second attempt",
};

/** A world with mechanics.fitd.positionEffect off: test label only. */
const STRIP_NO_STAKES: FrameResolution = {
  ...STRIP_SUCCESS,
  position: undefined,
  effect: undefined,
};

const STRIP_RESIST: FrameStressCosts["resist"] = { min: 1, max: 3 };

function RollStripDock({
  resolution,
  resistCost,
}: {
  resolution: FrameResolution;
  resistCost?: FrameStressCosts["resist"];
}) {
  return (
    <div style={{ width: 960 }} className="flex flex-col bg-[var(--background)]">
      <RollStrip resolution={resolution} resistCost={resistCost} animateRoll />
      <div className="flex h-10 items-center border-pixel border-t-0 border-[var(--foreground-muted)] px-2 font-pixel text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
        what do you do?
      </div>
    </div>
  );
}

const STRIP_CASES: Array<{
  name: string;
  resolution: FrameResolution;
  resistCost?: FrameStressCosts["resist"];
}> = [
  { name: "success", resolution: STRIP_SUCCESS },
  {
    name: "partial, resist cost",
    resolution: STRIP_PARTIAL,
    resistCost: STRIP_RESIST,
  },
  { name: "critical failure", resolution: STRIP_CRIT_FAIL },
  { name: "long test label truncates", resolution: STRIP_LONG_LABEL },
  { name: "no position/effect", resolution: STRIP_NO_STAKES },
];

function stripStory(
  c: (typeof STRIP_CASES)[number],
  theme: "deep-dungeon" | "kingdom-quest"
): Story {
  return {
    name: `RollStrip — ${c.name} (${theme})`,
    args: { frame: EXPLORATION_FRAME },
    globals: { theme },
    render: () => <RollStripDock resolution={c.resolution} resistCost={c.resistCost} />,
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const strip = canvas.getByRole("status");
      await expect(strip.getBoundingClientRect().height).toBe(32);
    },
  };
}

export const RollStripSuccessDeepDungeon = stripStory(STRIP_CASES[0], "deep-dungeon");
export const RollStripPartialResistDeepDungeon = stripStory(STRIP_CASES[1], "deep-dungeon");
export const RollStripCritFailDeepDungeon = stripStory(STRIP_CASES[2], "deep-dungeon");
export const RollStripLongLabelDeepDungeon = stripStory(STRIP_CASES[3], "deep-dungeon");
export const RollStripNoStakesDeepDungeon = stripStory(STRIP_CASES[4], "deep-dungeon");

export const RollStripSuccessKingdomQuest = stripStory(STRIP_CASES[0], "kingdom-quest");
export const RollStripPartialResistKingdomQuest = stripStory(STRIP_CASES[1], "kingdom-quest");
export const RollStripCritFailKingdomQuest = stripStory(STRIP_CASES[2], "kingdom-quest");
export const RollStripLongLabelKingdomQuest = stripStory(STRIP_CASES[3], "kingdom-quest");
export const RollStripNoStakesKingdomQuest = stripStory(STRIP_CASES[4], "kingdom-quest");
