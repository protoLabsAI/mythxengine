import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  OUTCOME_CSS_VARS,
  OUTCOME_FOREGROUND_CSS_VARS,
  OUTCOME_TIERS,
  type OutcomeColors,
  type OutcomeTier,
} from "@mythxengine/glyphkit";

/**
 * Color Palette displays the full color system for each theme,
 * including color scales, semantic colors, and clearance levels.
 */
const meta: Meta = {
  title: "2 Foundation/Theme/Color Palette",
  parameters: {
    layout: "padded",
  },
};

export default meta;

/**
 * Color swatch component
 */
function ColorSwatch({
  name,
  cssVar,
  textColor = "white",
}: {
  name: string;
  cssVar: string;
  textColor?: string;
}) {
  return (
    <div className="flex flex-col">
      <div
        className="w-24 h-16 flex items-end p-1 border-pixel"
        style={{
          background: `var(${cssVar})`,
          borderColor: "var(--foreground-muted)",
        }}
      >
        <span
          className="font-pixel text-[6px] uppercase"
          style={{ color: textColor }}
        >
          {name}
        </span>
      </div>
      <span
        className="font-terminal text-xs mt-1"
        style={{ color: "var(--foreground-muted)" }}
      >
        {cssVar}
      </span>
    </div>
  );
}

/**
 * Semantic colors palette
 */
function SemanticColors() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Semantic Colors
      </h2>
      <div className="flex flex-wrap gap-4">
        <ColorSwatch name="Primary" cssVar="--primary" />
        <ColorSwatch name="Accent" cssVar="--accent" />
        <ColorSwatch name="Secondary" cssVar="--secondary" />
        <ColorSwatch name="Success" cssVar="--success" />
        <ColorSwatch name="Error" cssVar="--error" />
        <ColorSwatch name="Warning" cssVar="--warning" textColor="black" />
        <ColorSwatch name="Info" cssVar="--info" />
      </div>
    </div>
  );
}

/** Generator token keys (camelCase) → outcome tier ids, in tier order. */
const OUTCOME_SWATCH_TIERS: ReadonlyArray<{ key: keyof OutcomeColors; tier: OutcomeTier }> = [
  { key: "criticalSuccess", tier: "critical_success" },
  { key: "success", tier: "success" },
  { key: "partial", tier: "partial" },
  { key: "failure", tier: "failure" },
  { key: "criticalFailure", tier: "critical_failure" },
];

/**
 * Outcome-tier palette — each swatch is the filled tier color with its
 * banner word set in the matching `--outcome-<tier>-foreground` token, so
 * the on-tier contrast is visible in whichever preset the toolbar selects.
 */
function OutcomeColorSwatches() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Outcome Tiers
      </h2>
      <div className="flex flex-wrap gap-4">
        {OUTCOME_SWATCH_TIERS.map(({ key, tier }) => (
          <div key={key} className="flex flex-col">
            <div
              className="w-32 h-16 flex items-center justify-center p-1 border-pixel"
              style={{
                background: `var(${OUTCOME_CSS_VARS[key]})`,
                borderColor: "var(--foreground-muted)",
              }}
            >
              <span
                className="font-pixel text-[8px] uppercase text-center"
                style={{ color: `var(${OUTCOME_FOREGROUND_CSS_VARS[key]})` }}
              >
                {OUTCOME_TIERS[tier].shortLabel}
              </span>
            </div>
            <span
              className="font-terminal text-xs mt-1"
              style={{ color: "var(--foreground-muted)" }}
            >
              {OUTCOME_CSS_VARS[key]}
            </span>
            <span
              className="font-terminal text-xs"
              style={{ color: "var(--foreground-muted)" }}
            >
              {OUTCOME_FOREGROUND_CSS_VARS[key]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Surface colors palette
 */
function SurfaceColors() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Surface Colors
      </h2>
      <div className="flex flex-wrap gap-4">
        <ColorSwatch name="Background" cssVar="--background" />
        <ColorSwatch name="Bg Secondary" cssVar="--background-secondary" />
        <ColorSwatch name="Bg Tertiary" cssVar="--background-tertiary" />
        <ColorSwatch name="Surface" cssVar="--surface" />
        <ColorSwatch name="Elevated" cssVar="--surface-elevated" />
      </div>
    </div>
  );
}

/**
 * Text colors palette
 */
function TextColors() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Text Colors
      </h2>
      <div className="flex flex-wrap gap-4">
        <div
          className="p-4"
          style={{ background: "var(--surface)" }}
        >
          <p style={{ color: "var(--foreground)" }}>
            Foreground (Primary)
          </p>
          <p style={{ color: "var(--foreground-secondary)" }}>
            Foreground Secondary
          </p>
          <p style={{ color: "var(--foreground-muted)" }}>
            Foreground Muted
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Full color palette
 */
function ColorPalette() {
  return (
    <div className="space-y-8 p-4" style={{ background: "var(--background)" }}>
      <SemanticColors />
      <OutcomeColorSwatches />
      <SurfaceColors />
      <TextColors />
    </div>
  );
}

type Story = StoryObj<typeof ColorPalette>;

export const AllColors: Story = {
  render: () => <ColorPalette />,
  parameters: {
    docs: {
      description: {
        story: "Complete color palette showing semantic colors, outcome tiers, surfaces, and text colors.",
      },
    },
  },
};

export const SemanticOnly: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <SemanticColors />
    </div>
  ),
};

export const OutcomeTiers: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <OutcomeColorSwatches />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        story:
          "The five outcome-tier fills, each labelled in its `--outcome-<tier>-foreground` token. Switch presets in the toolbar to check on-tier contrast per preset.",
      },
    },
  },
};
