import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  GameSessionLayout,
  SplitLayout,
} from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";

/**
 * GameSessionLayout is a pre-composed wrapper for active game sessions.
 * It combines GameViewport + ScreenFrame with sensible defaults.
 *
 * Use it for:
 * - Solo game sessions (`/solo/[sessionId]`)
 * - Multiplayer sessions (`/world/.../session/...`)
 * - Any active gameplay screen
 */
const meta: Meta<typeof GameSessionLayout> = {
  title: "6 Layouts/GameSessionLayout",
  component: GameSessionLayout,
  parameters: {
    layout: "fullscreen",
  },
  argTypes: {
    preset: {
      control: "select",
      options: ["standard", "widescreen", "retro", "compact"],
    },
    screenEffect: {
      control: "select",
      options: ["none", "scanlines", "vignette", "crt"],
    },
    frameVariant: {
      control: "select",
      options: ["none", "simple", "ornate", "terminal"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof GameSessionLayout>;

/** Demo status rail content */
function MockStatusRail() {
  return (
    <>
      <div className="px-3 py-2 border-b-4 border-[var(--primary)] flex items-center justify-between">
        <span className="font-pixel text-[10px] text-[var(--primary)]">SOLO</span>
        <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">Day 3</span>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-4 pt-2">
        <PixelWindow title="CHARACTER" variant="default">
          <div className="space-y-2">
            <div className="font-pixel text-xs text-[var(--foreground)]">Elara the Swift</div>
            <div className="flex items-center gap-2">
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">HP</span>
              <div className="flex-1 h-2 bg-[var(--foreground-muted)]/20">
                <div className="h-full w-3/4 bg-[var(--success)]" />
              </div>
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">65/80</span>
            </div>
          </div>
        </PixelWindow>
        <PixelWindow title="PARTY" variant="simple">
          <div className="space-y-2 font-pixel text-[10px] text-[var(--foreground-muted)]">
            <div>Theron the Bold</div>
            <div>Grimrok the Wise</div>
          </div>
        </PixelWindow>
        <PixelWindow title="SITUATION" variant="simple">
          <div className="font-pixel text-[10px] text-[var(--foreground-muted)]">
            Exploring the ancient ruins...
          </div>
        </PixelWindow>
      </div>
    </>
  );
}

/** Demo main stage content */
function MockMainStage() {
  return (
    <PixelWindow title="NARRATIVE" variant="default" className="h-full">
      <div className="h-full flex flex-col">
        <div className="flex-1 overflow-y-auto space-y-4 p-2">
          <p className="font-pixel text-xs text-[var(--foreground)]">
            You stand at the entrance of the ancient ruins. Torchlight flickers against weathered stone walls,
            casting dancing shadows across the floor.
          </p>
          <p className="font-pixel text-xs text-[var(--foreground-muted)]">
            The air is thick with the smell of dust and age. Somewhere in the darkness ahead,
            you hear the faint sound of dripping water.
          </p>
        </div>
      </div>
    </PixelWindow>
  );
}

/** Demo command bar */
function MockCommandBar() {
  return (
    <div className="px-2 pb-2">
      <PixelWindow variant="simple">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="What do you do?"
            className="flex-1 px-3 py-2 bg-[var(--background)] border-2 border-[var(--foreground-muted)]/30 font-pixel text-xs text-[var(--foreground)] placeholder:text-[var(--foreground-muted)]"
          />
          <button
            type="button"
            className="px-4 py-2 bg-[var(--primary)] text-[var(--primary-foreground)] font-pixel text-xs"
          >
            Act
          </button>
        </div>
      </PixelWindow>
    </div>
  );
}

/** Demo drawer content */
function MockDrawer() {
  return (
    <div className="w-64 h-full bg-[var(--surface)] border-l-2 border-[var(--foreground-muted)]/30 p-2">
      <div className="font-pixel text-[10px] text-[var(--foreground-muted)] uppercase mb-2">Game Log</div>
      <div className="space-y-2 font-pixel text-[10px] text-[var(--foreground-muted)]">
        <div>You entered the ruins.</div>
        <div>Rolled Perception: 14</div>
        <div>Found a hidden passage.</div>
      </div>
    </div>
  );
}

/**
 * Standard game session layout with all elements.
 * This is the typical setup for solo and multiplayer sessions.
 */
export const Default: Story = {
  args: {
    preset: "standard",
    screenEffect: "scanlines",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <SplitLayout
        statusRail={<MockStatusRail />}
        mainContent={<MockMainStage />}
        commandBar={<MockCommandBar />}
        drawer={<MockDrawer />}
      />
    </GameSessionLayout>
  ),
};

/**
 * Retro style with CRT effect and ornate frame.
 * Great for fantasy-themed games.
 */
export const RetroFantasy: Story = {
  args: {
    preset: "retro",
    screenEffect: "crt",
    frameVariant: "ornate",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <SplitLayout
        statusRail={<MockStatusRail />}
        mainContent={<MockMainStage />}
        commandBar={<MockCommandBar />}
      />
    </GameSessionLayout>
  ),
};

/**
 * Terminal style for sci-fi games.
 */
export const SciFiTerminal: Story = {
  args: {
    preset: "standard",
    screenEffect: "scanlines",
    frameVariant: "terminal",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <SplitLayout
        statusRail={<MockStatusRail />}
        mainContent={<MockMainStage />}
        commandBar={<MockCommandBar />}
        drawer={<MockDrawer />}
      />
    </GameSessionLayout>
  ),
};

/**
 * Compact layout for embedded use.
 */
export const Compact: Story = {
  args: {
    preset: "compact",
    screenEffect: "none",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <SplitLayout
        statusRail={<MockStatusRail />}
        mainContent={<MockMainStage />}
        commandBar={<MockCommandBar />}
      />
    </GameSessionLayout>
  ),
};

/**
 * Without drawer - simpler layout.
 */
export const NoDrawer: Story = {
  args: {
    preset: "standard",
    screenEffect: "scanlines",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <SplitLayout
        statusRail={<MockStatusRail />}
        mainContent={<MockMainStage />}
        commandBar={<MockCommandBar />}
      />
    </GameSessionLayout>
  ),
};

/**
 * Minimal layout - just main content.
 */
export const MinimalContent: Story = {
  args: {
    preset: "standard",
    screenEffect: "vignette",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameSessionLayout {...args}>
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <h1 className="font-pixel text-2xl text-[var(--primary)] mb-4">Game Session</h1>
          <p className="font-pixel text-sm text-[var(--foreground-muted)]">
            Content goes here
          </p>
        </div>
      </div>
    </GameSessionLayout>
  ),
};
