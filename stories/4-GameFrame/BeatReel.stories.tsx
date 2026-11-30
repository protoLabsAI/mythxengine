/**
 * Stories for the BeatReel (apps/web/src/components/frame) — one turn's
 * beats stacked in the narration frame (#863 Phase 1). A comp for review
 * before the app wiring: FrameSurface itself is unchanged.
 *
 * KJ's calls (#863 comment 7206544838, 2026-11-12): beats STACK in commit
 * order (stakes line → outcome cards → resolved-decision line → prose →
 * actions); the decision panel docks in the action-bar slot — drawn here as
 * a static box labelled by its heading only, since DecisionPanel has its own
 * stories; a past beat shows history by dimming the others, with no
 * "VIEWING TURN" banner; no chip or label per mechanic.
 *
 * Each story renders inside the real 1024×768 play box, laid out the way
 * FrameSurface lays it out (scene viewport over the narration frame, party
 * and world column, action bar across the bottom).
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import { Frame } from "@mythxengine/glyphkit";
import type { FrameAwaiting, GameFrame } from "@mythxengine/types";
import {
  BeatReel,
  ParserInput,
  PartyPanel,
  WorldPanel,
  type BeatDecisionChoice,
} from "../../apps/web/src/components/frame";
import {
  AWAITING_TURN_BEATS,
  STACKED_TURN_BEATS,
  STACKED_TURN_CHOICES,
  STREAMING_TEXT,
  STREAMING_TURN_BEATS,
} from "./fixtures";

/** The DecisionPanel heading for each decision — all the placeholder shows. */
function decisionHeading(awaiting: FrameAwaiting): string {
  switch (awaiting.kind) {
    case "stakes_confirm":
      return awaiting.attempt;
    case "push":
      return "Push yourself?";
    case "resist":
      return "Resist the hook?";
    case "bargain":
      return "Take the bargain?";
  }
}

function Harness({
  beats,
  focusedIndex,
  streamingText,
  choices,
  reducedMotion,
}: {
  beats: GameFrame[];
  focusedIndex?: number;
  streamingText?: string;
  choices?: Record<string, BeatDecisionChoice>;
  reducedMotion?: boolean;
}) {
  const last = beats[beats.length - 1];
  // Open decision: the last beat is waiting and nothing has moved past it.
  const open = streamingText === undefined ? last?.awaiting : undefined;

  return (
    <div
      style={{ width: 1024, height: 768 }}
      className="border border-[var(--foreground-muted)]/30"
    >
      <div className="grid h-full min-h-0 w-full grid-cols-[minmax(0,1fr)_230px] grid-rows-[minmax(0,1fr)_auto] gap-2 overflow-hidden bg-[var(--background)] p-2">
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          {last?.image.url && (
            <div className="relative min-h-[150px] flex-[1.2] overflow-hidden border-pixel border-[var(--foreground-muted)]">
              <img
                src={last.image.url}
                alt={last.image.caption ?? ""}
                className="h-full w-full object-cover [image-rendering:pixelated]"
              />
              <span className="absolute left-2 top-2 bg-[var(--background)]/80 px-1.5 py-0.5 font-pixel text-[9px] uppercase tracking-widest text-[var(--foreground)]">
                {last.location}
                <span className="ml-2 text-[var(--primary)]">TURN {last.turn}</span>
              </span>
            </div>
          )}
          <Frame variant="default" fillContent className="min-h-[124px] flex-1">
            <div className="h-full overflow-y-auto overflow-x-hidden">
              <BeatReel
                beats={beats}
                focusedIndex={focusedIndex}
                streamingText={streamingText}
                choices={choices}
                reducedMotion={reducedMotion}
              />
            </div>
          </Frame>
        </div>

        <div className="col-span-2 row-start-2 min-w-0">
          {open ? (
            <div
              data-testid="decision-slot"
              className="flex items-center justify-center border-pixel border-[var(--primary)] bg-[var(--surface)] p-4 font-pixel text-[10px] uppercase tracking-widest text-[var(--primary)]"
            >
              {decisionHeading(open)}
            </div>
          ) : (
            <ParserInput
              actions={streamingText === undefined ? (last?.actions ?? []) : []}
              allowFreeText={last?.allowFreeText ?? true}
              disabled={streamingText !== undefined || focusedIndex !== undefined}
              onSubmit={(s) => console.log("[story] submit", s)}
            />
          )}
        </div>

        <aside className="col-start-2 row-start-1 flex min-h-0 min-w-0 flex-col gap-2">
          <PartyPanel party={last?.party ?? []} className="min-h-0 flex-[1.2]" />
          <WorldPanel
            clocks={last?.clocks ?? []}
            location={last?.location ?? null}
            time={last?.time}
            className="min-h-0 flex-1"
          />
        </aside>
      </div>
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Beat Reel",
  component: Harness,
  parameters: { layout: "centered", viewport: { defaultViewport: "retro4x3" } },
};
export default meta;
type Story = StoryObj<typeof Harness>;

export const StackedTurn: Story = {
  name: "Stacked turn (stakes → outcomes → decision → prose)",
  args: { beats: STACKED_TURN_BEATS, choices: STACKED_TURN_CHOICES },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Pushed · +1d6 · 2 stress")).toBeInTheDocument();
    await expect(canvas.queryByText(/VIEWING TURN/)).not.toBeInTheDocument();
  },
};

export const Streaming: Story = {
  name: "Streaming (prose arriving under the dice)",
  args: {
    beats: STREAMING_TURN_BEATS,
    choices: STACKED_TURN_CHOICES,
    streamingText: STREAMING_TEXT,
  },
};

export const AwaitingDecision: Story = {
  name: "Awaiting decision (panel docks in the action slot)",
  args: { beats: AWAITING_TURN_BEATS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("decision-slot")).toHaveTextContent("Push yourself?");
  },
};

export const FocusedOutcome: Story = {
  name: "Focused outcome (first outcome focused, others dim)",
  args: { beats: STACKED_TURN_BEATS, choices: STACKED_TURN_CHOICES, focusedIndex: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/VIEWING TURN/)).not.toBeInTheDocument();
  },
};

export const ReducedMotion: Story = {
  name: "Reduced motion (static cursor, no fades)",
  args: {
    beats: STREAMING_TURN_BEATS,
    choices: STACKED_TURN_CHOICES,
    streamingText: STREAMING_TEXT,
    reducedMotion: true,
  },
};

export const StackedTurnKingdomQuest: Story = {
  ...StackedTurn,
  name: "Stacked turn — Kingdom Quest",
  globals: { theme: "kingdom-quest" },
};

export const StackedTurnNeonTerminal: Story = {
  ...StackedTurn,
  name: "Stacked turn — Neon Terminal",
  globals: { theme: "neon-terminal" },
};
