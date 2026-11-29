/**
 * Reel-line comp for the outcome beat's consequences (#1259, step 1 of the
 * design plan in issue comment 7249334178). Step 2 moved the lines into
 * BeatReel.tsx; this story renders those real components.
 *
 * When #1252 docked the roll in RollStrip (one `h-8` line above the action
 * bar; now OutcomeCard), clock ticks, DOOM and TRAUMA dropped off the visible play surface.
 * The plan brings them back as one-line entries in the beat reel, stacked
 * under the outcome beat they came from (beats stack — KJ, #863), in the
 * same `font-pixel` / `--typo-label` voice as BeatReel's collapsed decision
 * line:
 *
 * - **Visible clock tick** — `⏵ THE LEAK SPREADS 2/6` in `--warning-text`, then
 *   the clock's stage narrative as one line of body prose.
 * - **DOOM** — the same line in `--error-text` when the tick fills the clock.
 * - **Hidden clock tick** — `⏵ ▓▓▓▓▓ ADVANCES…` in `--foreground-muted-text`: no
 *   name, no stages, no narrative.
 * - **Push with TRAUMA** — the push line with the trauma appended,
 *   `Pushed · +1d6 · 2 stress · Trauma — Pushed Too Far`, in `--error-text`.
 *   Text-grade tokens (#1274): the bare `--warning` / `--error` /
 *   `--foreground-muted` fail AA on `--surface`.
 *
 * Out of scope here: GM-move chips (pending KJ), the WorldPanel pulse.
 *
 * `AllPresets` draws the four lines on `--surface` under each of the
 * GlyphKit presets at once. Each panel scopes its preset's real CSS
 * variables (`generateCSSVariables` over `themeRegistry`, the same source the
 * ThemeProvider writes to `:root`) onto its own element, and prints the WCAG
 * contrast of each line's colour against that preset's `--surface`.
 */

import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import {
  Frame,
  generateCSSVariables,
  getThemeDisplayInfo,
  themeRegistry,
  type ThemePresetId,
} from "@mythxengine/glyphkit";
import type { FrameResolution } from "@mythxengine/types";
import { OutcomeCard } from "../../apps/web/src/components/frame";
import {
  CONSEQUENCE_TONE_VAR,
  ClockTickLine,
  ConsequenceLines,
  PushTraumaLine,
  type ConsequenceTone,
} from "../../apps/web/src/components/frame/BeatReel";
import {
  RESOLUTION_HIDDEN_TICK,
  RESOLUTION_LEAK_DOOM,
  RESOLUTION_LEAK_TICK,
  RESOLUTION_PUSHED_TRAUMA,
} from "./fixtures";

// ------------------------------------------------------------ the lines
// The real reel lines, from BeatReel (#1259 step 2).

type LineTone = ConsequenceTone;
const TONE_VAR = CONSEQUENCE_TONE_VAR;

/** The push bonus in these fixtures: the world default expression, +1d6. */
const PUSH_DICE = "1d6";

// ------------------------------------------------------------- harness

/**
 * The narration frame holding the outcome beat's reel entry, closed by the
 * inline OutcomeCard — the two places the outcome beat shows.
 */
function Harness({ resolution }: { resolution: FrameResolution }) {
  return (
    <div style={{ width: 640 }} className="flex flex-col gap-2 bg-[var(--background)] p-2">
      <Frame variant="default" fillContent className="min-h-[160px]">
        <div className="flex flex-col gap-3 font-mono">
          <ol className="flex flex-col gap-3">
            <li data-beat-kind="outcome" className="flex flex-col gap-2">
              <ConsequenceLines resolution={resolution} pushBonusDice={PUSH_DICE} />
            </li>
          </ol>
          <OutcomeCard resolution={resolution} />
        </div>
      </Frame>
    </div>
  );
}

const meta: Meta<typeof Harness> = {
  title: "4 Game Frame/Beat Reel Consequences",
  component: Harness,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Where clock ticks, DOOM and TRAUMA come back after #1252 docked the roll in " +
          "OutcomeCard: one reel line each, under the outcome beat, in the decision line's " +
          "`font-pixel` / `--typo-label` voice. Renders BeatReel's own consequence lines (#1259).",
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof Harness>;

export const ClockTick: Story = {
  name: "Clock tick (visible, --warning-text, stage narrative)",
  args: { resolution: RESOLUTION_LEAK_TICK },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = canvasElement.querySelector('[data-reel-line="clock-tick"]');
    await expect(line).toHaveTextContent("⏵ The Leak Spreads 2/6");
    await expect(line).toHaveClass("text-[var(--warning-text)]");
    await expect(canvas.getByText(/Black water finds the second step/)).toBeInTheDocument();
  },
};

export const Doom: Story = {
  name: "DOOM (clock fills, --error-text)",
  args: { resolution: RESOLUTION_LEAK_DOOM },
  play: async ({ canvasElement }) => {
    const line = canvasElement.querySelector('[data-reel-line="clock-doom"]');
    await expect(line).toHaveTextContent("⏵ The Leak Spreads 6/6");
    await expect(line).toHaveClass("text-[var(--error-text)]");
  },
};

export const HiddenTick: Story = {
  name: "Hidden clock tick (--foreground-muted-text, no stages, no narrative)",
  args: { resolution: RESOLUTION_HIDDEN_TICK },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = canvasElement.querySelector('[data-reel-line="clock-hidden"]');
    await expect(line).toHaveTextContent("⏵ ▓▓▓▓▓ ADVANCES…");
    await expect(line).toHaveClass("text-[var(--foreground-muted-text)]");
    await expect(line).not.toHaveTextContent(/\d/);
    await expect(canvas.queryByText(/Drowned Choir/)).not.toBeInTheDocument();
    await expect(canvas.queryByText(/A third voice/)).not.toBeInTheDocument();
  },
};

export const PushTrauma: Story = {
  name: "Push with TRAUMA (--error-text)",
  args: { resolution: RESOLUTION_PUSHED_TRAUMA },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = canvas.getByText("Pushed · +1d6 · 2 stress · Trauma — Pushed Too Far");
    await expect(line).toHaveClass("text-[var(--error-text)]");
  },
};

// ---------------------------------------------------------- all presets

/** WCAG relative luminance of a `#rgb` / `#rrggbb` token value; null for anything else. */
function luminance(value: string): number | null {
  const hex = value.trim().replace(/^#/, "");
  if (hex === value.trim() || !/^[0-9a-f]+$/i.test(hex)) return null;
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex.length === 6 || hex.length === 8
        ? hex.slice(0, 6)
        : null;
  if (!full) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two token values, or null when either isn't a hex colour. */
function contrastRatio(a: string | undefined, b: string | undefined): number | null {
  if (!a || !b) return null;
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG AA for normal-size text; an 11px pixel face is never "large". */
const AA_TEXT = 4.5;

function Ratio({ vars, tone }: { vars: Record<string, string>; tone: LineTone }) {
  const ratio = contrastRatio(vars[TONE_VAR[tone]], vars["--surface"]);
  if (ratio === null) {
    return <span className="text-[var(--foreground-muted)]">n/a</span>;
  }
  const low = ratio < AA_TEXT;
  return (
    <span
      data-contrast={low ? "low" : "ok"}
      className={low ? "text-[var(--foreground)] underline" : "text-[var(--foreground-muted)]"}
    >
      {ratio.toFixed(2)}:1{low ? " LOW" : ""}
    </span>
  );
}

function PresetPanel({ id, displayName }: { id: ThemePresetId; displayName: string }) {
  const vars = generateCSSVariables(themeRegistry[id], "dark");
  const rows: { tone: LineTone; line: React.ReactNode }[] = [
    {
      tone: "warning",
      line: <ClockTickLine tick={RESOLUTION_LEAK_TICK.clocksTicked[0]} showNarrative={false} />,
    },
    {
      tone: "error",
      line: <ClockTickLine tick={RESOLUTION_LEAK_DOOM.clocksTicked[0]} showNarrative={false} />,
    },
    { tone: "muted", line: <ClockTickLine tick={RESOLUTION_HIDDEN_TICK.clocksTicked[0]} /> },
    {
      tone: "error",
      line: RESOLUTION_PUSHED_TRAUMA.pushed ? (
        <PushTraumaLine pushed={RESOLUTION_PUSHED_TRAUMA.pushed} bonusLabel={PUSH_DICE} />
      ) : null,
    },
  ];
  return (
    <section
      data-preset={id}
      style={vars as React.CSSProperties}
      className="flex flex-col gap-2 border-pixel border-[var(--foreground-muted)] bg-[var(--surface)] p-3 text-[var(--foreground)]"
    >
      <h3 className="font-pixel text-[length:var(--typo-label)] uppercase tracking-widest text-[var(--foreground)]">
        {displayName} <span className="text-[var(--foreground-muted)]">({id})</span>
      </h3>
      {rows.map(({ tone, line }, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
          <div className="min-w-0">{line}</div>
          <span className="font-pixel text-[length:var(--typo-label)]">
            <Ratio vars={vars} tone={tone} />
          </span>
        </div>
      ))}
    </section>
  );
}

function AllPresetsGrid() {
  const presets = getThemeDisplayInfo();
  return (
    <div style={{ width: 1100 }} className="grid grid-cols-2 gap-3">
      {presets.map(({ id, displayName }) => (
        <PresetPanel key={id} id={id} displayName={displayName} />
      ))}
    </div>
  );
}

export const AllPresets: StoryObj<typeof AllPresetsGrid> = {
  name: "All presets (contrast on --surface)",
  render: () => <AllPresetsGrid />,
  parameters: {
    docs: {
      description: {
        story:
          "The four lines on `--surface` under every registered GlyphKit preset (dark " +
          "scheme), each panel scoped to that preset's own CSS variables. The figure beside " +
          "each line is its WCAG contrast against the panel's `--surface`; `LOW` marks a " +
          "ratio under 4.5:1 (AA for normal-size text — 11px pixel type is never large text). " +
          "The page font and toolbar theme don't change the panels; switch the toolbar theme " +
          "only to restyle the page around them.",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const panels = canvasElement.querySelectorAll("[data-preset]");
    await expect(panels.length).toBe(getThemeDisplayInfo().length);
    for (const panel of Array.from(panels)) {
      await expect(panel.querySelectorAll("[data-reel-line]").length).toBe(4);
    }
  },
};
