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
 * Paranoia clearance levels
 */
function ClearanceLevels() {
  const levels = [
    { name: "Infrared", var: "--color-infrared", text: "#666" },
    { name: "Red", var: "--color-red", text: "white" },
    { name: "Orange", var: "--color-orange", text: "black" },
    { name: "Yellow", var: "--color-yellow", text: "black" },
    { name: "Green", var: "--color-green", text: "black" },
    { name: "Blue", var: "--color-blue", text: "white" },
    { name: "Indigo", var: "--color-indigo", text: "white" },
    { name: "Violet", var: "--color-violet", text: "white" },
    { name: "Ultraviolet", var: "--color-ultraviolet", text: "black" },
  ];

  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Paranoia Clearance Levels
      </h2>
      <div className="clearance-bar mb-4 w-full max-w-2xl" />
      <div className="flex flex-wrap gap-2">
        {levels.map((level) => (
          <div
            key={level.name}
            className="px-3 py-2 font-pixel text-[8px] uppercase"
            style={{
              background: `var(${level.var})`,
              color: level.text,
            }}
          >
            {level.name}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Fantasy color scale
 */
function FantasyColors() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Fantasy Theme Colors
      </h2>
      <div className="space-y-4">
        <div>
          <h3
            className="font-pixel text-xs mb-2"
            style={{ color: "var(--foreground-muted)" }}
          >
            Gold Scale
          </h3>
          <div className="flex">
            {["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"].map((shade) => (
              <div
                key={shade}
                className="w-12 h-12"
                style={{ background: `var(--color-gold-${shade})` }}
                title={`--color-gold-${shade}`}
              />
            ))}
          </div>
        </div>
        <div>
          <h3
            className="font-pixel text-xs mb-2"
            style={{ color: "var(--foreground-muted)" }}
          >
            Purple Scale
          </h3>
          <div className="flex">
            {["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"].map((shade) => (
              <div
                key={shade}
                className="w-12 h-12"
                style={{ background: `var(--color-purple-${shade})` }}
                title={`--color-purple-${shade}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Sci-Fi color scale
 */
function SciFiColors() {
  return (
    <div>
      <h2
        className="font-pixel text-sm mb-4"
        style={{ color: "var(--foreground)" }}
      >
        Sci-Fi Theme Colors
      </h2>
      <div className="space-y-4">
        <div>
          <h3
            className="font-pixel text-xs mb-2"
            style={{ color: "var(--foreground-muted)" }}
          >
            Cyan Scale
          </h3>
          <div className="flex">
            {["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"].map((shade) => (
              <div
                key={shade}
                className="w-12 h-12"
                style={{ background: `var(--color-cyan-${shade})` }}
                title={`--color-cyan-${shade}`}
              />
            ))}
          </div>
        </div>
        <div>
          <h3
            className="font-pixel text-xs mb-2"
            style={{ color: "var(--foreground-muted)" }}
          >
            Magenta Scale
          </h3>
          <div className="flex">
            {["50", "100", "200", "300", "400", "500", "600", "700", "800", "900"].map((shade) => (
              <div
                key={shade}
                className="w-12 h-12"
                style={{ background: `var(--color-magenta-${shade})` }}
                title={`--color-magenta-${shade}`}
              />
            ))}
          </div>
        </div>
        <div>
          <h3
            className="font-pixel text-xs mb-2"
            style={{ color: "var(--foreground-muted)" }}
          >
            Neon Accents
          </h3>
          <div className="flex gap-2">
            <div
              className="w-16 h-12 flex items-center justify-center"
              style={{ background: "var(--color-neon-green)" }}
            >
              <span className="font-pixel text-[6px] text-black">Neon</span>
            </div>
            <div
              className="w-16 h-12 flex items-center justify-center"
              style={{ background: "var(--color-neon-yellow)" }}
            >
              <span className="font-pixel text-[6px] text-black">Yellow</span>
            </div>
            <div
              className="w-16 h-12 flex items-center justify-center"
              style={{ background: "var(--color-hot-pink)" }}
            >
              <span className="font-pixel text-[6px] text-white">Pink</span>
            </div>
          </div>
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
      <ClearanceLevels />
      <FantasyColors />
      <SciFiColors />
    </div>
  );
}

type Story = StoryObj<typeof ColorPalette>;

export const AllColors: Story = {
  render: () => <ColorPalette />,
  parameters: {
    docs: {
      description: {
        story: "Complete color palette showing semantic colors, surfaces, text colors, clearance levels, and genre-specific scales.",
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

export const Clearance: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <ClearanceLevels />
    </div>
  ),
};
