// Settings module exports

// Main overlay
export { SettingsOverlay, defaultSettings } from "./SettingsOverlay";
export type { SettingsOverlayProps, SettingsState } from "./SettingsOverlay";

// Hotkey provider (global settings hotkey + role-based access)
export { SettingsHotkeyProvider, useSettingsHotkey } from "./SettingsHotkeyProvider";
export type { SettingsHotkeyProviderProps } from "./SettingsHotkeyProvider";

// Settings button (uses context)
export { SettingsButton } from "./SettingsButton";
export type { SettingsButtonProps } from "./SettingsButton";

// Layout components
export { SettingsSection } from "./SettingsSection";
export type { SettingsSectionProps } from "./SettingsSection";

export { SettingsRow, SettingsGroup } from "./SettingsRow";
export type { SettingsRowProps } from "./SettingsRow";

// Tab components
export { DisplayTab, defaultDisplaySettings, THEME_OPTIONS } from "./tabs/DisplayTab";
export type { DisplayTabProps, DisplaySettings } from "./tabs/DisplayTab";

export { AudioTab, defaultAudioSettings } from "./tabs/AudioTab";
export type { AudioTabProps, AudioSettings } from "./tabs/AudioTab";

export { SessionTab } from "./tabs/SessionTab";
export type { SessionTabProps, SessionInfo } from "./tabs/SessionTab";

export { AIConfigTab, defaultAISettings } from "./tabs/AIConfigTab";
export type { AIConfigTabProps, AISettings, ModelOption } from "./tabs/AIConfigTab";

export { ImageGenTab, defaultImageGenSettings } from "./tabs/ImageGenTab";
export type { ImageGenTabProps, ImageGenSettings } from "./tabs/ImageGenTab";

// Re-export context (also available from @/contexts/SettingsContext)
export {
  SettingsProvider,
  useSettings,
  useSettingsValue,
  useDisplaySettings,
  useAudioSettings,
  useAISettings,
  useImageGenSettings,
  defaultSettings as defaultSettingsState,
} from "@/contexts/SettingsContext";
export type {
  SettingsContextValue,
  DisplaySettings as ContextDisplaySettings,
  AudioSettings as ContextAudioSettings,
  AISettings as ContextAISettings,
} from "@/contexts/SettingsContext";
