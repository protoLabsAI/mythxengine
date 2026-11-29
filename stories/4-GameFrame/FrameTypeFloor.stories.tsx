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
 *
 * The surface is the #1291 layout: the scene band with its HUD over the turn
 * log, the action bar at the bottom. The HUD plates and the log rows are
 * already at the floor; what can still be under it lives in the docked bands
 * (combat targets, dialogue, shop, rest) and the hints list.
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
// The findings this comp first recorded (#998) were measured on layout A —
// the Party/World column, the scene-art caption and the turn nav — and are
// retired with it (#1291 M1.3; git history has them). On this layout the
// HUD plates and log rows are drawn at --typo-label already; the docked bands
// are what each floor story checks, and new findings are recorded here only
// once measured from the rendered stories.

const FLOOR_NOTE =
  "Every `text-[8px]` / `text-[9px]` / `text-[10px]` inside the surface raised to " +
  "`--typo-label`. The scene band, its HUD and the turn log hold their layout; compare the " +
  "docked band and the action bar with the current twin.";

// ------------------------------------------------------------- combat

export const CombatCurrent: Story = {
  name: "Combat — current",
  args: { frame: COMBAT_FRAME },
  parameters: describe("Combat at 960×720 as it ships today, for comparison with the floor."),
};

export const CombatFloor: Story = {
  name: "Combat — 11px floor",
  args: { frame: COMBAT_FRAME, floor: true },
  parameters: describe(FLOOR_NOTE),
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
  parameters: describe(FLOOR_NOTE),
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
  parameters: describe(FLOOR_NOTE),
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
  parameters: describe(FLOOR_NOTE),
};
