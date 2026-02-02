import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  PixelMotion,
  pixelDurations,
} from "../../packages/mythx-theme/src/motion/index.js";

/**
 * PixelMotion is the core wrapper component for pixel-perfect animations.
 * It wraps Framer Motion with retro-style defaults including step-based easing.
 */
const meta: Meta<typeof PixelMotion> = {
  title: "Motion/PixelMotion",
  component: PixelMotion,
  parameters: {
    layout: "centered",
  },
  argTypes: {
    steps: {
      control: { type: "select" },
      options: ["retro2", "retro4", "retro8", "instant", 2, 4, 8],
      description: "Number of animation steps",
    },
    duration: {
      control: { type: "select" },
      options: ["instant", "fast", "normal", "slow", "verySlow"],
      description: "Animation duration preset",
    },
    pixelSnap: {
      control: "boolean",
      description: "Snap position values to integers",
    },
  },
};

export default meta;
type Story = StoryObj<typeof PixelMotion>;

const baseStyle: React.CSSProperties = {
  padding: "16px 32px",
  backgroundColor: "var(--primary)",
  color: "var(--foreground)",
  border: "4px solid var(--foreground)",
  fontFamily: "var(--font-pixel)",
  fontSize: "14px",
  cursor: "pointer",
};

/**
 * Basic hover and tap animation
 */
export const Basic: Story = {
  render: (args) => (
    <PixelMotion
      as="button"
      steps={args.steps}
      duration={args.duration}
      pixelSnap={args.pixelSnap}
      whileHover={{ y: -4, scale: 1.02 }}
      whileTap={{ y: 2, scale: 0.98 }}
      style={baseStyle}
    >
      HOVER OR CLICK ME
    </PixelMotion>
  ),
  args: {
    steps: "retro4",
    duration: "fast",
    pixelSnap: true,
  },
};

/**
 * Compare different step counts side by side
 */
export const StepComparison: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
      {(["retro2", "retro4", "retro8"] as const).map((steps) => (
        <div key={steps} style={{ textAlign: "center" }}>
          <PixelMotion
            as="button"
            steps={steps}
            duration="normal"
            whileHover={{ y: -8 }}
            whileTap={{ y: 4 }}
            style={baseStyle}
          >
            {steps.toUpperCase()}
          </PixelMotion>
          <p
            style={{
              marginTop: "8px",
              fontSize: "12px",
              color: "var(--foreground-muted)",
            }}
          >
            {steps === "retro2" && "2 steps - NES style"}
            {steps === "retro4" && "4 steps - SNES style"}
            {steps === "retro8" && "8 steps - Smoother"}
          </p>
        </div>
      ))}
    </div>
  ),
};

/**
 * Compare different durations
 */
export const DurationComparison: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px", flexWrap: "wrap" }}>
      {(["fast", "normal", "slow", "verySlow"] as const).map((duration) => (
        <div key={duration} style={{ textAlign: "center" }}>
          <PixelMotion
            as="button"
            steps="retro4"
            duration={duration}
            whileHover={{ y: -8, scale: 1.05 }}
            style={baseStyle}
          >
            {duration.toUpperCase()}
          </PixelMotion>
          <p
            style={{
              marginTop: "8px",
              fontSize: "12px",
              color: "var(--foreground-muted)",
            }}
          >
            {pixelDurations[duration] * 1000}ms
          </p>
        </div>
      ))}
    </div>
  ),
};

/**
 * Demonstrates pixel snapping vs smooth values
 */
export const PixelSnapping: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "48px" }}>
      <div style={{ textAlign: "center" }}>
        <PixelMotion
          as="div"
          steps="retro4"
          duration="slow"
          pixelSnap={true}
          animate={{ y: [0, -16, 0] }}
          transition={{ repeat: Infinity, repeatDelay: 0.5 }}
          style={{
            ...baseStyle,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "120px",
            height: "120px",
          }}
        >
          SNAP: ON
        </PixelMotion>
        <p
          style={{
            marginTop: "8px",
            fontSize: "12px",
            color: "var(--foreground-muted)",
          }}
        >
          Integer positions only
        </p>
      </div>

      <div style={{ textAlign: "center" }}>
        <PixelMotion
          as="div"
          steps="retro4"
          duration="slow"
          pixelSnap={false}
          animate={{ y: [0, -16, 0] }}
          transition={{ repeat: Infinity, repeatDelay: 0.5 }}
          style={{
            ...baseStyle,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "120px",
            height: "120px",
          }}
        >
          SNAP: OFF
        </PixelMotion>
        <p
          style={{
            marginTop: "8px",
            fontSize: "12px",
            color: "var(--foreground-muted)",
          }}
        >
          Subpixel allowed
        </p>
      </div>
    </div>
  ),
};

/**
 * Using PixelMotion with different HTML elements
 */
export const DifferentElements: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "24px", alignItems: "center" }}>
      <PixelMotion
        as="button"
        steps="retro4"
        whileHover={{ scale: 1.05 }}
        style={baseStyle}
      >
        BUTTON
      </PixelMotion>

      <PixelMotion
        as="div"
        steps="retro4"
        whileHover={{ y: -4 }}
        style={{ ...baseStyle, cursor: "default" }}
      >
        DIV
      </PixelMotion>

      <PixelMotion
        as="span"
        steps="retro4"
        whileHover={{ scale: 1.1, rotate: 5 }}
        style={{
          ...baseStyle,
          display: "inline-block",
          padding: "8px 16px",
        }}
      >
        SPAN
      </PixelMotion>
    </div>
  ),
};

/**
 * Complex animation sequence
 */
export const ComplexAnimation: Story = {
  render: () => (
    <PixelMotion
      as="div"
      steps="retro4"
      duration="slow"
      initial={{ opacity: 0, scale: 0.8, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      whileHover={{
        scale: 1.05,
        boxShadow: "0 0 16px var(--primary)",
      }}
      whileTap={{ scale: 0.95 }}
      style={{
        ...baseStyle,
        width: "200px",
        height: "100px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      COMPLEX ANIM
    </PixelMotion>
  ),
};
