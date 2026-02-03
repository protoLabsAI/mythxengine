import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  GameViewport,
  viewportPresets,
} from "@/components/layouts/GameViewport";
import { ScreenFrame } from "@/components/layouts/ScreenFrame";

/**
 * GameViewport constrains game UI to a maximum size and aspect ratio,
 * preventing layouts from stretching across large displays while
 * maintaining the retro 16-bit aesthetic.
 *
 * Use it as the outermost wrapper in your game layout hierarchy:
 * `GameViewport > ScreenFrame > SplitLayout > content`
 */
const meta: Meta<typeof GameViewport> = {
  title: "6 Layouts/GameViewport",
  component: GameViewport,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    aspectRatio: {
      control: "select",
      options: ["auto", "16:9", "4:3"],
    },
    frameVariant: {
      control: "select",
      options: ["none", "simple", "ornate", "terminal"],
    },
    maxWidth: {
      control: { type: "number", min: 320, max: 1920, step: 8 },
    },
    maxHeight: {
      control: { type: "number", min: 240, max: 1080, step: 8 },
    },
  },
};

export default meta;
type Story = StoryObj<typeof GameViewport>;

/** Demo content to show within viewport */
function DemoContent({ label }: { label?: string }) {
  return (
    <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-gray-800 to-gray-900">
      <div className="text-center space-y-4">
        <div className="text-2xl font-bold text-white">
          {label || "Game Content"}
        </div>
        <div className="text-gray-400 text-sm">
          Resize browser window to see constraint behavior
        </div>
        <div className="grid grid-cols-3 gap-4 mt-8">
          <div className="w-16 h-16 bg-purple-600/50 rounded" />
          <div className="w-16 h-16 bg-blue-600/50 rounded" />
          <div className="w-16 h-16 bg-green-600/50 rounded" />
        </div>
      </div>
    </div>
  );
}

/**
 * Standard preset (default) - 1280x720 max, auto aspect ratio.
 * Works well on 1080p+ displays with room for browser chrome.
 */
export const Standard: Story = {
  args: {
    ...viewportPresets.standard,
    children: <DemoContent label="Standard (1280x720)" />,
  },
};

/**
 * Retro preset - 1024x768 max with 4:3 aspect ratio.
 * Authentic 16-bit era proportions.
 */
export const Retro: Story = {
  args: {
    ...viewportPresets.retro,
    children: <DemoContent label="Retro 4:3 (1024x768)" />,
  },
};

/**
 * Widescreen preset - 1920x1080 max with 16:9 aspect ratio.
 * For larger displays and cinematic experiences.
 */
export const Widescreen: Story = {
  args: {
    ...viewportPresets.widescreen,
    children: <DemoContent label="Widescreen 16:9 (1920x1080)" />,
  },
};

/**
 * Compact preset - 960x540 max with 16:9 aspect ratio.
 * For embedded or windowed use cases.
 */
export const Compact: Story = {
  args: {
    ...viewportPresets.compact,
    children: <DemoContent label="Compact (960x540)" />,
  },
};

/**
 * Simple frame variant - subtle border for definition.
 */
export const FrameSimple: Story = {
  args: {
    ...viewportPresets.standard,
    frameVariant: "simple",
    children: <DemoContent label="Simple Frame" />,
  },
};

/**
 * Ornate frame variant - decorative border with glow effect.
 * Great for fantasy themes.
 */
export const FrameOrnate: Story = {
  args: {
    ...viewportPresets.retro,
    frameVariant: "ornate",
    children: <DemoContent label="Ornate Frame" />,
  },
};

/**
 * Terminal frame variant - sci-fi style with neon glow.
 * Works well with scanline effects.
 */
export const FrameTerminal: Story = {
  args: {
    ...viewportPresets.standard,
    frameVariant: "terminal",
    children: <DemoContent label="Terminal Frame" />,
  },
};

/**
 * With ScreenFrame - showing the typical composition pattern.
 * GameViewport constrains size, ScreenFrame adds effects.
 */
export const WithScreenFrame: Story = {
  args: {
    ...viewportPresets.standard,
    frameVariant: "simple",
  },
  render: (args) => (
    <GameViewport {...args}>
      <ScreenFrame effect="scanlines">
        <DemoContent label="With ScreenFrame + Scanlines" />
      </ScreenFrame>
    </GameViewport>
  ),
};

/**
 * Retro setup - 4:3 aspect ratio with CRT effects.
 * Full retro gaming experience.
 */
export const RetroWithCRT: Story = {
  args: {
    ...viewportPresets.retro,
    frameVariant: "ornate",
  },
  render: (args) => (
    <GameViewport {...args}>
      <ScreenFrame effect="crt">
        <DemoContent label="Retro + CRT Effect" />
      </ScreenFrame>
    </GameViewport>
  ),
};

/**
 * Custom outer area - styled background outside viewport.
 */
export const CustomOuterArea: Story = {
  args: {
    ...viewportPresets.standard,
    frameVariant: "simple",
    outerClassName: "bg-gradient-to-b from-slate-900 via-purple-900/20 to-slate-900",
    children: <DemoContent label="Custom Outer Styling" />,
  },
};

/**
 * All frame variants side by side for comparison.
 */
export const AllFrameVariants: Story = {
  render: () => (
    <div className="min-h-screen w-full bg-gray-950 p-8">
      <div className="grid grid-cols-2 gap-8 max-w-4xl mx-auto">
        {(["none", "simple", "ornate", "terminal"] as const).map((variant) => (
          <div key={variant} className="space-y-2">
            <div className="text-sm text-gray-400 text-center capitalize">
              {variant}
            </div>
            <div className="h-48 relative">
              <GameViewport
                maxWidth={400}
                maxHeight={192}
                frameVariant={variant}
                centerOnPage={false}
              >
                <div className="h-full w-full bg-gray-800 flex items-center justify-center">
                  <span className="text-gray-300 text-sm">{variant}</span>
                </div>
              </GameViewport>
            </div>
          </div>
        ))}
      </div>
    </div>
  ),
};

/**
 * All presets overview for comparison.
 */
export const AllPresets: Story = {
  render: () => (
    <div className="min-h-screen w-full bg-gray-950 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {Object.entries(viewportPresets).map(([name, preset]) => (
          <div key={name} className="space-y-2">
            <div className="flex items-center gap-4 text-sm text-gray-400">
              <span className="font-medium capitalize">{name}</span>
              <span>
                {preset.maxWidth}x{preset.maxHeight}
              </span>
              <span className="text-gray-600">
                aspect: {preset.aspectRatio}
              </span>
            </div>
            <div
              className="border border-gray-800 rounded"
              style={{ height: 200 }}
            >
              <GameViewport {...preset} centerOnPage={false}>
                <div className="h-full w-full bg-gray-800/50 flex items-center justify-center">
                  <span className="text-gray-300">{name} viewport</span>
                </div>
              </GameViewport>
            </div>
          </div>
        ))}
      </div>
    </div>
  ),
};
