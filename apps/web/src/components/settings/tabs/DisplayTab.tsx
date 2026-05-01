"use client";

import * as React from "react";
import type { ThemePresetId } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import { Select } from "@/components/ui/select";
import { PixelCheckbox } from "@/components/ui/pixel-checkbox";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow, SettingsGroup } from "../SettingsRow";
import { useFontScale } from "@/hooks/useFontScale";
import type { FontScale } from "@/lib/typography";

/**
 * Theme options mapped to preset IDs
 */
export const THEME_OPTIONS: Array<{ id: ThemePresetId; label: string }> = [
  { id: "kingdom-quest", label: "Fantasy" },
  { id: "neon-terminal", label: "Sci-Fi" },
  { id: "shadow-realm", label: "Horror" },
  { id: "alpha-complex", label: "Paranoia" },
  { id: "deep-dungeon", label: "Dungeon" },
];

/**
 * Display settings configuration
 */
export interface DisplaySettings {
  /** Active theme preset ID */
  theme: ThemePresetId;
  /** Viewport size preset */
  viewport: "standard" | "widescreen" | "retro" | "compact";
  /** Screen effect overlay (can be combined with scanlines) */
  screenEffect: "none" | "vignette" | "crt";
  /** Frame variant style */
  frameVariant: "none" | "simple" | "ornate" | "terminal";
  /** Center viewport on page */
  centerOnPage: boolean;
  /** Enable screen effects */
  effectsEnabled: boolean;
  /** Enable scanlines overlay (independent toggle) */
  scanlinesEnabled: boolean;
}

export interface DisplayTabProps {
  /** Current settings */
  settings: DisplaySettings;
  /** Callback when settings change */
  onChange: (settings: DisplaySettings) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * DisplayTab - Display settings panel
 *
 * Controls for theme, viewport, screen effects, and frame styling.
 *
 * @example
 * ```tsx
 * <DisplayTab
 *   settings={displaySettings}
 *   onChange={setDisplaySettings}
 * />
 * ```
 */
export function DisplayTab({ settings, onChange, className }: DisplayTabProps) {
  const updateSetting = <K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className={cn("space-y-6", className)}>
      {/* Theme Section */}
      <SettingsSection icon="🎨" title="Theme">
        <SettingsRow label="Color theme">
          <Select
            variant="pixel"
            value={settings.theme}
            onChange={(e) => updateSetting("theme", e.target.value as ThemePresetId)}
            className="w-40"
          >
            {THEME_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </Select>
        </SettingsRow>
      </SettingsSection>

      {/* Font Scale Section */}
      <FontScaleSection />

      {/* Viewport Section */}
      <SettingsSection icon="🖥" title="Viewport">
        <SettingsRow label="Size preset">
          <SettingsGroup>
            <Select
              variant="pixel"
              value={settings.viewport}
              onChange={(e) =>
                updateSetting("viewport", e.target.value as DisplaySettings["viewport"])
              }
              className="w-36"
            >
              <option value="standard">Standard</option>
              <option value="widescreen">Widescreen</option>
              <option value="retro">Retro (4:3)</option>
              <option value="compact">Compact</option>
            </Select>
          </SettingsGroup>
        </SettingsRow>
        <SettingsRow>
          <PixelCheckbox
            checked={settings.centerOnPage}
            onChange={(checked) => updateSetting("centerOnPage", checked)}
            label="Center on page"
            size="sm"
          />
        </SettingsRow>
      </SettingsSection>

      {/* Effects Section */}
      <SettingsSection icon="✨" title="Effects">
        <SettingsRow>
          <PixelCheckbox
            checked={settings.effectsEnabled}
            onChange={(checked) => updateSetting("effectsEnabled", checked)}
            label="Enable effects"
            size="sm"
          />
        </SettingsRow>
        <SettingsRow>
          <PixelCheckbox
            checked={settings.scanlinesEnabled}
            onChange={(checked) => updateSetting("scanlinesEnabled", checked)}
            label="Scanlines"
            size="sm"
            disabled={!settings.effectsEnabled}
          />
        </SettingsRow>
        <SettingsRow label="Additional effect">
          <Select
            variant="pixel"
            value={settings.screenEffect}
            onChange={(e) =>
              updateSetting("screenEffect", e.target.value as DisplaySettings["screenEffect"])
            }
            className="w-32"
            disabled={!settings.effectsEnabled}
          >
            <option value="none">None</option>
            <option value="vignette">Vignette</option>
            <option value="crt">CRT</option>
          </Select>
        </SettingsRow>
      </SettingsSection>

      {/* Frame Section */}
      <SettingsSection icon="🖼" title="Frame">
        <SettingsRow label="Frame style">
          <Select
            variant="pixel"
            value={settings.frameVariant}
            onChange={(e) =>
              updateSetting("frameVariant", e.target.value as DisplaySettings["frameVariant"])
            }
            className="w-36"
          >
            <option value="none">None</option>
            <option value="simple">Simple</option>
            <option value="ornate">Ornate</option>
            <option value="terminal">Terminal</option>
          </Select>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}

/**
 * Default display settings
 */
const SCALE_OPTIONS: Array<{ id: FontScale; label: string }> = [
  { id: "sm", label: "S" },
  { id: "md", label: "M" },
  { id: "lg", label: "L" },
];

function FontScaleSection() {
  const { scale, setScale } = useFontScale();

  return (
    <SettingsSection icon="🔤" title="Font Size">
      <SettingsRow label="Text scale">
        <div className="flex gap-1">
          {SCALE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScale(opt.id)}
              className={cn(
                "w-8 h-8 border-2 rounded-none font-pixel",
                typo.label,
                scale === opt.id
                  ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10"
                  : "border-[var(--foreground-muted)]/30 text-[var(--foreground-muted)] hover:border-[var(--foreground)] hover:text-[var(--foreground)]"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}

export const defaultDisplaySettings: DisplaySettings = {
  theme: "shadow-realm",
  viewport: "standard",
  screenEffect: "none",
  frameVariant: "simple",
  centerOnPage: true,
  effectsEnabled: true,
  scanlinesEnabled: true,
};
