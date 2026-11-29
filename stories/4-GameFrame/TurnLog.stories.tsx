/**
 * TurnLog (#1291 M1.2) — the chat log that replaces BeatReel: typed blocks
 * from `toLogBlocks`, one group per turn, past turns dimmed to
 * --foreground-secondary, the roll as the inline card with its consequence
 * lines under it, leads as one line, an image beat as a picture card that
 * holds its 4:3 box while it generates (#1291 M3.3), and dialogue, shop and
 * rest as scene cards after the turn's prose (#1291 M2.2). Shown at the 960×720 floor's log size
 * in both presets.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import type { GameFrame } from "@mythxengine/types";
import {
  TurnLog,
  toLogBlocks,
  type TurnLogBlock,
  type TurnLogCardState,
} from "../../apps/web/src/components/frame";
import {
  BEAT_NARRATION,
  BEAT_OUTCOME_GRATE,
  BEAT_OUTCOME_LANTERN,
  BEAT_STAKES,
  DIALOGUE_FRAME,
  RESOLUTION_LEAK_TICK,
  REST_FRAME,
  SHOP_FRAME,
  STREAMING_TEXT,
  pixelScene,
} from "./fixtures";

/** The log's box inside the 960×720 play screen (below the scene band). */
const LOG_WIDTH = 944;
const LOG_HEIGHT = 380;

type Theme = "kingdom-quest" | "deadband-grim";

function beat(source: GameFrame, turn: number, id: string, extra: Partial<GameFrame> = {}) {
  return { ...source, turn, id, ...extra };
}

/** Turn 12: prose only. Turn 13: a roll that ticked a clock, prose, a lead. Turn 14: the pry. */
const HISTORY_FRAMES: GameFrame[] = [
  beat(BEAT_NARRATION, 12, "f12", {
    playerInput: "Follow the bell down the stair",
    narration:
      "The stair ends at a flooded landing. Black water laps at the third step, and somewhere below a bell tolls — slow, patient, wrong.",
  }),
  beat(BEAT_OUTCOME_LANTERN, 13, "f13-b1", {
    playerInput: "Kez checks the grate for tracks",
    resolution: RESOLUTION_LEAK_TICK,
  }),
  beat(BEAT_NARRATION, 13, "f13", {
    playerInput: "Kez checks the grate for tracks",
    narration:
      "Fresh scratches ring the lock, and a smear of tallow on the bars. Someone came through here tonight with a candle and a key they didn't trust.",
    leadsRevealed: [
      {
        id: "lead-tallow",
        information: "The candle-maker on Lantern Row sells that tallow.",
        targetSituationName: "Lantern Row",
        discoveryMethod: "examined the grate",
      },
    ],
  }),
  beat(BEAT_STAKES, 14, "f14-b1"),
  beat(BEAT_OUTCOME_GRATE, 14, "f14-b2", { awaiting: undefined }),
  beat(BEAT_NARRATION, 14, "f14"),
];

const HISTORY_BLOCKS = toLogBlocks(HISTORY_FRAMES);

/** Mid-turn 14: the roll is in, the prose still streaming. */
const STREAMING_BLOCKS = toLogBlocks(HISTORY_FRAMES.slice(0, 5));
const STREAMING_LIVE = new Set(STREAMING_BLOCKS.filter((b) => b.turn === 14).map((b) => b.key));

/** Twenty turns — the log overflows and lands at the bottom. */
const LONG_FRAMES: GameFrame[] = Array.from({ length: 20 }, (_, i) =>
  beat(BEAT_NARRATION, i + 1, `long-${i + 1}`, {
    playerInput: `Press on, step ${i + 1}`,
    narration: `Step ${i + 1}. The water rises another inch; the bell keeps its slow count below.`,
  })
);
const LONG_BLOCKS = toLogBlocks(LONG_FRAMES);

/** Turn 15: a picture that landed. Turn 16: a picture still generating. */
const BELL_RINGER_ART = pixelScene(89, ["#2a3a4e", "#1e2a3a", "#121c28", "#0a1018"], "#9fc3d8");
const IMAGE_FRAMES: GameFrame[] = [
  beat(BEAT_NARRATION, 15, "f15-b0", {
    playerInput: "Wade toward the bell",
    narration: "Something stands in the water beneath the bell rope.",
  }),
  beat(BEAT_NARRATION, 15, "f15-b1", {
    playerInput: "Wade toward the bell",
    beatKind: "image",
    narration: "",
    picture: {
      image: { url: BELL_RINGER_ART, status: "ready" },
      subject: "The drowned bell-ringer",
    },
  }),
  beat(BEAT_NARRATION, 15, "f15", {
    playerInput: "Wade toward the bell",
    narration: "It turns its head, slowly, and the rope sways with it.",
  }),
  beat(BEAT_NARRATION, 16, "f16-b0", {
    playerInput: "Look up at the belfry",
    narration: "Above, a shape unfolds from the rafters.",
  }),
  beat(BEAT_NARRATION, 16, "f16-b1", {
    playerInput: "Look up at the belfry",
    beatKind: "image",
    narration: "",
    picture: { image: { url: null, status: "pending" }, subject: "The rafter-thing" },
  }),
];
const IMAGE_BLOCKS = toLogBlocks(IMAGE_FRAMES);

/** Turns 18, 21, 24: a dialogue, a shop, a rest — each its scene card after the prose. */
const SCENE_CARD_BLOCKS = toLogBlocks([DIALOGUE_FRAME, SHOP_FRAME, REST_FRAME]);
const noop = () => {};
const SCENE_CARDS: TurnLogCardState = {
  onDialogueResponse: noop,
  onShopItem: noop,
  onRestOption: noop,
};

function TurnLogComp({
  blocks,
  streamingText,
  liveKeys,
  cards,
}: {
  blocks: TurnLogBlock[];
  streamingText?: string;
  liveKeys?: ReadonlySet<string>;
  cards?: TurnLogCardState;
}) {
  return (
    <div
      data-testid="turn-log-comp"
      style={{ width: LOG_WIDTH, height: LOG_HEIGHT }}
      className="flex flex-col bg-[var(--background)] p-2"
    >
      <TurnLog
        blocks={blocks}
        streamingText={streamingText}
        liveKeys={liveKeys}
        cards={cards}
        className="flex-1 border-pixel border-[var(--foreground-secondary)] bg-[var(--surface)] p-3"
      />
    </div>
  );
}

const meta: Meta<typeof TurnLogComp> = {
  title: "4 Game Frame/Turn Log",
  component: TurnLogComp,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "The chat log (#1291 M1.2): typed blocks from toLogBlocks, one group per turn, past " +
          "turns dimmed. The roll is the inline card (trait, roll, needed, success/fail) with " +
          "its consequence lines under it; leads are one line. Every story ships in " +
          "kingdom-quest and deadband-grim.",
      },
    },
  },
  args: { blocks: HISTORY_BLOCKS },
};
export default meta;
type Story = StoryObj<typeof TurnLogComp>;

function story(
  name: string,
  theme: Theme,
  args: Partial<React.ComponentProps<typeof TurnLogComp>>,
  description: string,
  play: Story["play"]
): Story {
  return {
    name: `${name} (${theme})`,
    args,
    globals: { theme },
    parameters: { docs: { description: { story: description } } },
    play,
  };
}

const groupsOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>("section[data-turn]"));

// ThreeTurnHistory — settled history, the latest turn bright.
const HISTORY_DOC =
  "Three settled turns: player line, prose, the roll card with its clock-tick line, a lead. " +
  "Turns 12 and 13 dim; turn 14 reads at full strength. History renders at once — no reveal, " +
  "no die tumble.";
const historyPlay: Story["play"] = async ({ canvasElement }) => {
  const groups = groupsOf(canvasElement);
  await expect(groups.map((g) => g.dataset.past)).toEqual(["true", "true", "false"]);
  await expect(canvasElement.querySelectorAll("[data-revealing]").length).toBe(0);
  const canvas = within(canvasElement);
  await expect(canvas.getByText(/New lead: The candle-maker/)).toBeVisible();
  await expect(canvasElement.textContent ?? "").not.toMatch(/RISKY|STANDARD|CONTROLLED/);
};

export const ThreeTurnHistoryKingdomQuest = story(
  "ThreeTurnHistory",
  "kingdom-quest",
  {},
  HISTORY_DOC,
  historyPlay
);
export const ThreeTurnHistoryDeadbandGrim = story(
  "ThreeTurnHistory",
  "deadband-grim",
  {},
  HISTORY_DOC,
  historyPlay
);

// Streaming — the live turn's prose is still arriving.
const STREAMING_DOC =
  "Mid-turn: the roll landed live (the die tumbles once) and the prose is still streaming " +
  "with the ▌ cursor, kept out of the live region until it settles.";
const streamingArgs = {
  blocks: STREAMING_BLOCKS,
  streamingText: STREAMING_TEXT,
  liveKeys: STREAMING_LIVE,
};
const streamingPlay: Story["play"] = async ({ canvasElement }) => {
  const row = canvasElement.querySelector<HTMLElement>('[data-log-kind="streaming"]');
  await expect(row).not.toBeNull();
  await expect(row?.getAttribute("aria-hidden")).toBe("true");
  await expect(
    groupsOf(canvasElement)
      .at(-1)
      ?.contains(row as HTMLElement)
  ).toBe(true);
};

export const StreamingKingdomQuest = story(
  "Streaming",
  "kingdom-quest",
  streamingArgs,
  STREAMING_DOC,
  streamingPlay
);
export const StreamingDeadbandGrim = story(
  "Streaming",
  "deadband-grim",
  streamingArgs,
  STREAMING_DOC,
  streamingPlay
);

// LongLog — overflow; the log opens at the bottom.
const LONG_DOC =
  "Twenty turns: the log overflows its box and opens pinned to the bottom, on the latest turn.";
const longArgs = { blocks: LONG_BLOCKS };
const longPlay: Story["play"] = async ({ canvasElement }) => {
  const log = within(canvasElement).getByRole("log");
  await expect(log.scrollHeight).toBeGreaterThan(log.clientHeight);
  await expect(log.scrollHeight - log.scrollTop - log.clientHeight).toBeLessThan(32);
};

export const LongLogKingdomQuest = story("LongLog", "kingdom-quest", longArgs, LONG_DOC, longPlay);
export const LongLogDeadbandGrim = story("LongLog", "deadband-grim", longArgs, LONG_DOC, longPlay);

// ImageBlocks — a landed picture, and one still generating.
const IMAGE_DOC =
  "Image beats: a picture card in the beat's place — a fixed 4:3 box at most 280px wide in a " +
  "pixel border. Turn 15's art has landed (cover-cropped, alt = the subject); turn 16's is " +
  "still generating and holds its box with a quiet placeholder. No caption, no label.";
const imageArgs = { blocks: IMAGE_BLOCKS };
const imagePlay: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const img = canvas.getByRole("img", { name: "The drowned bell-ringer" });
  await expect(img).toBeVisible();
  const pending = canvasElement.querySelector<HTMLElement>('[data-log-image="pending"]');
  await expect(pending).not.toBeNull();
  for (const box of canvasElement.querySelectorAll<HTMLElement>("[data-log-image]")) {
    const { width, height } = box.getBoundingClientRect();
    await expect(width).toBeLessThanOrEqual(280);
    await expect(Math.abs(width / height - 4 / 3)).toBeLessThan(0.05);
  }
  await expect(canvasElement.textContent ?? "").not.toMatch(/rafter-thing|bell-ringer/);
};

export const ImageBlocksKingdomQuest = story(
  "ImageBlocks",
  "kingdom-quest",
  imageArgs,
  IMAGE_DOC,
  imagePlay
);
export const ImageBlocksDeadbandGrim = story(
  "ImageBlocks",
  "deadband-grim",
  imageArgs,
  IMAGE_DOC,
  imagePlay
);

// SceneCards — dialogue, shop and rest as cards in the log; only the newest answers.
const SCENE_CARDS_DOC =
  "Dialogue, shop and rest render as the frame's bands in the log, after the turn's prose and " +
  "before its decision. No label over them. Only the newest turn's card (the rest, turn 24) " +
  "answers; the dialogue and shop above it are read-only, their buttons disabled.";
const sceneCardsArgs = { blocks: SCENE_CARD_BLOCKS, cards: SCENE_CARDS };
const sceneCardsPlay: Story["play"] = async ({ canvasElement }) => {
  const card = (kind: string) =>
    canvasElement.querySelector<HTMLElement>(`[data-log-card="${kind}"]`);
  await expect(card("dialogue")?.dataset.interactive).toBe("false");
  await expect(card("shop")?.dataset.interactive).toBe("false");
  await expect(card("rest")?.dataset.interactive).toBe("true");
  for (const button of card("shop")?.querySelectorAll("button") ?? []) {
    await expect(button).toBeDisabled();
  }
  for (const button of card("rest")?.querySelectorAll("button") ?? []) {
    await expect(button).toBeEnabled();
  }
};

export const SceneCardsKingdomQuest = story(
  "SceneCards",
  "kingdom-quest",
  sceneCardsArgs,
  SCENE_CARDS_DOC,
  sceneCardsPlay
);
export const SceneCardsDeadbandGrim = story(
  "SceneCards",
  "deadband-grim",
  sceneCardsArgs,
  SCENE_CARDS_DOC,
  sceneCardsPlay
);
