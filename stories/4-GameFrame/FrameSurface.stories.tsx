/**
 * Stories for the frame loop's play surface (apps/web/src/components/frame):
 * the scene over the chat log (#1291 M1.3), the layout the PlayScreenChat
 * comp proves.
 *
 *   - the scene band — 40% of the height, max 360px, art cover-cropped from
 *     the centre — always holds its space; pending and failed art show the
 *     same quiet placeholder (it pulses only while pending) — and so does a
 *     session with no image provider at all: the band never collapses;
 *   - SceneHud is the only thing on the art (KJ: "keep the HUD minimal and
 *     clean") — no turn counter, no paging arrows;
 *   - TurnLog below, fed by `toLogBlocks(frames, { pendingPlayerLine })`;
 *   - the action bar (suggestions + parser input) at the bottom.
 *
 * The Party/World side column and the docked RollStrip are gone: the party
 * strip and clocks live on the HUD, the roll is an outcome card in the log.
 *
 * Fixtures are real GameFrame envelopes; selection state lives here the way
 * the live page owns it.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import type { FrameResolution, GameFrame } from "@mythxengine/types";
import { DecisionPanel, FrameSurface, OutcomeCard } from "../../apps/web/src/components/frame";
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
  STREAMING_TEXT,
  STREAMING_TURN_BEATS,
} from "./fixtures";

/** The smallest window the shipped app can hand the surface (tauri.conf.json min size). */
const SCREEN_WIDTH = 960;
const SCREEN_HEIGHT = 720;

/** Art that was coming and settled to none — a failed generation. */
const FAILED_ART_FRAME: GameFrame = {
  ...EXPLORATION_FRAME,
  id: "frame-12-failed",
  image: { url: null, status: "none" },
};

/** Two earlier turns, so every story's log has history above the live turn. */
function historyFor(frame: GameFrame): GameFrame[] {
  return [
    {
      ...EXPLORATION_FRAME,
      id: `history-${frame.turn - 2}`,
      turn: frame.turn - 2,
      playerInput: "Follow the bell down the stair",
      narration:
        "The stair ends at a flooded landing. Black water laps at the third step, and somewhere below a bell tolls — slow, patient, wrong.",
    },
    {
      ...EXPLORATION_FRAME,
      id: `history-${frame.turn - 1}`,
      turn: frame.turn - 1,
      playerInput: "Kez checks the grate for tracks",
      narration:
        "Fresh scratches ring the lock, and a smear of tallow on the bars. Someone came through here tonight with a candle and a key they didn't trust.",
    },
  ];
}

function Harness({
  frame,
  width = SCREEN_WIDTH,
  height = SCREEN_HEIGHT,
  beats,
  streamingText,
  pendingPlayerLine,
  noArt,
  decision,
}: {
  frame: GameFrame;
  width?: number;
  height?: number;
  beats?: GameFrame[];
  streamingText?: string;
  pendingPlayerLine?: string;
  /** No frame in the session ever carried art (no image provider configured). */
  noArt?: boolean;
  decision?: React.ReactNode;
}) {
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = React.useState<string | null>(null);
  const frames = React.useMemo(
    () => [
      ...historyFor(frame).map((f) =>
        noArt ? { ...f, image: { url: null, status: "none" as const } } : f
      ),
      ...(beats && beats.length > 0 ? beats : [frame]),
    ],
    [frame, beats, noArt]
  );

  return (
    <div style={{ width, height }} className="border border-[var(--foreground-muted)]/30">
      <FrameSurface
        frame={frame}
        frames={frames}
        beats={beats}
        targetEnemyId={targetEnemyId}
        selectedChoiceId={selectedChoiceId}
        onTargetEnemy={setTargetEnemyId}
        onSelectDialogueResponse={setSelectedChoiceId}
        onSelectShopItem={setSelectedChoiceId}
        onSelectRestOption={setSelectedChoiceId}
        onSubmit={(s) => console.log("[story] submit", s)}
        instantNarration
        streamingText={streamingText}
        pendingPlayerLine={pendingPlayerLine}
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

/** The layout every scene shares: band + HUD, log, input — and nothing else. */
async function expectSceneOverChat(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const band = canvasElement.querySelector('[data-band="scene"]');
  await expect(band).not.toBeNull();
  await expect(within(band as HTMLElement).getByTestId("scene-hud")).toBeInTheDocument();
  await expect(canvas.getByRole("log", { name: "Story so far" })).toBeInTheDocument();
  await expect(canvas.queryByRole("complementary")).not.toBeInTheDocument();
  await expect(canvas.queryByRole("button", { name: "Previous turn" })).not.toBeInTheDocument();
  await expect(canvas.queryByText(/TURN \d+/)).not.toBeInTheDocument();
}

// --------------------------------------------- scene types at the floor

export const Exploration: Story = {
  args: { frame: EXPLORATION_FRAME },
  play: async ({ canvasElement }) => expectSceneOverChat(canvasElement),
};

export const Combat: Story = {
  name: "Combat (targeting pinned above the input)",
  args: { frame: COMBAT_FRAME },
  parameters: {
    docs: {
      description: {
        story:
          "The combat band sits outside the log, directly above the input — targeting has to " +
          "stay reachable while you read. Dialogue, shop and rest are cards in the log " +
          "instead (#1291 M2.2).",
      },
    },
  },
  play: async ({ canvasElement }) => expectSceneOverChat(canvasElement),
};

export const Dialogue: Story = { args: { frame: DIALOGUE_FRAME } };
export const Shop: Story = { args: { frame: SHOP_FRAME } };
export const Rest: Story = { args: { frame: REST_FRAME } };

export const DesktopWindow: Story = {
  name: "Default window (1024×768)",
  args: { frame: EXPLORATION_FRAME, width: 1024, height: 768 },
};

// ---------------------------------------------------------- art states

export const ImagePending: Story = {
  name: "Image pending (band holds its space, narration never waits)",
  args: { frame: PENDING_IMAGE_FRAME },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-art="pending"]')).not.toBeNull();
  },
};

export const ImageFailed: Story = {
  name: "Image failed (still placeholder, never an error)",
  args: { frame: FAILED_ART_FRAME },
  play: async ({ canvasElement }) => {
    const placeholder = canvasElement.querySelector('[data-art="failed"]') as HTMLElement;
    await expect(placeholder).not.toBeNull();
    await expect(placeholder.dataset.pulse).toBe("false");
    await expect(within(canvasElement).queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const NoArtConfigured: Story = {
  name: "No art configured (the band holds its space with the placeholder)",
  args: { frame: FAILED_ART_FRAME, noArt: true },
  parameters: {
    docs: {
      description: {
        story:
          "With no image generation configured, no frame ever carries art — the scene band " +
          "still keeps its full height (40%, max 360px) and shows the still placeholder, " +
          "with the SceneHud on it as usual. It never collapses to a plate row.",
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expectSceneOverChat(canvasElement);
    const band = canvasElement.querySelector('[data-band="scene"]') as HTMLElement;
    await expect(band.getBoundingClientRect().height).toBeGreaterThan(40);
    const placeholder = band.querySelector('[data-art="failed"]') as HTMLElement;
    await expect(placeholder).not.toBeNull();
    await expect(placeholder.dataset.pulse).toBe("false");
    await expect(canvasElement.querySelector('[data-band="plates"]')).toBeNull();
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
  name: "Multi-beat turn (two outcome cards, then prose, in the log)",
  args: { frame: BEAT_NARRATION, beats: MULTI_BEAT_TURN },
  play: async ({ canvasElement }) => {
    const log = within(canvasElement).getByRole("log", { name: "Story so far" });
    await expect(within(log).getAllByRole("img", { name: /^d20 rolled/ })).toHaveLength(2);
  },
};

export const StreamingAfterBeats: Story = {
  name: "Streaming after beats (prose arriving under the dice)",
  args: {
    frame: BEAT_OUTCOME_GRATE,
    beats: STREAMING_TURN_BEATS,
    streamingText: STREAMING_TEXT,
  },
};

export const StreamingNextTurn: Story = {
  name: "Streaming a new turn (the player's line opens it)",
  args: {
    frame: EXPLORATION_FRAME,
    pendingPlayerLine: "Pry the grate open",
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

// ---------------------------------------------- OutcomeCard (the roll in the log)

/**
 * OutcomeCard comps (KJ playtest 2026-11-29: the roll is a small card under
 * the turn's prose — die, trait, "needs N" and the tier, no position/effect,
 * no summary, no resist cost). It was the RollStrip docked under the
 * narration; in the chat-log screen it is TurnLog's outcome row. Each story
 * closes a stand-in log turn with the card at the 960px floor width, in
 * deep-dungeon and kingdom-quest.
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

function OutcomeCardInline({ resolution }: { resolution: FrameResolution }) {
  return (
    <div
      style={{ width: 960 }}
      className="flex flex-col gap-3 border-pixel border-[var(--foreground-muted)] bg-[var(--background)] p-3 font-mono"
    >
      <p className="text-[13px] leading-relaxed text-[var(--foreground)]">
        Silt gives under your boots as you lean on the grate.
      </p>
      <OutcomeCard resolution={resolution} animateRoll />
    </div>
  );
}

const STRIP_CASES: Array<{ name: string; resolution: FrameResolution }> = [
  { name: "success", resolution: STRIP_SUCCESS },
  { name: "partial", resolution: STRIP_PARTIAL },
  { name: "critical failure", resolution: STRIP_CRIT_FAIL },
  { name: "long test label truncates", resolution: STRIP_LONG_LABEL },
  { name: "no position/effect", resolution: STRIP_NO_STAKES },
];

function stripStory(
  c: (typeof STRIP_CASES)[number],
  theme: "deep-dungeon" | "kingdom-quest"
): Story {
  return {
    name: `OutcomeCard — ${c.name} (${theme})`,
    args: { frame: EXPLORATION_FRAME },
    globals: { theme },
    render: () => <OutcomeCardInline resolution={c.resolution} />,
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const card = canvas.getByRole("status");
      // The card closes the turn, under the prose.
      await expect(card.parentElement?.lastElementChild).toBe(card);
      // No mechanic chrome: no position/effect, no resist cost.
      const visible = card.querySelector(":scope > [aria-hidden='true']");
      await expect(visible?.textContent ?? "").not.toMatch(
        /controlled|risky|desperate|limited|standard|great|resist/i
      );
    },
  };
}

export const OutcomeCardSuccessDeepDungeon = stripStory(STRIP_CASES[0], "deep-dungeon");
export const OutcomeCardPartialDeepDungeon = stripStory(STRIP_CASES[1], "deep-dungeon");
export const OutcomeCardCritFailDeepDungeon = stripStory(STRIP_CASES[2], "deep-dungeon");
export const OutcomeCardLongLabelDeepDungeon = stripStory(STRIP_CASES[3], "deep-dungeon");
export const OutcomeCardNoStakesDeepDungeon = stripStory(STRIP_CASES[4], "deep-dungeon");

export const OutcomeCardSuccessKingdomQuest = stripStory(STRIP_CASES[0], "kingdom-quest");
export const OutcomeCardPartialKingdomQuest = stripStory(STRIP_CASES[1], "kingdom-quest");
export const OutcomeCardCritFailKingdomQuest = stripStory(STRIP_CASES[2], "kingdom-quest");
export const OutcomeCardLongLabelKingdomQuest = stripStory(STRIP_CASES[3], "kingdom-quest");
export const OutcomeCardNoStakesKingdomQuest = stripStory(STRIP_CASES[4], "kingdom-quest");
