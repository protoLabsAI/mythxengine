import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";

/**
 * ThemeSelector allows users to switch between genre themes.
 *
 * Note: The actual ThemeSelector requires ThemeProvider context.
 * This story demonstrates the component appearance using a simulated version.
 */
const meta: Meta = {
  title: "2 Foundation/Theme/ThemeSelector",
  parameters: {
    layout: "centered",
  },
};

export default meta;
type Story = StoryObj;

/**
 * Theme display info
 */
const themes = [
  { id: "fantasy", displayName: "Fantasy", genre: "fantasy", icon: "⚔️" },
  { id: "scifi", displayName: "Sci-Fi", genre: "scifi", icon: "🤖" },
  { id: "paranoia", displayName: "Paranoia", genre: "paranoia", icon: "👁️" },
  { id: "horror", displayName: "Horror", genre: "horror", icon: "💀" },
  { id: "dungeon", displayName: "Dungeon", genre: "dungeon", icon: "🏰" },
];

/**
 * Simulated ThemeSelector - Button variant
 */
const ThemeSelectorButtons = ({
  showIcons = true,
  selectedId = "fantasy",
  onSelect,
}: {
  showIcons?: boolean;
  selectedId?: string;
  onSelect?: (id: string) => void;
}) => {
  return (
    <fieldset className="border-0 p-0 m-0">
      <legend className="sr-only">Theme selection</legend>
      <div className="flex flex-wrap gap-2">
        {themes.map((theme) => (
          <button
            type="button"
            key={theme.id}
            onClick={() => onSelect?.(theme.id)}
            aria-pressed={selectedId === theme.id}
            className={`
              px-4 py-3 min-h-[44px] border-2 text-xs transition-colors
              ${
                selectedId === theme.id
                  ? "bg-purple-600 text-white border-purple-400"
                  : "bg-gray-800 text-gray-200 border-gray-600 hover:border-purple-500"
              }
            `}
            style={{
              boxShadow:
                selectedId === theme.id
                  ? "2px 2px 0 rgba(0,0,0,0.8)"
                  : "inset 2px 2px 0 rgba(0,0,0,0.5)",
            }}
          >
            {showIcons && <span className="mr-2">{theme.icon}</span>}
            {theme.displayName}
          </button>
        ))}
      </div>
    </fieldset>
  );
};

/**
 * Simulated ThemeSelector - Compact dropdown variant
 */
const ThemeSelectorCompact = ({
  showIcons = true,
  selectedId = "fantasy",
  onSelect,
}: {
  showIcons?: boolean;
  selectedId?: string;
  onSelect?: (id: string) => void;
}) => {
  return (
    <select
      value={selectedId}
      onChange={(e) => onSelect?.(e.target.value)}
      aria-label="Select theme"
      className="bg-gray-800 text-gray-200 border-2 border-purple-600 px-4 py-3 min-h-[44px] text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-500"
    >
      {themes.map((theme) => (
        <option key={theme.id} value={theme.id}>
          {showIcons ? `${theme.icon} ` : ""}
          {theme.displayName}
        </option>
      ))}
    </select>
  );
};

/**
 * Simulated ThemeToggle - Cycles through themes
 */
const ThemeToggle = ({
  selectedId = "fantasy",
  onCycle,
}: {
  selectedId?: string;
  onCycle?: () => void;
}) => {
  const theme = themes.find((t) => t.id === selectedId) || themes[0];

  return (
    <button type="button"
      onClick={onCycle}
      aria-label={`Current theme: ${theme.displayName}. Click to cycle themes.`}
      className="min-w-[44px] min-h-[44px] px-3 py-2 border-2 border-purple-600 bg-gray-800 text-gray-200 text-base focus:outline-none focus:ring-2 focus:ring-purple-500"
      style={{ boxShadow: "2px 2px 0 rgba(0,0,0,0.8)" }}
    >
      <span aria-hidden="true">{theme.icon}</span>
    </button>
  );
};

/**
 * Button variant - Default
 */
export const ButtonVariant: Story = {
  render: () => {
    const [selected, setSelected] = useState("fantasy");
    return (
      <div className="space-y-4">
        <ThemeSelectorButtons selectedId={selected} onSelect={setSelected} />
        <div className="text-sm text-gray-400">
          Selected: <span className="text-purple-400">{selected}</span>
        </div>
      </div>
    );
  },
};

/**
 * Button variant - Without icons
 */
export const ButtonsNoIcons: Story = {
  render: () => {
    const [selected, setSelected] = useState("fantasy");
    return (
      <ThemeSelectorButtons
        selectedId={selected}
        onSelect={setSelected}
        showIcons={false}
      />
    );
  },
};

/**
 * Compact dropdown variant
 */
export const CompactDropdown: Story = {
  render: () => {
    const [selected, setSelected] = useState("fantasy");
    return (
      <div className="space-y-4">
        <ThemeSelectorCompact selectedId={selected} onSelect={setSelected} />
        <div className="text-sm text-gray-400">
          Selected: <span className="text-purple-400">{selected}</span>
        </div>
      </div>
    );
  },
};

/**
 * Compact dropdown - Without icons
 */
export const CompactNoIcons: Story = {
  render: () => {
    const [selected, setSelected] = useState("scifi");
    return (
      <ThemeSelectorCompact
        selectedId={selected}
        onSelect={setSelected}
        showIcons={false}
      />
    );
  },
};

/**
 * Theme toggle button
 */
export const ToggleButton: Story = {
  render: () => {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const handleCycle = () => {
      setSelectedIndex((prev) => (prev + 1) % themes.length);
    };

    return (
      <div className="space-y-4">
        <ThemeToggle
          selectedId={themes[selectedIndex].id}
          onCycle={handleCycle}
        />
        <div className="text-sm text-gray-400">
          Current: <span className="text-purple-400">{themes[selectedIndex].displayName}</span>
        </div>
      </div>
    );
  },
};

/**
 * All variants comparison
 */
export const AllVariants: Story = {
  render: () => {
    const [selected, setSelected] = useState("fantasy");
    const [toggleIndex, setToggleIndex] = useState(0);

    return (
      <div className="space-y-8">
        <div>
          <div className="text-xs text-gray-500 uppercase mb-2">Button Variant</div>
          <ThemeSelectorButtons selectedId={selected} onSelect={setSelected} />
        </div>

        <div>
          <div className="text-xs text-gray-500 uppercase mb-2">Compact Dropdown</div>
          <ThemeSelectorCompact selectedId={selected} onSelect={setSelected} />
        </div>

        <div>
          <div className="text-xs text-gray-500 uppercase mb-2">Toggle Button</div>
          <ThemeToggle
            selectedId={themes[toggleIndex].id}
            onCycle={() => setToggleIndex((i) => (i + 1) % themes.length)}
          />
        </div>

        <div className="pt-4 border-t border-gray-700">
          <div className="text-sm text-gray-400">
            Selected Theme: <span className="text-purple-400 font-medium">{selected}</span>
          </div>
        </div>
      </div>
    );
  },
};

/**
 * Theme preview cards
 */
export const ThemePreview: Story = {
  render: () => {
    const [selected, setSelected] = useState("fantasy");

    const themeColors: Record<string, { primary: string; accent: string; bg: string }> = {
      fantasy: { primary: "#9333ea", accent: "#c084fc", bg: "#1e1b2e" },
      scifi: { primary: "#06b6d4", accent: "#22d3ee", bg: "#0f172a" },
      paranoia: { primary: "#ef4444", accent: "#f87171", bg: "#1c1917" },
      horror: { primary: "#84cc16", accent: "#a3e635", bg: "#171717" },
      dungeon: { primary: "#f59e0b", accent: "#fbbf24", bg: "#292524" },
    };

    return (
      <div className="space-y-6">
        <ThemeSelectorButtons selectedId={selected} onSelect={setSelected} />

        <div
          className="p-6 rounded-lg border-2 transition-colors"
          style={{
            backgroundColor: themeColors[selected].bg,
            borderColor: themeColors[selected].primary,
          }}
        >
          <h3
            className="text-lg font-medium mb-2"
            style={{ color: themeColors[selected].primary }}
          >
            {themes.find((t) => t.id === selected)?.displayName} Theme Preview
          </h3>
          <p className="text-gray-400 text-sm mb-4">
            This is how content might look in the {selected} theme.
          </p>
          <div className="flex gap-2">
            <button type="button"
              className="px-4 py-2 rounded text-sm font-medium text-white"
              style={{ backgroundColor: themeColors[selected].primary }}
            >
              Primary Button
            </button>
            <button type="button"
              className="px-4 py-2 rounded text-sm font-medium border-2"
              style={{
                borderColor: themeColors[selected].accent,
                color: themeColors[selected].accent,
              }}
            >
              Secondary Button
            </button>
          </div>
        </div>
      </div>
    );
  },
};
