import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  PixelIcon,
  PixelCursor,
  PixelLoadingDots,
  PixelSpinner,
  type CursorVariantPreset,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelIcon and related components provide animated cursors, indicators, and loading states.
 */
const meta: Meta<typeof PixelIcon> = {
  title: "Motion/Cursors & Icons",
  component: PixelIcon,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    animation: {
      control: { type: "select" },
      options: ["blink", "bob", "pulse", "spin", "arrow", "attention", "wiggle"],
      description: "Animation type",
    },
    intensity: {
      control: { type: "select" },
      options: ["normal", "strong", "fast"],
      description: "Animation intensity",
    },
    active: {
      control: "boolean",
      description: "Whether animation is active",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelIcon>;

const containerStyle: React.CSSProperties = {
  fontFamily: "var(--font-pixel)",
  fontSize: "24px",
};

/**
 * Interactive icon with animation controls
 */
export const Interactive: Story = {
  render: (args) => (
    <div style={containerStyle}>
      <PixelIcon
        animation={args.animation}
        intensity={args.intensity}
        active={args.active}
      >
        <span>★</span>
      </PixelIcon>
    </div>
  ),
  args: {
    animation: "pulse",
    intensity: "normal",
    active: true,
  },
};

/**
 * All animation types
 */
export const AllAnimations: Story = {
  render: () => {
    const animations: Array<{
      name: CursorVariantPreset;
      icon: string;
      description: string;
    }> = [
      { name: "blink", icon: "█", description: "Cursor blink" },
      { name: "bob", icon: "▼", description: "Up/down float" },
      { name: "pulse", icon: "●", description: "Scale pulse" },
      { name: "spin", icon: "◐", description: "Rotation" },
      { name: "arrow", icon: "▶", description: "Pointing arrow" },
      { name: "attention", icon: "!", description: "Alert glow" },
      { name: "wiggle", icon: "⚠", description: "Shake effect" },
    ];

    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "32px",
        }}
      >
        {animations.map(({ name, icon, description }) => (
          <div key={name} style={{ textAlign: "center" }}>
            <div style={{ ...containerStyle, marginBottom: "8px", minHeight: "40px" }}>
              <PixelIcon animation={name}>
                <span>{icon}</span>
              </PixelIcon>
            </div>
            <div
              style={{
                fontFamily: "var(--font-pixel)",
                fontSize: "10px",
                color: "var(--foreground)",
              }}
            >
              {name.toUpperCase()}
            </div>
            <div
              style={{
                fontFamily: "var(--font-pixel)",
                fontSize: "8px",
                color: "var(--foreground-muted)",
                marginTop: "4px",
              }}
            >
              {description}
            </div>
          </div>
        ))}
      </div>
    );
  },
};

/**
 * Menu selection cursor
 */
export const MenuCursor: Story = {
  render: () => {
    const [selected, setSelected] = useState(0);
    const menuItems = ["NEW GAME", "CONTINUE", "OPTIONS", "QUIT"];

    return (
      <div
        style={{
          padding: "24px",
          backgroundColor: "var(--surface)",
          border: "4px solid var(--foreground)",
          fontFamily: "var(--font-pixel)",
          fontSize: "14px",
        }}
      >
        {menuItems.map((item, i) => (
          <button
            type="button"
            key={i}
            onClick={() => setSelected(i)}
            aria-pressed={selected === i}
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px",
              cursor: "pointer",
              color: selected === i ? "var(--accent)" : "var(--foreground)",
              background: "none",
              border: "none",
              fontFamily: "inherit",
              fontSize: "inherit",
              width: "100%",
              textAlign: "left",
            }}
          >
            <span style={{ width: "24px" }}>
              {selected === i ? (
                <PixelCursor selected={false} />
              ) : (
                <span style={{ opacity: 0 }}>▶</span>
              )}
            </span>
            {item}
          </button>
        ))}
      </div>
    );
  },
};

/**
 * Loading indicators
 */
export const LoadingIndicators: Story = {
  render: () => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "32px",
        alignItems: "center",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <PixelLoadingDots />
        <div
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            marginTop: "8px",
            color: "var(--foreground-muted)",
          }}
        >
          Loading dots
        </div>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelSpinner size={32} />
        <div
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            marginTop: "8px",
            color: "var(--foreground-muted)",
          }}
        >
          Spinner
        </div>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelLoadingDots count={5} character="▪" gap={2} />
        <div
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            marginTop: "8px",
            color: "var(--foreground-muted)",
          }}
        >
          Custom dots
        </div>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelSpinner character="⟳" size={24} />
        <div
          style={{
            fontFamily: "var(--font-pixel)",
            fontSize: "10px",
            marginTop: "8px",
            color: "var(--foreground-muted)",
          }}
        >
          Custom spinner
        </div>
      </div>
    </div>
  ),
};

/**
 * Notification badges
 */
export const NotificationBadges: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "48px" }}>
      <div style={{ position: "relative" }}>
        <div
          style={{
            width: "48px",
            height: "48px",
            backgroundColor: "var(--surface)",
            border: "4px solid var(--foreground)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "24px",
          }}
        >
          📧
        </div>
        <PixelIcon
          animation="attention"
          style={{
            position: "absolute",
            top: "-8px",
            right: "-8px",
            backgroundColor: "var(--error)",
            borderRadius: "50%",
            width: "20px",
            height: "20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "10px",
            fontFamily: "var(--font-pixel)",
          }}
        >
          <span>3</span>
        </PixelIcon>
      </div>

      <div style={{ position: "relative" }}>
        <div
          style={{
            width: "48px",
            height: "48px",
            backgroundColor: "var(--surface)",
            border: "4px solid var(--foreground)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "24px",
          }}
        >
          🏆
        </div>
        <PixelIcon
          animation="pulse"
          style={{
            position: "absolute",
            top: "-8px",
            right: "-8px",
            fontSize: "20px",
          }}
        >
          <span>✨</span>
        </PixelIcon>
      </div>

      <div style={{ position: "relative" }}>
        <div
          style={{
            width: "48px",
            height: "48px",
            backgroundColor: "var(--surface)",
            border: "4px solid var(--foreground)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "24px",
          }}
        >
          ⚔️
        </div>
        <PixelIcon
          animation="wiggle"
          active={true}
          style={{
            position: "absolute",
            top: "-12px",
            right: "-12px",
            fontSize: "16px",
            color: "var(--warning)",
          }}
        >
          <span>!</span>
        </PixelIcon>
      </div>
    </div>
  ),
};

/**
 * Intensity comparison
 */
export const IntensityComparison: Story = {
  render: () => (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, 1fr)",
        gap: "32px",
      }}
    >
      {(["normal", "strong", "fast"] as const).map((intensity) => (
        <div key={intensity} style={{ textAlign: "center" }}>
          <div
            style={{
              fontFamily: "var(--font-pixel)",
              fontSize: "10px",
              marginBottom: "16px",
              color: "var(--foreground-muted)",
            }}
          >
            {intensity.toUpperCase()}
          </div>

          <div style={{ display: "flex", gap: "24px", justifyContent: "center" }}>
            <PixelIcon animation="pulse" intensity={intensity}>
              <span style={{ fontSize: "24px" }}>●</span>
            </PixelIcon>

            <PixelIcon animation="bob" intensity={intensity}>
              <span style={{ fontSize: "24px" }}>▼</span>
            </PixelIcon>

            <PixelIcon animation="blink" intensity={intensity}>
              <span style={{ fontSize: "24px" }}>█</span>
            </PixelIcon>
          </div>
        </div>
      ))}
    </div>
  ),
};

/**
 * Text cursor typing effect
 */
export const TypingCursor: Story = {
  render: () => {
    const [text] = useState("GAME OVER_");

    return (
      <div
        style={{
          fontFamily: "var(--font-pixel)",
          fontSize: "24px",
          padding: "24px",
          backgroundColor: "var(--surface)",
          border: "4px solid var(--foreground)",
        }}
      >
        {text.slice(0, -1)}
        <PixelIcon animation="blink">
          <span>{text.slice(-1)}</span>
        </PixelIcon>
      </div>
    );
  },
};
