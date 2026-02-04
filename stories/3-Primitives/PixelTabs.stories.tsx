import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { PixelTabs, PixelTabPanel } from "@/components/ui/pixel-tabs";

/**
 * PixelTabs provides pixel-perfect tabbed navigation with keyboard support.
 * Supports icons, disabled states, and full ARIA accessibility.
 */
const meta: Meta<typeof PixelTabs> = {
  title: "3 Primitives/PixelTabs",
  component: PixelTabs,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    pixelFont: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof PixelTabs>;

/**
 * Default tabs with 4 options
 */
export const Default: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("display");

    return (
      <div>
        <PixelTabs
          tabs={[
            { id: "display", label: "Display" },
            { id: "audio", label: "Audio" },
            { id: "controls", label: "Controls" },
            { id: "network", label: "Network" },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
        <div className="mt-4 p-3 bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30">
          <PixelTabPanel id="display" activeTab={activeTab}>
            <p className="text-sm text-[var(--foreground)]">Display settings content</p>
          </PixelTabPanel>
          <PixelTabPanel id="audio" activeTab={activeTab}>
            <p className="text-sm text-[var(--foreground)]">Audio settings content</p>
          </PixelTabPanel>
          <PixelTabPanel id="controls" activeTab={activeTab}>
            <p className="text-sm text-[var(--foreground)]">Control settings content</p>
          </PixelTabPanel>
          <PixelTabPanel id="network" activeTab={activeTab}>
            <p className="text-sm text-[var(--foreground)]">Network settings content</p>
          </PixelTabPanel>
        </div>
      </div>
    );
  },
};

/**
 * Two tabs (minimal)
 */
export const TwoTabs: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("local");

    return (
      <PixelTabs
        tabs={[
          { id: "local", label: "Local" },
          { id: "online", label: "Online" },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
    );
  },
};

/**
 * Tabs with icons
 */
export const WithIcons: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("display");

    return (
      <PixelTabs
        tabs={[
          { id: "display", label: "DISPLAY", icon: "🎨" },
          { id: "audio", label: "AUDIO", icon: "🔊" },
          { id: "session", label: "SESSION", icon: "💾" },
          { id: "ai", label: "AI CONFIG", icon: "🤖" },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pixelFont
      />
    );
  },
};

/**
 * Tabs with one disabled
 */
export const WithDisabled: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("available");

    return (
      <div>
        <PixelTabs
          tabs={[
            { id: "available", label: "Available" },
            { id: "locked", label: "Locked (DLC)", disabled: true },
            { id: "settings", label: "Settings" },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
        <p className="mt-2 text-xs text-[var(--foreground-muted)]">
          The &quot;Locked&quot; tab is disabled
        </p>
      </div>
    );
  },
};

/**
 * Interactive with state display
 */
export const Interactive: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("tab1");

    return (
      <div className="space-y-4">
        <PixelTabs
          tabs={[
            { id: "tab1", label: "First" },
            { id: "tab2", label: "Second" },
            { id: "tab3", label: "Third" },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
        <div className="text-sm text-[var(--foreground-muted)]">
          Active tab:{" "}
          <span className="text-[var(--foreground)] font-mono">{activeTab}</span>
        </div>
        <p className="text-xs text-[var(--foreground-muted)]">
          Try using Arrow keys to navigate, Enter to select
        </p>
      </div>
    );
  },
};

/**
 * Pixel font styling
 */
export const PixelFont: Story = {
  render: () => {
    const [activeTab, setActiveTab] = useState("new");

    return (
      <PixelTabs
        tabs={[
          { id: "new", label: "NEW GAME" },
          { id: "load", label: "LOAD GAME" },
          { id: "options", label: "OPTIONS" },
        ]}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        pixelFont
      />
    );
  },
};

/**
 * Game menu tabs
 */
export const GameMenu: Story = {
  decorators: [
    (Story) => (
      <div className="w-[500px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [activeTab, setActiveTab] = useState("inventory");

    return (
      <div>
        <div className="font-pixel text-sm text-center text-[var(--foreground)] mb-4">
          GAME MENU
        </div>
        <PixelTabs
          tabs={[
            { id: "inventory", label: "INVENTORY", icon: "🎒" },
            { id: "skills", label: "SKILLS", icon: "⚔️" },
            { id: "map", label: "MAP", icon: "🗺️" },
            { id: "journal", label: "JOURNAL", icon: "📖" },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          pixelFont
        />
        <div className="mt-4 p-4 min-h-[100px]">
          <PixelTabPanel id="inventory" activeTab={activeTab}>
            <div className="text-[var(--foreground)]">
              <p className="font-pixel text-xs mb-2">ITEMS</p>
              <p className="text-sm text-[var(--foreground-muted)]">
                Your inventory is empty.
              </p>
            </div>
          </PixelTabPanel>
          <PixelTabPanel id="skills" activeTab={activeTab}>
            <div className="text-[var(--foreground)]">
              <p className="font-pixel text-xs mb-2">ABILITIES</p>
              <p className="text-sm text-[var(--foreground-muted)]">
                No skills learned yet.
              </p>
            </div>
          </PixelTabPanel>
          <PixelTabPanel id="map" activeTab={activeTab}>
            <div className="text-[var(--foreground)]">
              <p className="font-pixel text-xs mb-2">WORLD MAP</p>
              <p className="text-sm text-[var(--foreground-muted)]">
                Explore to reveal the map.
              </p>
            </div>
          </PixelTabPanel>
          <PixelTabPanel id="journal" activeTab={activeTab}>
            <div className="text-[var(--foreground)]">
              <p className="font-pixel text-xs mb-2">QUEST LOG</p>
              <p className="text-sm text-[var(--foreground-muted)]">
                No active quests.
              </p>
            </div>
          </PixelTabPanel>
        </div>
      </div>
    );
  },
};

/**
 * Many tabs with overflow
 */
export const ManyTabs: Story = {
  decorators: [
    (Story) => (
      <div className="w-[350px] bg-[var(--background)] p-4">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [activeTab, setActiveTab] = useState("tab1");

    return (
      <div>
        <PixelTabs
          tabs={[
            { id: "tab1", label: "General" },
            { id: "tab2", label: "Graphics" },
            { id: "tab3", label: "Audio" },
            { id: "tab4", label: "Controls" },
            { id: "tab5", label: "Network" },
            { id: "tab6", label: "Advanced" },
          ]}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
        <p className="mt-2 text-xs text-[var(--foreground-muted)]">
          Tabs overflow horizontally - scroll to see more
        </p>
      </div>
    );
  },
};
