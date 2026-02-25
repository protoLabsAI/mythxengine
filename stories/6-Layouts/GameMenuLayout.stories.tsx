import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { GameMenuLayout } from "@/components/layouts";
import { PixelWindow } from "@/components/fantasy";
import { GameMenu, type MenuOption } from "@/components/menu";

/**
 * GameMenuLayout is a pre-composed wrapper for menu and navigation screens.
 * It combines GameViewport + ScreenFrame with sensible defaults for menus.
 *
 * Use it for:
 * - Home/title screen
 * - Dashboard/status screen
 * - Play hub/lobby
 * - World browser
 * - Character creation wizards
 */
const meta: Meta<typeof GameMenuLayout> = {
  title: "6 Layouts/GameMenuLayout",
  component: GameMenuLayout,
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
type Story = StoryObj<typeof GameMenuLayout>;

/** Mock menu options */
const mockMenuOptions: MenuOption[] = [
  { id: "play", label: "PLAY", description: "Continue your adventure", href: "#" },
  { id: "worlds", label: "WORLDS", description: "Browse world packs", href: "#" },
  { id: "generate", label: "GENERATE", description: "Create a new world", href: "#" },
];

/**
 * Title Screen - The main landing page with ornate frame and vignette.
 */
export const TitleScreen: Story = {
  args: {
    preset: "standard",
    screenEffect: "vignette",
    frameVariant: "ornate",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        <div className="text-center mb-12">
          <h1 className="font-pixel text-5xl text-[var(--primary)] mb-2 tracking-wider">
            MythxEngine
          </h1>
          <div className="flex items-center justify-center gap-2">
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
            <span className="font-pixel text-xs text-[var(--accent)]">AI TABLETOP RPG</span>
            <span className="block h-[2px] w-16 bg-[var(--accent)]" />
          </div>
        </div>
        <div className="w-full max-w-sm">
          <GameMenu options={mockMenuOptions} />
        </div>
        <p className="font-pixel text-[10px] text-[var(--foreground-muted)] mt-12 absolute bottom-6 right-6">
          v0.1.0
        </p>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * Status/Dashboard Screen with PixelWindow panels.
 */
export const StatusScreen: Story = {
  args: {
    preset: "standard",
    screenEffect: "vignette",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="h-full flex flex-col overflow-hidden">
        <header className="px-4 py-3 flex items-center gap-3 border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <span className="font-pixel text-sm text-[var(--primary)]">STATUS</span>
        </header>
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-4 h-full">
            <div className="space-y-4">
              <PixelWindow title="ADVENTURER STATS" variant="default">
                <div className="grid grid-cols-2 gap-4">
                  <div className="text-center">
                    <div className="font-pixel text-2xl text-[var(--foreground)]">5</div>
                    <div className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                      Sessions
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="font-pixel text-2xl text-[var(--foreground)]">3</div>
                    <div className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                      Worlds
                    </div>
                  </div>
                </div>
              </PixelWindow>
              <PixelWindow title="QUICK ACTIONS" variant="simple">
                <div className="space-y-2">
                  <button
                    type="button"
                    className="w-full text-left px-3 py-2 border border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 font-pixel text-xs text-[var(--foreground)]"
                  >
                    Continue Last Session
                  </button>
                  <button
                    type="button"
                    className="w-full text-left px-3 py-2 border border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 font-pixel text-xs text-[var(--foreground)]"
                  >
                    New Solo Adventure
                  </button>
                </div>
              </PixelWindow>
            </div>
            <div className="space-y-4">
              <PixelWindow title="RECENT ADVENTURES" variant="default">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 p-2 border border-[var(--foreground-muted)]/20">
                    <div className="w-2 h-2 bg-[var(--success)]" />
                    <span className="font-pixel text-[10px] text-[var(--foreground)]">
                      Dragon's Lair
                    </span>
                  </div>
                  <div className="flex items-center gap-2 p-2 border border-[var(--foreground-muted)]/20">
                    <div className="w-2 h-2 bg-[var(--warning)]" />
                    <span className="font-pixel text-[10px] text-[var(--foreground)]">
                      Misty Mountains
                    </span>
                  </div>
                </div>
              </PixelWindow>
              <PixelWindow title="MY WORLDS" variant="simple">
                <div className="space-y-2">
                  <div className="p-2 border border-[var(--foreground-muted)]/20">
                    <span className="font-pixel text-[10px] text-[var(--foreground)]">
                      Dark Fantasy Realm
                    </span>
                  </div>
                  <div className="p-2 border border-[var(--foreground-muted)]/20">
                    <span className="font-pixel text-[10px] text-[var(--foreground)]">
                      Cyberpunk City
                    </span>
                  </div>
                </div>
              </PixelWindow>
            </div>
          </div>
        </div>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * Multiplayer Lobby Screen.
 */
export const MultiplayerLobby: Story = {
  args: {
    preset: "standard",
    screenEffect: "none",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="h-full flex flex-col overflow-hidden">
        <header className="px-4 py-3 flex items-center gap-3 border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <span className="font-pixel text-sm text-[var(--primary)]">MULTIPLAYER LOBBY</span>
        </header>
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <PixelWindow title="QUICK JOIN" variant="default">
            <div className="flex items-center gap-4">
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                Enter code:
              </span>
              <input
                type="text"
                placeholder="XXXX-XXXX"
                className="flex-1 px-3 py-2 bg-[var(--background)] border-2 border-[var(--foreground-muted)]/30 font-pixel text-xs text-[var(--foreground)] uppercase tracking-widest"
              />
              <button
                type="button"
                className="px-4 py-2 bg-[var(--primary)] text-[var(--primary-foreground)] font-pixel text-xs"
              >
                Join
              </button>
            </div>
          </PixelWindow>
          <div className="grid grid-cols-3 gap-4">
            <button
              type="button"
              className="p-4 border-2 border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 text-center bg-[var(--surface)]"
            >
              <div className="font-pixel text-xs text-[var(--foreground)] mb-1">Solo Adventure</div>
              <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">Play alone</div>
            </button>
            <button
              type="button"
              className="p-4 border-2 border-[var(--foreground-muted)]/30 hover:border-[var(--accent)]/50 text-center bg-[var(--surface)]"
            >
              <div className="font-pixel text-xs text-[var(--foreground)] mb-1">Create World</div>
              <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                Generate new
              </div>
            </button>
            <button
              type="button"
              className="p-4 border-2 border-[var(--foreground-muted)]/30 hover:border-[var(--secondary)]/50 text-center bg-[var(--surface)]"
            >
              <div className="font-pixel text-xs text-[var(--foreground)] mb-1">Browse Worlds</div>
              <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                Explore packs
              </div>
            </button>
          </div>
          <PixelWindow title="AVAILABLE GAMES" variant="simple">
            <div className="space-y-2">
              <div className="flex items-center gap-3 p-3 border border-[var(--foreground-muted)]/20 hover:border-[var(--primary)]/50">
                <div className="w-2 h-2 bg-[var(--success)]" />
                <div className="flex-1">
                  <div className="font-pixel text-xs text-[var(--foreground)]">
                    Dragon's Lair Campaign
                  </div>
                  <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                    Fantasy World
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-pixel text-[10px] text-[var(--foreground)]">2/4</div>
                  <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                    players
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 border border-[var(--foreground-muted)]/20 hover:border-[var(--primary)]/50">
                <div className="w-2 h-2 bg-[var(--success)]" />
                <div className="flex-1">
                  <div className="font-pixel text-xs text-[var(--foreground)]">Neon Nights</div>
                  <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                    Cyberpunk
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-pixel text-[10px] text-[var(--foreground)]">3/6</div>
                  <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                    players
                  </div>
                </div>
              </div>
            </div>
          </PixelWindow>
        </div>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * World Forge / Generation Screen.
 */
export const WorldForge: Story = {
  args: {
    preset: "standard",
    screenEffect: "vignette",
    frameVariant: "ornate",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="h-full flex flex-col overflow-hidden">
        <header className="px-4 py-3 flex items-center gap-3 border-b-4 border-[var(--accent)] bg-[var(--surface)]">
          <span className="font-pixel text-sm text-[var(--accent)]">WORLD FORGE</span>
        </header>
        <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center">
          <div className="w-full max-w-xl">
            <div className="text-center mb-8">
              <h1 className="font-pixel text-2xl text-[var(--accent)] mb-2">Create a New World</h1>
              <p className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                Describe your world and the AI will generate everything you need
              </p>
            </div>
            <PixelWindow title="WORLD DESCRIPTION" variant="ornate" className="mb-6">
              <textarea
                placeholder="A dark fantasy realm where..."
                className="w-full h-24 px-3 py-2 bg-[var(--background)] border-2 border-[var(--foreground-muted)]/30 font-pixel text-xs text-[var(--foreground)] placeholder:text-[var(--foreground-muted)] resize-none"
              />
              <button
                type="button"
                className="mt-4 w-full px-4 py-2 bg-[var(--accent)] text-[var(--accent-foreground)] font-pixel text-xs"
              >
                Begin Forging
              </button>
            </PixelWindow>
            <PixelWindow title="QUICK IDEAS" variant="simple">
              <div className="flex flex-wrap gap-2">
                {["Noir Detective", "Cosmic Horror", "Steampunk", "Fantasy Heist"].map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    className="px-3 py-1 border border-[var(--foreground-muted)]/30 hover:border-[var(--accent)]/50 font-pixel text-[10px] text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </PixelWindow>
          </div>
        </div>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * World Map / Selection Screen.
 */
export const WorldMap: Story = {
  args: {
    preset: "standard",
    screenEffect: "none",
    frameVariant: "simple",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="h-full flex flex-col overflow-hidden">
        <header className="px-4 py-3 flex items-center gap-3 border-b-4 border-[var(--primary)] bg-[var(--surface)]">
          <span className="font-pixel text-sm text-[var(--primary)]">WORLD MAP</span>
        </header>
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          <PixelWindow title="WORLD FORGE" variant="default">
            <div className="flex items-center gap-4">
              <span className="font-pixel text-[10px] text-[var(--foreground-muted)]">
                Generate a unique world pack
              </span>
              <button
                type="button"
                className="px-4 py-2 bg-[var(--primary)] text-[var(--primary-foreground)] font-pixel text-xs"
              >
                Generate World
              </button>
            </div>
          </PixelWindow>
          <div className="flex gap-2">
            {["ALL", "FANTASY", "SCI-FI", "HORROR"].map((filter) => (
              <button
                key={filter}
                type="button"
                className="px-3 py-1 border border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 font-pixel text-[10px] text-[var(--foreground-muted)]"
              >
                {filter}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[
              { name: "Dragon's Lair", genre: "Fantasy", sessions: 5 },
              { name: "Neon Nights", genre: "Cyberpunk", sessions: 3 },
              { name: "Haunted Manor", genre: "Horror", sessions: 2 },
              { name: "Star Wanderer", genre: "Sci-Fi", sessions: 1 },
              { name: "Wild West", genre: "Western", sessions: 0 },
              { name: "Noir City", genre: "Mystery", sessions: 4 },
            ].map((world) => (
              <button
                key={world.name}
                type="button"
                className="p-4 border-2 border-[var(--foreground-muted)]/30 hover:border-[var(--primary)]/50 text-left bg-[var(--surface)]"
              >
                <div className="font-pixel text-xs text-[var(--foreground)] mb-1">{world.name}</div>
                <div className="font-pixel text-[8px] text-[var(--foreground-muted)] mb-2">
                  {world.genre}
                </div>
                <div className="font-pixel text-[8px] text-[var(--foreground-muted)]">
                  {world.sessions} sessions
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * Retro 4:3 style with CRT effect.
 */
export const RetroStyle: Story = {
  args: {
    preset: "retro",
    screenEffect: "crt",
    frameVariant: "ornate",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        <h1 className="font-pixel text-4xl text-[var(--primary)] mb-8">RETRO STYLE</h1>
        <p className="font-pixel text-sm text-[var(--foreground-muted)] text-center max-w-md">
          This demonstrates the 4:3 aspect ratio with CRT effects for an authentic retro experience.
        </p>
      </div>
    </GameMenuLayout>
  ),
};

/**
 * Terminal style for sci-fi themes.
 */
export const TerminalStyle: Story = {
  args: {
    preset: "standard",
    screenEffect: "scanlines",
    frameVariant: "terminal",
  },
  render: (args) => (
    <GameMenuLayout {...args}>
      <div className="flex-1 flex flex-col items-center justify-center p-8">
        <h1 className="font-pixel text-4xl text-[var(--accent)] mb-8">TERMINAL ACCESS</h1>
        <p className="font-pixel text-sm text-[var(--foreground-muted)] text-center max-w-md">
          Sci-fi terminal style with neon glow and scanlines.
        </p>
      </div>
    </GameMenuLayout>
  ),
};
