import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  DisplayTab,
  defaultDisplaySettings,
  type DisplaySettings,
} from "@/components/settings";

/**
 * DisplayTab provides controls for theme, viewport, screen effects, and frame styling.
 * This is one of the tabs in the Settings overlay.
 */
const meta: Meta<typeof DisplayTab> = {
  title: "5 Forms/DisplaySettings",
  component: DisplayTab,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof DisplayTab>;

/**
 * Default display settings
 */
export const Default: Story = {
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>(defaultDisplaySettings);
    return <DisplayTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Sci-Fi theme with scanlines and terminal frame
 */
export const SciFiTheme: Story = {
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>({
      ...defaultDisplaySettings,
      theme: "neon-terminal",
      frameVariant: "terminal",
      scanlinesEnabled: true,
    });
    return <DisplayTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Horror theme with vignette
 */
export const HorrorTheme: Story = {
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>({
      ...defaultDisplaySettings,
      theme: "shadow-realm",
      screenEffect: "vignette",
      frameVariant: "ornate",
      scanlinesEnabled: false,
    });
    return <DisplayTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Effects disabled
 */
export const EffectsDisabled: Story = {
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>({
      ...defaultDisplaySettings,
      effectsEnabled: false,
      screenEffect: "none",
      scanlinesEnabled: false,
    });
    return <DisplayTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Retro viewport with CRT effect and scanlines
 */
export const RetroMode: Story = {
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>({
      ...defaultDisplaySettings,
      viewport: "retro",
      screenEffect: "crt",
      scanlinesEnabled: true,
      centerOnPage: true,
    });
    return <DisplayTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Interactive with state display
 */
export const Interactive: Story = {
  decorators: [
    (Story) => (
      <div className="w-[450px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [settings, setSettings] = useState<DisplaySettings>(defaultDisplaySettings);

    return (
      <div className="space-y-4">
        <DisplayTab settings={settings} onChange={setSettings} />

        <div className="border-t-2 border-[var(--foreground-muted)]/30 pt-4 mt-4">
          <div className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
            CURRENT VALUES
          </div>
          <pre className="text-xs text-[var(--foreground)] bg-[var(--background)] p-2 overflow-auto">
            {JSON.stringify(settings, null, 2)}
          </pre>
        </div>
      </div>
    );
  },
};
