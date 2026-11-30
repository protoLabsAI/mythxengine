/**
 * SceneHud (#1291 M1.1) — the minimal HUD on the scene image, rendering the
 * app component the PlayScreenChat comp proved. Takes over the clock set-piece
 * coverage WorldPanelReveal had, compacted into the clocks plate:
 *
 *   - Reveal: a clock in `revealedClockIds` slides into the plate, shows its
 *     name, then its doom line, fills one segment at a time inside a
 *     `--warning` border, and settles.
 *   - Tick: a clock that ticked this beat pulses while its new segment fills.
 *   - No clocks: nothing running, so no clocks plate.
 *   - Five members: the strip draws four (the PC first) and "+1".
 *   - Solo: one character's plate sizes to the member, not the band width.
 *
 * Every story ships in kingdom-quest and deadband-grim. With reduced motion
 * the set pieces render their end state at once.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, waitFor, within } from "storybook/test";
import type { GameFrame } from "@mythxengine/types";
import { SceneHud } from "../../apps/web/src/components/frame/SceneHud";
import { revealDuration, tickDuration } from "../../apps/web/src/components/frame/WorldPanel";
import {
  EXPLORATION_FRAME,
  PLAY_CHAT_FIVE_PARTY,
  PLAY_CHAT_FRAME,
  PLAY_CHAT_FRAME_NO_CLOCKS,
} from "./fixtures";

/** The scene band at the 960×720 floor: full width, 40% of the height. */
const BAND_WIDTH = 944;
const BAND_HEIGHT = 288;

const [RITUAL, OIL] = EXPLORATION_FRAME.clocks;

/** Cult Ritual (3/6, with a doom line) revealed this turn, Lantern Oil already showing. */
const REVEAL_FRAME: GameFrame = {
  ...PLAY_CHAT_FRAME,
  clocks: [OIL, RITUAL],
  revealedClockIds: [RITUAL.id],
};

/** Lantern Oil ticked this beat. */
const TICK_FRAME: GameFrame = { ...PLAY_CHAT_FRAME, clocks: [OIL, RITUAL] };

function Harness({
  frame,
  tickedClockIds,
  live = true,
}: {
  frame: GameFrame;
  tickedClockIds?: string[];
  live?: boolean;
}) {
  const [run, setRun] = React.useState(0);
  return (
    <div className="flex flex-col items-start gap-3">
      <div
        data-band="scene"
        style={{ width: BAND_WIDTH, height: BAND_HEIGHT }}
        className="relative overflow-hidden border-pixel border-[var(--primary)]"
      >
        {frame.image.url ? (
          <img
            src={frame.image.url}
            alt={frame.image.caption ?? ""}
            className="absolute inset-0 h-full w-full object-cover object-center [image-rendering:pixelated]"
          />
        ) : null}
        <SceneHud
          key={run}
          location={frame.location}
          time={frame.time}
          clocks={frame.clocks}
          party={frame.party}
          revealedClockIds={frame.revealedClockIds}
          tickedClockIds={tickedClockIds}
          animateReveal={live}
        />
      </div>
      {live ? (
        <button
          type="button"
          onClick={() => setRun((n) => n + 1)}
          className="border-pixel border-[var(--foreground-secondary)] px-2 py-1 font-pixel text-[length:var(--typo-label)] text-[var(--foreground-primary)]"
        >
          Replay
        </button>
      ) : null}
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Scene HUD",
  component: Harness,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "The minimal HUD on the scene image (#1291): a location + time plate, a running-clocks " +
          "plate (only while a clock runs) and a slim party strip. A clock revealed this turn plays " +
          "its set piece inside the plate; a ticked clock pulses as its segment fills. No labels, " +
          "eyebrows or counters on the art.",
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof Harness>;

// ------------------------------------------------------------ assertions

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Labels, counters and chrome the HUD must never draw. */
const FORBIDDEN_HUD_TEXT = /\b(PARTY|WORLD|WHERE|TURN|BEAT|WRITING|VIEWING)\b/i;

async function expectMinimalHud(canvasElement: HTMLElement, kinds: string[]) {
  const hud = within(canvasElement).getByTestId("scene-hud");
  const plates = Array.from(hud.querySelectorAll<HTMLElement>("[data-hud]"));
  await expect(plates.map((p) => p.dataset.hud)).toEqual(kinds);
  await expect(hud.textContent ?? "").not.toMatch(FORBIDDEN_HUD_TEXT);
  // Every HP bar is actually drawn (a collapsed wrapper renders it 0px wide).
  for (const bar of Array.from(hud.querySelectorAll<HTMLElement>("[data-hp]"))) {
    await expect(bar.getBoundingClientRect().width).toBeGreaterThan(20);
  }
}

/** No readable text in the HUD below the 11px floor; aria-hidden glyphs are exempt. */
async function expectTypeFloor(canvasElement: HTMLElement) {
  const hud = within(canvasElement).getByTestId("scene-hud");
  const tooSmall: string[] = [];
  const walker = document.createTreeWalker(hud, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest('[aria-hidden="true"], .sr-only')) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 11) tooSmall.push(n.textContent.trim());
  }
  await expect(tooSmall).toEqual([]);
}

// ---------------------------------------------------------------- stories

type Theme = "kingdom-quest" | "deadband-grim";

function story(
  name: string,
  theme: Theme,
  args: React.ComponentProps<typeof Harness>,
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

// Reveal — the compacted set piece, then a settled clock.
const REVEAL_DOC =
  "A clock revealed this turn slides into the clocks plate, shows its name, then its doom " +
  "line, fills its segments one at a time inside a --warning border, and settles. Under " +
  "reduced motion it renders filled at once.";
const revealPlay: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const clock = await canvas.findByTestId(`hud-clock-${RITUAL.id}`);
  if (reducedMotion()) {
    await expect(clock.dataset.phase).toBe("settled");
    await expect(clock.dataset.filled).toBe(String(RITUAL.filled));
  } else {
    await expect(clock.className).toContain("border-[var(--warning)]");
    await waitFor(() => expect(canvas.getByTestId("hud-clock-doom")).toBeInTheDocument(), {
      timeout: 3000,
    });
    await expect(canvas.getByTestId("hud-clock-doom")).toHaveTextContent(RITUAL.doom ?? "");
    await waitFor(() => expect(clock.dataset.phase).toBe("settled"), {
      timeout: revealDuration(RITUAL.filled) + 2000,
    });
  }
  await expect(clock.dataset.filled).toBe(String(RITUAL.filled));
  await expect(canvas.queryByTestId("hud-clock-doom")).not.toBeInTheDocument();
  await expectMinimalHud(canvasElement, ["location", "clocks", "party"]);
  await expectTypeFloor(canvasElement);
};
const revealArgs = { frame: REVEAL_FRAME };
export const RevealKingdomQuest = story(
  "Reveal",
  "kingdom-quest",
  revealArgs,
  REVEAL_DOC,
  revealPlay
);
export const RevealDeadbandGrim = story(
  "Reveal",
  "deadband-grim",
  revealArgs,
  REVEAL_DOC,
  revealPlay
);

// Tick — a pulse while the new segment fills.
const TICK_DOC =
  "A visible clock that ticked this beat pulses inside a --warning border while its new " +
  "segment fills, then settles. Reduced motion shows the new count at once.";
const tickPlay: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const clock = await canvas.findByTestId(`hud-clock-${OIL.id}`);
  if (!reducedMotion()) {
    await waitFor(() => expect(clock.dataset.phase).toBe("settled"), {
      timeout: tickDuration() + 2000,
    });
  }
  await expect(clock.dataset.phase).toBe("settled");
  await expect(clock.dataset.filled).toBe(String(OIL.filled));
  await expect(clock.className).not.toContain("animate-pulse");
  await expectMinimalHud(canvasElement, ["location", "clocks", "party"]);
  await expectTypeFloor(canvasElement);
};
const tickArgs = { frame: TICK_FRAME, tickedClockIds: [OIL.id] };
export const TickKingdomQuest = story("Tick", "kingdom-quest", tickArgs, TICK_DOC, tickPlay);
export const TickDeadbandGrim = story("Tick", "deadband-grim", tickArgs, TICK_DOC, tickPlay);

// NoClocks — the clocks plate is gone.
const NO_CLOCKS_DOC = "No clock running: the HUD is the location plate and the party strip.";
const noClocksPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, ["location", "party"]);
  await expectTypeFloor(canvasElement);
};
const noClocksArgs = { frame: PLAY_CHAT_FRAME_NO_CLOCKS, live: false };
export const NoClocksKingdomQuest = story(
  "NoClocks",
  "kingdom-quest",
  noClocksArgs,
  NO_CLOCKS_DOC,
  noClocksPlay
);
export const NoClocksDeadbandGrim = story(
  "NoClocks",
  "deadband-grim",
  noClocksArgs,
  NO_CLOCKS_DOC,
  noClocksPlay
);

// FivePartyMembers — four drawn, PC first, "+1".
const FIVE_PARTY_DOC =
  "Five in the party: the strip holds four — the player character first — and folds the " +
  "rest into “+1”.";
const fivePartyPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, ["location", "party"]);
  await expectTypeFloor(canvasElement);
  const strip = canvasElement.querySelector<HTMLElement>('[data-hud="party"]');
  const members = Array.from(strip?.querySelectorAll<HTMLElement>("[data-member]") ?? []);
  await expect(members).toHaveLength(4);
  await expect(members[0]?.dataset.member).toBe("pc-1");
  await expect(strip?.textContent ?? "").toContain("+1");
  const canvas = within(canvasElement);
  await expect(canvas.getAllByRole("meter", { name: /health$/ })).toHaveLength(4);
};
const fivePartyArgs = {
  frame: { ...PLAY_CHAT_FRAME_NO_CLOCKS, party: PLAY_CHAT_FIVE_PARTY },
  live: false,
};
export const FivePartyMembersKingdomQuest = story(
  "FivePartyMembers",
  "kingdom-quest",
  fivePartyArgs,
  FIVE_PARTY_DOC,
  fivePartyPlay
);
export const FivePartyMembersDeadbandGrim = story(
  "FivePartyMembers",
  "deadband-grim",
  fivePartyArgs,
  FIVE_PARTY_DOC,
  fivePartyPlay
);

// SoloParty — one character: the strip sizes to its member, the art stays clear.
const SOLO_PARTY_DOC =
  "A party of one: the member keeps its bounded width and the strip shrinks to fit, so the " +
  "health bar does not span the scene art.";
const soloPartyPlay: Story["play"] = async ({ canvasElement }) => {
  await expectMinimalHud(canvasElement, ["location", "party"]);
  await expectTypeFloor(canvasElement);
  const strip = canvasElement.querySelector<HTMLElement>('[data-hud="party"]');
  const members = Array.from(strip?.querySelectorAll<HTMLElement>("[data-member]") ?? []);
  await expect(members).toHaveLength(1);
  // Well under half the band: the plate is the only thing over the art.
  await expect(strip?.getBoundingClientRect().width ?? BAND_WIDTH).toBeLessThan(BAND_WIDTH / 2);
};
const soloPartyArgs = {
  frame: { ...PLAY_CHAT_FRAME_NO_CLOCKS, party: PLAY_CHAT_FRAME_NO_CLOCKS.party.slice(0, 1) },
  live: false,
};
export const SoloPartyKingdomQuest = story(
  "SoloParty",
  "kingdom-quest",
  soloPartyArgs,
  SOLO_PARTY_DOC,
  soloPartyPlay
);
export const SoloPartyDeadbandGrim = story(
  "SoloParty",
  "deadband-grim",
  soloPartyArgs,
  SOLO_PARTY_DOC,
  soloPartyPlay
);
