import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SettingsProvider } from "@/contexts/SettingsContext";
import {
  SettingsHotkeyProvider,
  useSettingsHotkey,
} from "@/components/settings";
import { Button } from "@/components/ui/button";

/**
 * SettingsHotkeyProvider enables global keyboard shortcuts for opening settings.
 *
 * **Default Hotkey:** `Cmd+,` (Mac) / `Ctrl+,` (Windows)
 *
 * **Role-based Access:**
 * - Admin users see all tabs including AI Config
 * - Non-admin users see Display, Audio, and Session tabs only
 */
const meta: Meta<typeof SettingsHotkeyProvider> = {
  title: "5 Forms/SettingsHotkey",
  component: SettingsHotkeyProvider,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <SettingsProvider>
        <Story />
      </SettingsProvider>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SettingsHotkeyProvider>;

/**
 * Demo component that shows hotkey usage
 */
function HotkeyDemo() {
  const { openSettings, isOpen } = useSettingsHotkey();

  return (
    <div className="min-h-screen bg-[var(--background)] p-8">
      <div className="max-w-md mx-auto space-y-6">
        <div className="text-center space-y-2">
          <h1 className="font-pixel text-lg text-[var(--foreground)]">
            SETTINGS HOTKEY DEMO
          </h1>
          <p className="text-sm text-[var(--foreground-muted)]">
            Press <kbd className="px-2 py-1 bg-[var(--surface)] border border-[var(--foreground-muted)]/30 rounded text-xs font-mono">
              Cmd+,
            </kbd> (Mac) or <kbd className="px-2 py-1 bg-[var(--surface)] border border-[var(--foreground-muted)]/30 rounded text-xs font-mono">
              Ctrl+,
            </kbd> (Windows) to open settings
          </p>
        </div>

        <div className="flex justify-center gap-4">
          <Button
            variant="pixel"
            onClick={() => openSettings("display")}
            pixelFont
          >
            Display Settings
          </Button>
          <Button
            variant="pixel"
            onClick={() => openSettings("audio")}
            pixelFont
          >
            Audio Settings
          </Button>
        </div>

        <div className="text-center">
          <span className="text-xs text-[var(--foreground-muted)] font-pixel">
            Status: {isOpen ? "OPEN" : "CLOSED"}
          </span>
        </div>

        <div className="p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <h2 className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
            ROLE-BASED ACCESS
          </h2>
          <ul className="text-xs text-[var(--foreground)] space-y-1">
            <li>• Admin users: All tabs visible (Display, Audio, Session, AI Config)</li>
            <li>• Non-admin users: AI Config tab is hidden</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * Default demo - shows hotkey functionality
 * Try pressing Cmd+, or Ctrl+, to open settings!
 */
export const Default: Story = {
  render: () => (
    <SettingsHotkeyProvider>
      <HotkeyDemo />
    </SettingsHotkeyProvider>
  ),
};

/**
 * With session info - shows session tab data
 */
export const WithSessionInfo: Story = {
  render: () => (
    <SettingsHotkeyProvider
      sessionInfo={{
        id: "sess_demo123",
        name: "Adventure Campaign",
        worldName: "Mystical Realms",
        lastActivity: new Date().toISOString(),
        characterCount: 4,
        noteCount: 23,
      }}
      onClearData={() => alert("Clear data")}
      onExportData={() => alert("Export data")}
      onResetDefaults={() => alert("Reset defaults")}
    >
      <HotkeyDemo />
    </SettingsHotkeyProvider>
  ),
};

/**
 * With AI models - shows model selector in AI Config tab
 */
export const WithAIModels: Story = {
  render: () => (
    <SettingsHotkeyProvider
      aiModels={[
        { id: "gpt-4", name: "GPT-4", description: "Most capable model" },
        { id: "gpt-3.5", name: "GPT-3.5 Turbo", description: "Fast and efficient" },
        { id: "claude-3", name: "Claude 3 Opus", description: "Balanced performance" },
      ]}
    >
      <HotkeyDemo />
    </SettingsHotkeyProvider>
  ),
};

/**
 * Custom hotkey - uses Cmd+S / Ctrl+S instead
 */
export const CustomHotkey: Story = {
  render: () => {
    function CustomDemo() {
      const { openSettings, isOpen } = useSettingsHotkey();

      return (
        <div className="min-h-screen bg-[var(--background)] p-8">
          <div className="max-w-md mx-auto space-y-6">
            <div className="text-center space-y-2">
              <h1 className="font-pixel text-lg text-[var(--foreground)]">
                CUSTOM HOTKEY DEMO
              </h1>
              <p className="text-sm text-[var(--foreground-muted)]">
                Press <kbd className="px-2 py-1 bg-[var(--surface)] border border-[var(--foreground-muted)]/30 rounded text-xs font-mono">
                  Ctrl+Shift+S
                </kbd> to open settings
              </p>
            </div>

            <div className="flex justify-center">
              <Button
                variant="pixel"
                onClick={() => openSettings()}
                pixelFont
              >
                Open Settings
              </Button>
            </div>

            <div className="text-center">
              <span className="text-xs text-[var(--foreground-muted)] font-pixel">
                Status: {isOpen ? "OPEN" : "CLOSED"}
              </span>
            </div>
          </div>
        </div>
      );
    }

    return (
      <SettingsHotkeyProvider hotkey={{ key: "s", ctrl: true, shift: true }}>
        <CustomDemo />
      </SettingsHotkeyProvider>
    );
  },
};

/**
 * Full integration example - game-like menu
 */
export const GameMenuIntegration: Story = {
  render: () => {
    function GameMenu() {
      const { openSettings } = useSettingsHotkey();

      return (
        <div className="min-h-screen bg-[var(--background)] flex items-center justify-center">
          <div className="text-center space-y-8">
            <h1 className="font-pixel text-2xl text-[var(--primary)]">
              MYTHIC QUEST
            </h1>

            <div className="space-y-3">
              <Button
                variant="pixel"
                className="w-48"
                onClick={() => {}}
                pixelFont
              >
                New Game
              </Button>
              <Button
                variant="pixel"
                className="w-48"
                onClick={() => {}}
                pixelFont
              >
                Continue
              </Button>
              <Button
                variant="pixel"
                className="w-48"
                onClick={() => openSettings()}
                pixelFont
              >
                Settings
              </Button>
              <Button
                variant="secondary"
                className="w-48"
                onClick={() => {}}
                pixelFont
              >
                Quit
              </Button>
            </div>

            <p className="text-xs text-[var(--foreground-muted)]">
              Tip: Press Cmd+, to quickly access settings
            </p>
          </div>
        </div>
      );
    }

    return (
      <SettingsHotkeyProvider
        sessionInfo={{
          id: "last-save",
          name: "Chapter 3: The Dark Forest",
          worldName: "Eldoria",
          lastActivity: new Date(Date.now() - 3600000).toISOString(),
        }}
        aiModels={[
          { id: "gpt-4", name: "GPT-4" },
          { id: "claude-3", name: "Claude 3" },
        ]}
      >
        <GameMenu />
      </SettingsHotkeyProvider>
    );
  },
};
