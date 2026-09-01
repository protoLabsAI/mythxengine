/**
 * Shell comps for the February-vision restoration
 * (handoffs/036-feb-vision-restoration.md, WS-A).
 *
 * The play surface got three rebuilds; the shell around it got taken
 * apart and never put back. Today the click-path stacks three eras —
 * title screen (Feb) → `/play`, still a multiplayer lobby (Feb/Mar) →
 * `/solo/new` wizard (Mar) → `/frame` (Jun) — and the World Forge is
 * not in the menu at all.
 *
 * These comps are the proposed shape. Chrome comes from the real
 * `AppShell`, so what you see is what the routes would render.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { TitleScreen } from "./screens/TitleScreen";
import { ContinueScreen, type SaveSlot } from "./screens/ContinueScreen";

/** Runs shaped like real sessions — Port Miriam is the curated first-night pack. */
const SLOTS: SaveSlot[] = [
  {
    id: "s1",
    world: "Port Miriam",
    character: "Marlowe Kane",
    archetype: "Disgraced Detective",
    turn: 24,
    location: "Precinct 3 — Holding",
    gameTime: "Day 3, 14:32",
    lastPlayed: "2h ago",
    hp: 4,
    maxHp: 7,
    stress: 5,
    maxStress: 9,
    clocks: 2,
  },
  {
    id: "s2",
    world: "Yellow Hollow",
    character: "Sera Voss",
    archetype: "Hedge Surgeon",
    turn: 7,
    location: "The Rusty Tap",
    gameTime: "Day 1, 21:10",
    lastPlayed: "yesterday",
    hp: 9,
    maxHp: 9,
    stress: 1,
    maxStress: 9,
    clocks: 0,
  },
  {
    id: "s3",
    world: "Threshold Deep",
    character: "Oren Bex",
    archetype: "Ledgerman",
    turn: 61,
    location: "The Sink, Level 4",
    gameTime: "Day 12, 03:04",
    lastPlayed: "6 days ago",
    hp: 2,
    maxHp: 8,
    stress: 8,
    maxStress: 9,
    clocks: 3,
  },
];

/** The desktop window is 1024×768 with a 960×720 floor (tauri.conf.json). */
function Window({
  children,
  width = 1024,
  height = 768,
}: {
  children: React.ReactNode;
  width?: number;
  height?: number;
}) {
  return (
    <div style={{ width, height }} className="border border-[var(--foreground-muted)]/30">
      {children}
    </div>
  );
}

const meta: Meta = {
  title: "5 Shell/Game Shell (WS-A)",
  parameters: { layout: "centered" },
};
export default meta;

// ------------------------------------------------------------ title screen

export const Title: StoryObj = {
  name: "Title — Forge restored to the menu",
  render: () => (
    <Window>
      <TitleScreen
        lastRun={{ world: "Port Miriam", character: "Marlowe Kane", turn: 24 }}
        onSelect={(id) => console.log("[story] menu select", id)}
      />
    </Window>
  ),
  parameters: {
    docs: {
      description: {
        story:
          "`CONTINUE / NEW GAME / FORGE / RULEBOOK / SETTINGS`. FORGE merges today's " +
          "`/worlds` and `/generate` — both currently behind `flags.dev`, with `/generate` " +
          "absent from the menu entirely — into one first-class destination.",
      },
    },
  },
};

export const TitleFirstLaunch: StoryObj = {
  name: "Title — first launch (no save)",
  render: () => (
    <Window>
      <TitleScreen lastRun={null} onSelect={(id) => console.log("[story] menu select", id)} />
    </Window>
  ),
  parameters: {
    docs: {
      description: {
        story:
          "CONTINUE is disabled rather than hidden, so the menu keeps its shape between " +
          "visits and the empty slot reads as 'no runs yet' instead of a missing option. " +
          "This is also the screen a first-run flow (WS-D) would land behind.",
      },
    },
  },
};

// --------------------------------------------------------- continue screen

export const Continue: StoryObj = {
  name: "Continue — what /play becomes",
  render: () => (
    <Window>
      <ContinueScreen
        slots={SLOTS}
        onResume={(id) => console.log("[story] resume", id)}
        onNewGame={() => console.log("[story] new game")}
      />
    </Window>
  ),
  parameters: {
    docs: {
      description: {
        story:
          "Runs as save slots. Everything on a slot already exists on the persisted session — " +
          "party snapshots, gameTime, currentLocationId, the frame turn counter — so this is a " +
          "projection, not new bookkeeping. Replaces the Quick Join / JOIN GAME / " +
          "`/multiplayer/new` lobby that `/play` still renders for a deferred feature.",
      },
    },
  },
};

export const ContinueEmpty: StoryObj = {
  name: "Continue — empty",
  render: () => (
    <Window>
      <ContinueScreen slots={[]} onNewGame={() => console.log("[story] new game")} />
    </Window>
  ),
};

export const ContinueDegraded: StoryObj = {
  name: "Continue — 800×600",
  render: () => (
    <Window width={800} height={600}>
      <ContinueScreen slots={SLOTS} />
    </Window>
  ),
};
