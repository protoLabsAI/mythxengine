/**
 * Type-floor comp for the frame loop's play surface (#998).
 *
 * KJ's call (2026-11-27): `--typo-label` (11px, apps/web/src/app/globals.css)
 * is the minimum size for any text the player reads or acts on. 8px survives
 * only on `aria-hidden` glyphs (pips, arrows); there is no `--typo-micro`
 * token. Before any frame component moves its `text-[8px]` / `text-[9px]` /
 * `text-[10px]` uses, this comp shows what the frame looks like at the
 * smallest real window (960×720) once every one of them is raised to the
 * floor — so the migration cards know which components need a layout change
 * and not just a class swap.
 *
 * Nothing here touches app code. The floor is a story-scoped stylesheet: it
 * matches the sub-floor utility classes by attribute (`[class~="text-[8px]"]`),
 * only inside `.frame-type-floor`, and skips anything that is, or sits inside,
 * `aria-hidden="true"`.
 *
 * Each scene ships twice — "current" and "11px floor" — in cassette-retro (the
 * default preset), and Combat, the densest scene, ships twice more in
 * kingdom-quest (registered in getThemeDisplayInfo()) so the floor is checked
 * against a second preset's palette and type.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { GameFrame } from "@mythxengine/types";
import { FrameSurface } from "../../apps/web/src/components/frame";
import { COMBAT_FRAME, DIALOGUE_FRAME, EXPLORATION_FRAME } from "./fixtures";

/** The smallest window the shipped app can hand the surface (tauri.conf.json min size). */
const FLOOR_WIDTH = 960;
const FLOOR_HEIGHT = 720;

/** The utility classes below the floor that the comp raises. */
const SUB_FLOOR_CLASSES = ["text-[8px]", "text-[9px]", "text-[10px]"] as const;

const FLOOR_SCOPE = "frame-type-floor";

/** `.frame-type-floor [class~="<cls>"]`, minus decorative glyphs (`aria-hidden`, or inside one). */
function floorSelectors(classes: readonly string[]): string {
  return classes
    .map(
      (cls) =>
        `.${FLOOR_SCOPE} [class~="${cls}"]:not([aria-hidden="true"]):not([aria-hidden="true"] *)`
    )
    .join(",\n");
}

/**
 * Raise every sub-floor size class inside the scope to `--typo-label`.
 *
 * The plain classes are Tailwind utilities in `@layer utilities`, so an
 * unlayered rule outranks them. The frame also overrides GlyphKit Badge's own
 * `--typo-label` size with `!text-[8px]` (enemy tier, condition and dialogue
 * tone chips); an `!important` utility can only be beaten by an `!important`
 * declaration in an *earlier* cascade layer, hence `@layer base`.
 */
const FLOOR_STYLESHEET =
  `${floorSelectors(SUB_FLOOR_CLASSES)} {\n  font-size: var(--typo-label);\n}\n` +
  `@layer base {\n${floorSelectors(SUB_FLOOR_CLASSES.map((cls) => `!${cls}`))} {\n` +
  `  font-size: var(--typo-label) !important;\n}\n}\n`;

/** Turn nav is page-owned state; mirrors FrameSurface.stories so the overlay is drawn. */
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
  floor = false,
  width = FLOOR_WIDTH,
  height = FLOOR_HEIGHT,
}: {
  frame: GameFrame;
  /** Apply the 11px floor to every sub-floor size class inside the frame. */
  floor?: boolean;
  width?: number;
  height?: number;
}) {
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [selectedChoiceId, setSelectedChoiceId] = React.useState<string | null>(null);
  const turnNav = useTurnNav(frame.turn, frame.turn + 3);

  return (
    <div className={floor ? FLOOR_SCOPE : undefined} data-type-floor={floor ? "11px" : "current"}>
      {floor ? <style>{FLOOR_STYLESHEET}</style> : null}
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
          turnNav={turnNav}
          instantNarration
        />
      </div>
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Frame Type Floor",
  component: Harness,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "The frame at the 960×720 floor window, as it ships and with every " +
          "`text-[8px]` / `text-[9px]` / `text-[10px]` raised to `--typo-label` (11px). " +
          '`aria-hidden="true"` glyphs keep their size. Compare each pair to see what the ' +
          "#998 migration has to re-lay-out rather than just re-class.",
      },
    },
  },
  args: { width: FLOOR_WIDTH, height: FLOOR_HEIGHT },
};
export default meta;
type Story = StoryObj<typeof Harness>;

function describe(story: string): Story["parameters"] {
  return { docs: { description: { story } } };
}

// ------------------------------------------------------------ findings
// Measured from the rendered stories (Storybook build, 960×720, headless
// Chromium; each floor story's layout diffed against its "current" twin),
// not guessed. Owners are the files under apps/web/src/components/frame.

/** Shared by every scene: the party column holds three cards in a fixed-height scroll. */
/** Combat and exploration give the art viewport more height, so the party column is shorter. */
const KEZ_LOST_TALL_VIEWPORT =
  "everything below Kez's HP line — the `ST` label, stress pips and `HIDDEN` chip " +
  "(about 45px more than today, where only the card's bottom border is hidden) —";

function partyPanelFinding(lost: string): string {
  return (
    "**PartyPanel** — the third party card (Kez) is cut off by the panel's fixed-height " +
    `scroll: at the floor ${lost} falls below the fold. Every card grows taller because the ` +
    "HP/ST labels and the `BLEEDING`/`HIDDEN` condition chips (forced to 8px with " +
    "`!text-[8px]`) all reach 11px; the column needs a tighter card or a shorter World panel."
  );
}

const IMAGE_CAPTION_FINDING =
  "**FrameSurface** (scene-art overlay) — the location caption (`max-w-[60%] truncate`) " +
  "now ellipsizes long names: `THE SUNKEN STAIR — FLOODED LAN…`. The time chip and the " +
  "`TURN n` / nav labels fit.";

const WORLD_PANEL_FINDING =
  "**WorldPanel** — the `WHERE` value (`text-[10px]`) wraps from two lines to three, " +
  "breaking mid-name (`… —` / `Nave`) under the label. It fits inside the panel; it reads badly.";

const COMBAT_FLOOR_FINDINGS = [
  "Measured at the floor; three components break.",
  "",
  "- **CombatBand** — the enemy row overflows horizontally. Three enemy cards are already " +
    "10px too wide for the column today; at the floor the third card (Bell-Keeper) runs " +
    "about 133px past the band, across the column gap and over the World panel's header, " +
    "and its `ELITE` tier chip is pushed out of sight. The initiative strip " +
    "(`KEZ BRAM HUSKS WREN BELL-KEEPER`) still fits on one line. The row needs to wrap or " +
    "the cards need to shrink.",
  `- ${IMAGE_CAPTION_FINDING}`,
  `- ${partyPanelFinding(KEZ_LOST_TALL_VIEWPORT)}`,
  "",
  "Fine at the floor: the narration panel, the action bar and parser input (already ≥ 11px), " +
    "and the World panel (the combat fixture's `WHERE` wrap is unchanged at two lines).",
].join("\n");

const EXPLORATION_FLOOR_FINDINGS = [
  "Measured at the floor; two components break.",
  "",
  `- ${partyPanelFinding(KEZ_LOST_TALL_VIEWPORT)}`,
  `- ${WORLD_PANEL_FINDING}`,
  "",
  "Fine at the floor: the scene-art caption (`THE SUNKEN STAIR — UNDERCROFT` fits without " +
    "truncating), the narration and its bullet list, and the suggested-action chips.",
].join("\n");

const DIALOGUE_FLOOR_FINDINGS = [
  "Measured at the floor; three components are affected.",
  "",
  "- **DialogueBand** — no clipping by width, but the band sits inside the narration scroll " +
    "and its response list was already mostly below the fold at 960×720 (one and a half of " +
    "four responses visible). The floor pushes it another ~12px down; the tone chips " +
    "(`DEFIANT`, `PROBE`, `PRESS`, `HOLD`, forced to 8px with `!text-[8px]`) grow to 11px and " +
    "still fit beside each line. The `▸` bullet before each response is a decorative glyph " +
    "with no `aria-hidden`, so the floor enlarges it too — mark it `aria-hidden` in the migration.",
  `- ${partyPanelFinding("the `HIDDEN` chip (about 23px of the card; nothing is hidden today)")}`,
  `- ${WORLD_PANEL_FINDING}`,
  "",
  "Fine at the floor: the scene-art caption (`WARDGATE CHAPEL — NAVE`), the NPC name and line, " +
    "and the parser input.",
].join("\n");

const COMBAT_FLOOR_KQ_FINDINGS = [
  "The same three breaks as **Combat — 11px floor**, at the same pixel offsets: kingdom-quest " +
    "changes the palette, but `font-pixel` renders in the same face as cassette-retro, so the " +
    "geometry is identical.",
  "",
  "- **CombatBand** — the Bell-Keeper enemy card overflows ~133px into the World panel and " +
    "loses its `ELITE` chip.",
  `- ${IMAGE_CAPTION_FINDING}`,
  `- ${partyPanelFinding(KEZ_LOST_TALL_VIEWPORT)}`,
].join("\n");

// ------------------------------------------------------------- combat

export const CombatCurrent: Story = {
  name: "Combat — current",
  args: { frame: COMBAT_FRAME },
  parameters: describe("Combat at 960×720 as it ships today, for comparison with the floor."),
};

export const CombatFloor: Story = {
  name: "Combat — 11px floor",
  args: { frame: COMBAT_FRAME, floor: true },
  parameters: describe(COMBAT_FLOOR_FINDINGS),
};

// -------------------------------------------------------- exploration

export const ExplorationCurrent: Story = {
  name: "Exploration — current",
  args: { frame: EXPLORATION_FRAME },
  parameters: describe("Exploration at 960×720 as it ships today, for comparison with the floor."),
};

export const ExplorationFloor: Story = {
  name: "Exploration — 11px floor",
  args: { frame: EXPLORATION_FRAME, floor: true },
  parameters: describe(EXPLORATION_FLOOR_FINDINGS),
};

// ----------------------------------------------------------- dialogue

export const DialogueCurrent: Story = {
  name: "Dialogue — current",
  args: { frame: DIALOGUE_FRAME },
  parameters: describe("Dialogue at 960×720 as it ships today, for comparison with the floor."),
};

export const DialogueFloor: Story = {
  name: "Dialogue — 11px floor",
  args: { frame: DIALOGUE_FRAME, floor: true },
  parameters: describe(DIALOGUE_FLOOR_FINDINGS),
};

// --------------------------------------------------- second preset

export const CombatCurrentKingdomQuest: Story = {
  name: "Combat — current (kingdom-quest)",
  args: { frame: COMBAT_FRAME },
  globals: { theme: "kingdom-quest" },
  parameters: describe("Combat at 960×720 in kingdom-quest, as it ships today, for comparison."),
};

export const CombatFloorKingdomQuest: Story = {
  name: "Combat — 11px floor (kingdom-quest)",
  args: { frame: COMBAT_FRAME, floor: true },
  globals: { theme: "kingdom-quest" },
  parameters: describe(COMBAT_FLOOR_KQ_FINDINGS),
};
