import type { Meta, StoryObj } from "@storybook/react";
import React from "react";

/**
 * Genre Effects demonstrates the visual effects specific to each theme:
 * scanlines, CRT glow, vignette, torch flicker, and glitch.
 */
const meta: Meta = {
  title: "2 Foundation/Theme/Genre Effects",
  parameters: {
    layout: "padded",
  },
};

export default meta;

/**
 * Scanlines effect demo (Sci-Fi)
 */
function ScanlinesDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Scanlines Effect (Sci-Fi)
      </h2>
      <div
        className="effect-scanlines p-8 border-pixel"
        style={{
          background: "var(--surface)",
          borderColor: "var(--primary)",
          minHeight: "200px",
        }}
      >
        <p
          className="font-terminal text-xl"
          style={{ color: "var(--primary)" }}
        >
          SYSTEM ONLINE
        </p>
        <p
          className="font-terminal text-lg mt-2"
          style={{ color: "var(--foreground-secondary)" }}
        >
          CRT monitor effect with horizontal scan lines
        </p>
      </div>
    </div>
  );
}

/**
 * CRT glow effect demo (Sci-Fi)
 */
function CRTGlowDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        CRT Glow Effect (Sci-Fi)
      </h2>
      <div
        className="p-8 border-pixel"
        style={{
          background: "var(--surface)",
          borderColor: "var(--primary)",
        }}
      >
        <p
          className="font-terminal text-2xl effect-crt"
          style={{ color: "var(--primary)" }}
        >
          TERMINAL OUTPUT
        </p>
        <p
          className="font-terminal text-xl mt-4 effect-crt-strong"
          style={{ color: "var(--accent)" }}
        >
          STRONG GLOW MODE
        </p>
        <div
          className="mt-4 p-4 border-pixel shadow-pixel-glow"
          style={{
            borderColor: "var(--primary)",
            color: "var(--primary)",
          }}
        >
          <span className="font-terminal">Glowing border effect</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Vignette effect demo (Horror)
 */
function VignetteDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Vignette Effect (Horror)
      </h2>
      <div
        className="effect-vignette p-8 border-pixel-thick"
        style={{
          background: "var(--surface)",
          borderColor: "var(--primary)",
          minHeight: "250px",
        }}
      >
        <p
          className="font-pixel text-lg text-center"
          style={{ color: "var(--primary)" }}
        >
          THE DARKNESS APPROACHES
        </p>
        <p
          className="text-center mt-4"
          style={{ color: "var(--foreground-muted)" }}
        >
          Darkened edges create an ominous atmosphere
        </p>
      </div>
    </div>
  );
}

/**
 * Torch flicker effect demo (Dungeon)
 */
function TorchFlickerDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Torch Flicker Effect (Dungeon)
      </h2>
      <div
        className="p-8 border-pixel-thick"
        style={{
          background: "var(--surface)",
          borderColor: "var(--accent)",
        }}
      >
        <div className="effect-torch">
          <p
            className="font-pixel text-lg"
            style={{ color: "var(--accent)" }}
          >
            DUNGEON ENTRANCE
          </p>
          <p
            className="mt-2"
            style={{ color: "var(--foreground-secondary)" }}
          >
            The torchlight flickers, casting dancing shadows on the stone walls.
          </p>
        </div>
        <div
          className="mt-4 p-4 effect-torch"
          style={{
            background: "var(--surface-elevated)",
            boxShadow: "0 0 32px rgba(224, 112, 32, 0.3)",
          }}
        >
          <span className="font-pixel text-xs" style={{ color: "var(--accent)" }}>
            Flickering light source
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Glitch effect demo (Sci-Fi)
 */
function GlitchDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Glitch Effect (Sci-Fi)
      </h2>
      <div
        className="p-8 border-pixel"
        style={{
          background: "var(--surface)",
          borderColor: "var(--error)",
        }}
      >
        <p
          className="font-terminal text-xl effect-glitch"
          style={{ color: "var(--error)" }}
        >
          SYSTEM ERROR
        </p>
        <p
          className="font-terminal mt-4"
          style={{ color: "var(--foreground-muted)" }}
        >
          Constant glitch animation for error states
        </p>

        <button
          className="mt-4 px-4 py-2 font-terminal effect-glitch-hover"
          style={{
            background: "var(--surface-elevated)",
            color: "var(--primary)",
            border: "2px solid var(--primary)",
          }}
        >
          HOVER FOR GLITCH
        </button>
      </div>
    </div>
  );
}

/**
 * Pixel shadow effects demo
 */
function PixelShadowsDemo() {
  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Pixel Shadow Effects
      </h2>
      <div className="flex flex-wrap gap-8">
        <div
          className="w-32 h-32 flex items-center justify-center shadow-pixel-raised"
          style={{ background: "var(--surface)" }}
        >
          <span className="font-pixel text-[8px]" style={{ color: "var(--foreground)" }}>
            Raised
          </span>
        </div>
        <div
          className="w-32 h-32 flex items-center justify-center shadow-pixel-inset"
          style={{ background: "var(--surface)" }}
        >
          <span className="font-pixel text-[8px]" style={{ color: "var(--foreground)" }}>
            Inset
          </span>
        </div>
        <div
          className="w-32 h-32 flex items-center justify-center shadow-pixel-hard"
          style={{ background: "var(--surface)" }}
        >
          <span className="font-pixel text-[8px]" style={{ color: "var(--foreground)" }}>
            Hard
          </span>
        </div>
        <div
          className="w-32 h-32 flex items-center justify-center shadow-pixel-glow"
          style={{ background: "var(--surface)", color: "var(--primary)" }}
        >
          <span className="font-pixel text-[8px]">
            Glow
          </span>
        </div>
        <div
          className="w-32 h-32 flex items-center justify-center shadow-pixel-neon"
          style={{ background: "var(--surface)", color: "var(--accent)" }}
        >
          <span className="font-pixel text-[8px]">
            Neon
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Transition animations demo
 */
function TransitionsDemo() {
  const [activeTransition, setActiveTransition] = React.useState<string | null>(null);

  const triggerTransition = (name: string) => {
    setActiveTransition(name);
    setTimeout(() => setActiveTransition(null), 500);
  };

  return (
    <div className="space-y-4">
      <h2
        className="font-pixel text-sm"
        style={{ color: "var(--foreground)" }}
      >
        Pixel Transitions
      </h2>
      <div className="flex flex-wrap gap-4">
        {["scanline", "flash", "wipe", "pixelate", "glitch"].map((name) => (
          <button
            key={name}
            onClick={() => triggerTransition(name)}
            className="px-4 py-2 font-pixel text-[10px] uppercase border-pixel shadow-pixel-raised"
            style={{
              background: "var(--surface)",
              color: "var(--foreground)",
              borderColor: "var(--primary)",
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className={`mt-4 p-8 border-pixel ${
          activeTransition ? `transition-pixel-${activeTransition}-in` : ""
        }`}
        style={{
          background: "var(--surface)",
          borderColor: "var(--primary)",
          minHeight: "150px",
        }}
      >
        <p
          className="font-pixel text-sm text-center"
          style={{ color: "var(--foreground)" }}
        >
          {activeTransition
            ? `Playing: ${activeTransition}`
            : "Click a button to trigger transition"}
        </p>
      </div>
    </div>
  );
}

/**
 * All effects combined
 */
function AllEffects() {
  return (
    <div className="space-y-8 p-4" style={{ background: "var(--background)" }}>
      <ScanlinesDemo />
      <CRTGlowDemo />
      <VignetteDemo />
      <TorchFlickerDemo />
      <GlitchDemo />
      <PixelShadowsDemo />
      <TransitionsDemo />
    </div>
  );
}

type Story = StoryObj<typeof AllEffects>;

export const All: Story = {
  render: () => <AllEffects />,
  parameters: {
    docs: {
      description: {
        story: "All genre-specific visual effects. Switch themes to see effects that work best with each genre.",
      },
    },
  },
};

export const Scanlines: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <ScanlinesDemo />
    </div>
  ),
};

export const CRTGlow: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <CRTGlowDemo />
    </div>
  ),
};

export const Vignette: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <VignetteDemo />
    </div>
  ),
};

export const TorchFlicker: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <TorchFlickerDemo />
    </div>
  ),
};

export const Glitch: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <GlitchDemo />
    </div>
  ),
};

export const Transitions: Story = {
  render: () => (
    <div className="p-4" style={{ background: "var(--background)" }}>
      <TransitionsDemo />
    </div>
  ),
};
