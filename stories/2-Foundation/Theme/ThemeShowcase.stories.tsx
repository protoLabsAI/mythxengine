import type { Meta, StoryObj } from "@storybook/react";
import React from "react";

/**
 * Theme Showcase demonstrates all 5 genre themes side-by-side,
 * showing how the same components adapt to different visual styles.
 */
const meta: Meta = {
  title: "2 Foundation/Theme/Theme Showcase",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

/**
 * Sample component to demonstrate theme styling
 */
function ThemeDemo() {
  return (
    <div className="p-8 min-h-screen" style={{ background: "var(--background)" }}>
      <h1
        className="font-pixel text-2xl mb-8"
        style={{ color: "var(--accent)" }}
      >
        GlyphKit Theme Demo
      </h1>

      {/* Color Palette */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Color Palette
        </h2>
        <div className="flex flex-wrap gap-2">
          {[
            { name: "Primary", var: "--primary" },
            { name: "Accent", var: "--accent" },
            { name: "Secondary", var: "--secondary" },
            { name: "Success", var: "--success" },
            { name: "Error", var: "--error" },
            { name: "Warning", var: "--warning" },
          ].map((color) => (
            <div
              key={color.name}
              className="flex flex-col items-center p-2"
              style={{ border: "2px solid var(--foreground-muted)" }}
            >
              <div
                className="w-16 h-16 mb-2"
                style={{ background: `var(${color.var})` }}
              />
              <span
                className="font-pixel text-[8px]"
                style={{ color: "var(--foreground-muted)" }}
              >
                {color.name}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Surface Layers */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Surface Layers
        </h2>
        <div className="flex gap-4">
          <div
            className="p-4 w-32 h-24 flex items-center justify-center"
            style={{ background: "var(--background)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Background
            </span>
          </div>
          <div
            className="p-4 w-32 h-24 flex items-center justify-center"
            style={{ background: "var(--surface)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Surface
            </span>
          </div>
          <div
            className="p-4 w-32 h-24 flex items-center justify-center"
            style={{ background: "var(--surface-elevated)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Elevated
            </span>
          </div>
        </div>
      </section>

      {/* Buttons */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Buttons
        </h2>
        <div className="flex flex-wrap gap-4">
          <button
            className="px-4 py-2 font-pixel text-[10px] shadow-pixel-raised"
            style={{
              background: "var(--primary)",
              color: "var(--primary-foreground)",
            }}
          >
            Primary
          </button>
          <button
            className="px-4 py-2 font-pixel text-[10px] shadow-pixel-raised"
            style={{
              background: "var(--accent)",
              color: "var(--accent-foreground)",
            }}
          >
            Accent
          </button>
          <button
            className="px-4 py-2 font-pixel text-[10px] border-pixel shadow-pixel-inset"
            style={{
              background: "var(--surface)",
              color: "var(--foreground)",
              borderColor: "var(--primary)",
            }}
          >
            Secondary
          </button>
          <button
            className="px-4 py-2 font-pixel text-[10px] shadow-pixel-raised"
            style={{
              background: "var(--error)",
              color: "white",
            }}
          >
            Danger
          </button>
        </div>
      </section>

      {/* Cards */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Cards
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div
            className="p-4 border-pixel shadow-pixel-raised"
            style={{
              background: "var(--surface)",
              borderColor: "var(--primary)",
            }}
          >
            <h3
              className="font-pixel text-xs mb-2"
              style={{ color: "var(--accent)" }}
            >
              Character Stats
            </h3>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span style={{ color: "var(--foreground-secondary)" }}>HP</span>
                <span style={{ color: "var(--success)" }}>24/30</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--foreground-secondary)" }}>MP</span>
                <span style={{ color: "var(--info)" }}>15/20</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: "var(--foreground-secondary)" }}>XP</span>
                <span style={{ color: "var(--warning)" }}>450</span>
              </div>
            </div>
          </div>

          <div
            className="p-4 border-pixel-thick shadow-pixel-raised"
            style={{
              background: "var(--surface-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            <h3
              className="font-pixel text-xs mb-2"
              style={{ color: "var(--primary)" }}
            >
              Quest Log
            </h3>
            <p
              className="text-sm"
              style={{ color: "var(--foreground-muted)" }}
            >
              Retrieve the ancient artifact from the dungeon depths.
            </p>
          </div>

          <div
            className="p-4 border-4 border-double shadow-pixel-raised"
            style={{
              background: "var(--surface)",
              borderColor: "var(--accent)",
            }}
          >
            <h3
              className="font-pixel text-xs mb-2"
              style={{ color: "var(--accent)" }}
            >
              Inventory
            </h3>
            <ul className="text-sm space-y-1" style={{ color: "var(--foreground-secondary)" }}>
              <li>• Iron Sword</li>
              <li>• Leather Armor</li>
              <li>• Health Potion x3</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Text Hierarchy */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Typography
        </h2>
        <div className="space-y-2">
          <p className="font-pixel text-2xl" style={{ color: "var(--foreground)" }}>
            Heading 1 (Pixel)
          </p>
          <p className="font-pixel text-lg" style={{ color: "var(--foreground)" }}>
            Heading 2 (Pixel)
          </p>
          <p className="font-pixel text-sm" style={{ color: "var(--foreground-secondary)" }}>
            Body Text (Pixel)
          </p>
          <p className="font-terminal text-xl" style={{ color: "var(--foreground)" }}>
            Terminal Font (VT323)
          </p>
          <p className="text-base" style={{ color: "var(--foreground-muted)" }}>
            Regular body text for longer passages of content.
          </p>
        </div>
      </section>

      {/* Pixel Shadows */}
      <section className="mb-8">
        <h2
          className="font-pixel text-sm mb-4"
          style={{ color: "var(--foreground)" }}
        >
          Pixel Shadows
        </h2>
        <div className="flex flex-wrap gap-8">
          <div
            className="w-24 h-24 flex items-center justify-center shadow-pixel-raised"
            style={{ background: "var(--surface)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Raised
            </span>
          </div>
          <div
            className="w-24 h-24 flex items-center justify-center shadow-pixel-inset"
            style={{ background: "var(--surface)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Inset
            </span>
          </div>
          <div
            className="w-24 h-24 flex items-center justify-center shadow-pixel-hard"
            style={{ background: "var(--surface)" }}
          >
            <span className="font-pixel text-[8px]" style={{ color: "var(--foreground-muted)" }}>
              Hard
            </span>
          </div>
          <div
            className="w-24 h-24 flex items-center justify-center shadow-pixel-glow"
            style={{ background: "var(--surface)", color: "var(--primary)" }}
          >
            <span className="font-pixel text-[8px]">
              Glow
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

type Story = StoryObj<typeof ThemeDemo>;

export const Default: Story = {
  render: () => <ThemeDemo />,
  parameters: {
    docs: {
      description: {
        story: "Complete theme showcase. Use the theme selector in the toolbar to switch between Fantasy, Sci-Fi, Paranoia, Horror, and Dungeon Crawl themes.",
      },
    },
  },
};
