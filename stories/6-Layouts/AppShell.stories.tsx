import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { AppShell } from "@/components/layouts/AppShell";

/**
 * AppShell — universal 4:3 chrome wrapper for every primary route.
 *
 * Composition: GameViewport (retro preset, 1280x960 4:3) + ScreenFrame
 * with optional CRT-style effects. Every top-level route is wrapped
 * in this shell so the visual identity stays consistent — chrome
 * customization is intentionally limited to a few effect variants
 * to prevent per-page drift.
 *
 * Children are usually `AppBar` followed by a `<main>` workspace.
 * See the AppBar stories for the breadcrumb + actions composition.
 */
const meta: Meta<typeof AppShell> = {
  title: "6 Layouts/AppShell",
  component: AppShell,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    effect: {
      control: "select",
      // Mirrors ScreenEffect — see ScreenFrame.tsx. Scanlines are a
      // separate independent toggle (the `scanlines` arg below).
      options: ["none", "vignette", "crt"],
      description: "Screen overlay effect (vignette / CRT)",
    },
    scanlines: {
      control: "boolean",
      description: "Independent scanlines toggle (combines with effect)",
    },
    effectsEnabled: {
      control: "boolean",
      description: "Master switch — turns all effects off without dropping the frame",
    },
    frameVariant: {
      control: "select",
      options: ["none", "simple", "ornate", "terminal"],
      description: "Decorative frame style around the viewport",
    },
  },
};

export default meta;
type Story = StoryObj<typeof AppShell>;

/** Stand-in workspace content. Mirrors the structure used in real routes. */
function DemoWorkspace({ label = "Workspace" }: { label?: string }) {
  return (
    <main className="flex-1 min-h-0 overflow-hidden p-6 bg-(--background)">
      <div className="h-full grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="border-2 border-(--foreground-muted)/30 bg-(--surface) p-4 flex flex-col gap-2"
          >
            <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--primary)">
              Card {i}
            </h3>
            <p className="text-[length:var(--typo-body)] text-(--foreground-muted)">
              {label} content slot {i}.
            </p>
          </div>
        ))}
      </div>
    </main>
  );
}

/**
 * Default — simple frame, vignette effect, scanlines off.
 * Matches the chrome used on /worlds, /play, /generate, etc.
 */
export const Default: Story = {
  args: {
    children: <DemoWorkspace />,
  },
};

/**
 * Title screen — ornate frame with vignette effect.
 * Used on the / (home) page where the giant title is the page identity.
 */
export const TitleScreen: Story = {
  args: {
    frameVariant: "ornate",
    effect: "vignette",
    children: (
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        <h1 className="font-pixel text-5xl text-(--primary) mb-4 tracking-wider">MythxEngine</h1>
        <span className="font-pixel text-[length:var(--typo-body)] text-(--accent)">
          AI Powered RPG
        </span>
      </div>
    ),
  },
};

/**
 * Scanlines on — adds the CRT scanline overlay independent of the
 * `effect` setting. Used on dev/test surfaces where the retro look
 * is dialed up.
 */
export const Scanlines: Story = {
  args: {
    scanlines: true,
    children: <DemoWorkspace label="Scanlines on" />,
  },
};

/**
 * Effects disabled — keeps the universal frame for visual continuity
 * but mutes all CRT effects (vignette, scanlines, etc.). Useful when
 * the workspace itself uses heavy chrome that fights the effects.
 */
export const EffectsOff: Story = {
  args: {
    effectsEnabled: false,
    children: <DemoWorkspace label="Effects off" />,
  },
};

/**
 * Terminal frame — sharp accent border + CRT effect with scanlines.
 * Used by the dev console and image-gen test pages.
 */
export const Terminal: Story = {
  args: {
    frameVariant: "terminal",
    effect: "crt",
    scanlines: true,
    children: <DemoWorkspace label="Terminal" />,
  },
};
