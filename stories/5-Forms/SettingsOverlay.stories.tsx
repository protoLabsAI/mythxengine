import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  SettingsOverlay,
  defaultSettings,
  type SettingsState,
} from "@/components/settings";
import { Button } from "@/components/ui/button";

/**
 * SettingsOverlay is the main settings modal with tabbed navigation.
 * Contains Display, Audio, Session, and AI Config tabs.
 */
const meta: Meta<typeof SettingsOverlay> = {
  title: "5 Forms/SettingsOverlay",
  component: SettingsOverlay,
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;
type Story = StoryObj<typeof SettingsOverlay>;

/**
 * Default settings overlay with Display tab active
 */
export const Default: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="display"
        />
      </div>
    );
  },
};

/**
 * Settings overlay with Audio tab initially active
 */
export const AudioTab: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="audio"
          audioAvailable={false}
        />
      </div>
    );
  },
};

/**
 * Settings overlay with Audio available
 */
export const AudioAvailable: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="audio"
          audioAvailable={true}
        />
      </div>
    );
  },
};

/**
 * Settings overlay with Session tab initially active
 */
export const SessionTab: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="session"
          sessionInfo={{
            id: "sess_abc123",
            name: "Dragon's Lair Campaign",
            worldName: "Forgotten Realms",
            lastActivity: new Date().toISOString(),
            characterCount: 4,
            noteCount: 12,
          }}
          onClearData={() => alert("Clear data clicked")}
          onExportData={() => alert("Export data clicked")}
          onResetDefaults={() => alert("Reset defaults clicked")}
        />
      </div>
    );
  },
};

/**
 * Settings overlay with Session tab but no active session
 */
export const SessionTabEmpty: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="session"
          onClearData={() => {}}
          onExportData={() => {}}
          onResetDefaults={() => alert("Reset defaults clicked")}
        />
      </div>
    );
  },
};

/**
 * Settings overlay with AI Config tab initially active
 */
export const AIConfigTab: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
          initialTab="ai"
          aiModels={[
            { id: "gpt-4", name: "GPT-4", description: "Most capable model" },
            { id: "gpt-3.5", name: "GPT-3.5 Turbo", description: "Fast and efficient" },
            { id: "claude-3", name: "Claude 3 Opus", description: "Balanced performance" },
            { id: "llama", name: "Llama 3", description: "Open source local model" },
          ]}
        />
      </div>
    );
  },
};

/**
 * Settings with custom initial values
 */
export const CustomSettings: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>({
      display: {
        theme: "neon-terminal",
        viewport: "widescreen",
        screenEffect: "crt",
        frameVariant: "terminal",
        centerOnPage: false,
        effectsEnabled: true,
        scanlinesEnabled: true,
      },
      audio: {
        masterVolume: 60,
        soundVolume: 80,
        musicVolume: 30,
        muted: false,
      },
      ai: {
        model: "claude-3",
        temperature: 0.9,
        maxTokens: 4000,
        agentMode: "auto",
      },
    });

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <Button onClick={() => setOpen(true)} pixelFont>
          Open Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
        />
      </div>
    );
  },
};

/**
 * Full integration example
 */
export const FullIntegration: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);
    const [savedMessage, setSavedMessage] = useState("");

    const handleSave = (newSettings: SettingsState) => {
      setSettings(newSettings);
      setSavedMessage("Settings saved!");
      setTimeout(() => setSavedMessage(""), 2000);
    };

    return (
      <div className="min-h-screen bg-[var(--background)] p-8">
        <div className="max-w-md mx-auto space-y-4">
          <h1 className="font-pixel text-lg text-[var(--foreground)]">
            GAME TITLE
          </h1>

          <div className="flex gap-2">
            <Button variant="pixel" onClick={() => {}} pixelFont>
              New Game
            </Button>
            <Button variant="pixel" onClick={() => {}} pixelFont>
              Load Game
            </Button>
            <Button variant="secondary" onClick={() => setOpen(true)} pixelFont>
              Settings
            </Button>
          </div>

          {savedMessage && (
            <div className="text-sm text-[var(--primary)] font-pixel">
              {savedMessage}
            </div>
          )}

          <div className="mt-8 p-4 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
            <h2 className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
              Current Settings
            </h2>
            <pre className="text-xs text-[var(--foreground)] overflow-auto">
              {JSON.stringify(settings, null, 2)}
            </pre>
          </div>
        </div>

        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={handleSave}
          sessionInfo={{
            id: "demo-session",
            name: "Demo Session",
            lastActivity: new Date().toISOString(),
          }}
          onClearData={() => alert("Clear")}
          onExportData={() => {
            const blob = new Blob([JSON.stringify(settings, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "settings.json";
            a.click();
          }}
          onResetDefaults={() => setSettings(defaultSettings)}
        />
      </div>
    );
  },
};

/**
 * Mobile responsive view
 */
export const Mobile: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  render: () => {
    const [open, setOpen] = useState(true);
    const [settings, setSettings] = useState<SettingsState>(defaultSettings);

    return (
      <div className="min-h-screen bg-[var(--background)] p-4">
        <Button onClick={() => setOpen(true)} pixelFont size="sm">
          Settings
        </Button>
        <SettingsOverlay
          open={open}
          onClose={() => setOpen(false)}
          settings={settings}
          onSave={setSettings}
        />
      </div>
    );
  },
};
