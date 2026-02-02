import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelButton } from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelButton provides pre-configured button animations with pixel-perfect press effects.
 */
const meta: Meta<typeof PixelButton> = {
  title: "Motion/Buttons",
  component: PixelButton,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["default", "pixel", "neon", "ghost", "icon"],
      description: "Animation variant preset",
    },
    disabled: {
      control: "boolean",
      description: "Disabled state",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelButton>;

const baseStyle: React.CSSProperties = {
  padding: "12px 24px",
  backgroundColor: "var(--primary)",
  color: "var(--foreground)",
  border: "4px solid var(--foreground)",
  fontFamily: "var(--font-pixel)",
  fontSize: "12px",
  cursor: "pointer",
};

const neonStyle: React.CSSProperties = {
  ...baseStyle,
  backgroundColor: "transparent",
  border: "2px solid var(--accent)",
  color: "var(--accent)",
};

/**
 * Default button with subtle press effect
 */
export const Default: Story = {
  render: (args) => (
    <PixelButton variant={args.variant} disabled={args.disabled} style={baseStyle}>
      DEFAULT BUTTON
    </PixelButton>
  ),
  args: {
    variant: "default",
    disabled: false,
  },
};

/**
 * All button variants side by side
 */
export const AllVariants: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px", flexWrap: "wrap", alignItems: "center" }}>
      <div style={{ textAlign: "center" }}>
        <PixelButton variant="default" style={baseStyle}>
          DEFAULT
        </PixelButton>
        <p style={{ marginTop: "8px", fontSize: "10px", color: "var(--foreground-muted)" }}>
          Subtle press
        </p>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelButton variant="pixel" style={baseStyle}>
          PIXEL
        </PixelButton>
        <p style={{ marginTop: "8px", fontSize: "10px", color: "var(--foreground-muted)" }}>
          Exaggerated retro
        </p>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelButton variant="neon" style={neonStyle}>
          NEON
        </PixelButton>
        <p style={{ marginTop: "8px", fontSize: "10px", color: "var(--foreground-muted)" }}>
          Glow pulse
        </p>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelButton
          variant="ghost"
          style={{ ...baseStyle, backgroundColor: "transparent", border: "none" }}
        >
          GHOST
        </PixelButton>
        <p style={{ marginTop: "8px", fontSize: "10px", color: "var(--foreground-muted)" }}>
          Subtle fade
        </p>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelButton
          variant="icon"
          style={{
            ...baseStyle,
            padding: "12px",
            borderRadius: "0",
            fontSize: "20px",
          }}
        >
          ★
        </PixelButton>
        <p style={{ marginTop: "8px", fontSize: "10px", color: "var(--foreground-muted)" }}>
          Scale effect
        </p>
      </div>
    </div>
  ),
};

/**
 * Pixel variant with exaggerated retro feel
 */
export const PixelVariant: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px" }}>
      <PixelButton variant="pixel" style={baseStyle}>
        PRESS START
      </PixelButton>
      <PixelButton variant="pixel" style={baseStyle}>
        CONTINUE
      </PixelButton>
      <PixelButton variant="pixel" style={baseStyle}>
        OPTIONS
      </PixelButton>
    </div>
  ),
};

/**
 * Neon variant with glow effects
 */
export const NeonVariant: Story = {
  render: () => (
    <div
      style={{
        display: "flex",
        gap: "24px",
        padding: "32px",
        backgroundColor: "var(--background)",
      }}
    >
      <PixelButton variant="neon" style={{ ...neonStyle, color: "#ff00ff" }}>
        HACK
      </PixelButton>
      <PixelButton variant="neon" style={{ ...neonStyle, color: "#00ffff" }}>
        DECRYPT
      </PixelButton>
      <PixelButton variant="neon" style={{ ...neonStyle, color: "#00ff00" }}>
        EXECUTE
      </PixelButton>
    </div>
  ),
};

/**
 * Disabled state
 */
export const Disabled: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px" }}>
      <PixelButton variant="default" style={baseStyle}>
        ENABLED
      </PixelButton>
      <PixelButton variant="default" disabled style={baseStyle}>
        DISABLED
      </PixelButton>
    </div>
  ),
};

/**
 * Button menu like in classic RPGs
 */
export const GameMenu: Story = {
  render: () => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "24px",
        border: "4px solid var(--foreground)",
        backgroundColor: "var(--surface)",
      }}
    >
      <PixelButton
        variant="pixel"
        style={{
          ...baseStyle,
          width: "200px",
          textAlign: "left",
          paddingLeft: "32px",
        }}
      >
        ▶ NEW GAME
      </PixelButton>
      <PixelButton
        variant="pixel"
        style={{
          ...baseStyle,
          width: "200px",
          textAlign: "left",
          paddingLeft: "32px",
        }}
      >
        ▶ CONTINUE
      </PixelButton>
      <PixelButton
        variant="pixel"
        style={{
          ...baseStyle,
          width: "200px",
          textAlign: "left",
          paddingLeft: "32px",
        }}
      >
        ▶ OPTIONS
      </PixelButton>
      <PixelButton
        variant="pixel"
        disabled
        style={{
          ...baseStyle,
          width: "200px",
          textAlign: "left",
          paddingLeft: "32px",
        }}
      >
        ▶ LOAD GAME
      </PixelButton>
    </div>
  ),
};
