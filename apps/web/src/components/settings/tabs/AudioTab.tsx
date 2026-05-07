"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { PixelSlider } from "@/components/ui/pixel-slider";
import { PixelCheckbox } from "@/components/ui/pixel-checkbox";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";

/**
 * Audio settings configuration
 */
export interface AudioSettings {
  /** Master volume (0-100) */
  masterVolume: number;
  /** Sound effects volume (0-100) */
  soundVolume: number;
  /** Music volume (0-100) */
  musicVolume: number;
  /** Master mute toggle */
  muted: boolean;
}

export interface AudioTabProps {
  /** Current settings */
  settings: AudioSettings;
  /** Callback when settings change */
  onChange: (settings: AudioSettings) => void;
  /** Whether audio is available/supported */
  audioAvailable?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * AudioTab - Audio settings panel (placeholder for future implementation)
 *
 * Controls for sound and music volume levels.
 *
 * @example
 * ```tsx
 * <AudioTab
 *   settings={audioSettings}
 *   onChange={setAudioSettings}
 * />
 * ```
 */
export function AudioTab({ settings, onChange, audioAvailable = false, className }: AudioTabProps) {
  const updateSetting = <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  if (!audioAvailable) {
    return (
      <div className={cn("space-y-6", className)}>
        <SettingsSection icon="🔊" title="Audio">
          <div className="py-8 text-center">
            <p className="text-[var(--foreground-muted)] text-[length:var(--typo-body)] mb-2">
              Audio features coming soon
            </p>
            <p className="text-[var(--foreground-muted)]/60 text-[length:var(--typo-label)]">
              Sound effects, music, and ambient audio support will be available in a future update.
            </p>
          </div>
        </SettingsSection>
      </div>
    );
  }

  return (
    <div className={cn("space-y-6", className)}>
      {/* Master Controls */}
      <SettingsSection icon="🔊" title="Master">
        <div className="space-y-3">
          <SettingsRow label="Master Volume" stacked>
            <PixelSlider
              value={settings.masterVolume}
              min={0}
              max={100}
              step={5}
              onChange={(value) => updateSetting("masterVolume", value)}
              showValue
              formatValue={(v) => `${v}%`}
              disabled={settings.muted}
            />
          </SettingsRow>

          <SettingsRow>
            <PixelCheckbox
              checked={settings.muted}
              onChange={(checked) => updateSetting("muted", checked)}
              label="Mute all audio"
              size="sm"
            />
          </SettingsRow>
        </div>
      </SettingsSection>

      {/* Individual Volumes */}
      <SettingsSection icon="🎵" title="Volume Levels">
        <div className="space-y-4">
          <SettingsRow label="Sound Effects" stacked>
            <PixelSlider
              value={settings.soundVolume}
              min={0}
              max={100}
              step={5}
              onChange={(value) => updateSetting("soundVolume", value)}
              showValue
              formatValue={(v) => `${v}%`}
              disabled={settings.muted}
            />
          </SettingsRow>

          <SettingsRow label="Music" stacked>
            <PixelSlider
              value={settings.musicVolume}
              min={0}
              max={100}
              step={5}
              onChange={(value) => updateSetting("musicVolume", value)}
              showValue
              formatValue={(v) => `${v}%`}
              disabled={settings.muted}
            />
          </SettingsRow>
        </div>
      </SettingsSection>
    </div>
  );
}

/**
 * Default audio settings
 */
export const defaultAudioSettings: AudioSettings = {
  masterVolume: 80,
  soundVolume: 100,
  musicVolume: 50,
  muted: false,
};
