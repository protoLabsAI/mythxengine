"use client";

import * as React from "react";
import { useHotkey } from "@/hooks/use-hotkey";
import { useUser } from "@/hooks/use-user";
import { useSettings } from "@/contexts/SettingsContext";
import { SettingsOverlay } from "./SettingsOverlay";
import type { SessionInfo } from "./tabs/SessionTab";
export interface SettingsHotkeyProviderProps {
  children: React.ReactNode;
  /** Session info for session tab */
  sessionInfo?: SessionInfo;
  /** Session tab callbacks */
  onClearData?: () => void;
  onExportData?: () => void;
  onResetDefaults?: () => void;
  /** Whether audio is available */
  audioAvailable?: boolean;
  /** Custom hotkey (default: Cmd/Ctrl + ,) */
  hotkey?: { key: string; ctrl?: boolean; shift?: boolean; alt?: boolean };
  /** Disable the hotkey (e.g., when another modal is open) */
  disabled?: boolean;
}

interface SettingsHotkeyContextValue {
  /** Open the settings overlay */
  openSettings: (
    initialTab?: "display" | "audio" | "session" | "ai" | "imagegen" | "connections" | "assignment"
  ) => void;
  /** Close the settings overlay */
  closeSettings: () => void;
  /** Whether settings overlay is open */
  isOpen: boolean;
}

const SettingsHotkeyContext = React.createContext<SettingsHotkeyContextValue | null>(null);

/**
 * SettingsHotkeyProvider - Global settings hotkey and overlay management
 *
 * Provides:
 * - Cmd+, (Mac) / Ctrl+, (Windows) hotkey to open settings
 * - Role-based tab visibility (AI Config hidden for non-admins)
 * - Integration with SettingsContext for persistence
 *
 * @example
 * ```tsx
 * // In your app layout
 * <SettingsProvider>
 *   <SettingsHotkeyProvider
 *     sessionInfo={currentSession}
 *   >
 *     <App />
 *   </SettingsHotkeyProvider>
 * </SettingsProvider>
 * ```
 */
export function SettingsHotkeyProvider({
  children,
  sessionInfo,
  onClearData,
  onExportData,
  onResetDefaults,
  audioAvailable = false,
  hotkey = { key: ",", ctrl: true },
  disabled = false,
}: SettingsHotkeyProviderProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [initialTab, setInitialTab] = React.useState<
    "display" | "audio" | "session" | "ai" | "imagegen" | "connections" | "assignment"
  >("display");
  const settingsSnapshotRef = React.useRef<typeof settings | null>(null);

  // Get user role
  const { isAdmin, isLoading: userLoading } = useUser();

  // Get settings context
  const { settings, updateSettings, updateDisplay, resetToDefaults } = useSettings();

  // Open settings handler — snapshot current settings for Cancel restore
  const openSettings = React.useCallback(
    (tab?: "display" | "audio" | "session" | "ai" | "imagegen" | "connections" | "assignment") => {
      if (tab) setInitialTab(tab);
      settingsSnapshotRef.current = {
        display: { ...settings.display },
        audio: { ...settings.audio },
        ai: { ...settings.ai },
        imageGen: { ...settings.imageGen },
        llm: settings.llm,
      };
      setIsOpen(true);
    },
    [settings]
  );

  // Close settings handler
  const closeSettings = React.useCallback(() => {
    // Restore snapshot on Cancel (non-save close)
    if (settingsSnapshotRef.current) {
      updateSettings(settingsSnapshotRef.current);
      settingsSnapshotRef.current = null;
    }
    setIsOpen(false);
  }, [updateSettings]);

  // Register hotkey
  useHotkey({ ...hotkey, enabled: !disabled && !isOpen }, openSettings);

  // Escape to close (handled in SettingsOverlay, but also here for safety)
  useHotkey({ key: "Escape", enabled: isOpen }, closeSettings);

  // Handle save — clear snapshot so close doesn't restore
  const handleSave = React.useCallback(
    (newSettings: typeof settings) => {
      settingsSnapshotRef.current = null;
      updateSettings(newSettings);
    },
    [updateSettings]
  );

  // Handle live display preview
  const handlePreviewDisplay = React.useCallback(
    (display: typeof settings.display) => {
      updateDisplay(display);
    },
    [updateDisplay]
  );

  // Handle reset defaults
  const handleResetDefaults = React.useCallback(() => {
    resetToDefaults();
    onResetDefaults?.();
  }, [resetToDefaults, onResetDefaults]);

  // Determine hidden tabs based on role
  // Non-admins cannot see AI Config (serious config)
  const hiddenTabs = React.useMemo(() => {
    const hidden: Array<"display" | "audio" | "session" | "ai" | "imagegen"> = [];
    if (!isAdmin && !userLoading) {
      hidden.push("ai");
      hidden.push("imagegen");
    }
    return hidden;
  }, [isAdmin, userLoading]);

  const contextValue = React.useMemo<SettingsHotkeyContextValue>(
    () => ({
      openSettings,
      closeSettings,
      isOpen,
    }),
    [openSettings, closeSettings, isOpen]
  );

  return (
    <SettingsHotkeyContext.Provider value={contextValue}>
      {children}
      <SettingsOverlay
        open={isOpen}
        onClose={closeSettings}
        initialTab={initialTab}
        settings={settings}
        onSave={handleSave}
        onPreviewDisplay={handlePreviewDisplay}
        sessionInfo={sessionInfo}
        onClearData={onClearData}
        onExportData={onExportData}
        onResetDefaults={handleResetDefaults}
        audioAvailable={audioAvailable}
        hiddenTabs={hiddenTabs}
      />
    </SettingsHotkeyContext.Provider>
  );
}

/**
 * Hook to access settings hotkey context
 *
 * @example
 * ```tsx
 * function MenuButton() {
 *   const { openSettings } = useSettingsHotkey();
 *   return <button onClick={() => openSettings()}>Settings</button>;
 * }
 * ```
 */
export function useSettingsHotkey(): SettingsHotkeyContextValue {
  const context = React.useContext(SettingsHotkeyContext);
  if (!context) {
    throw new Error("useSettingsHotkey must be used within a SettingsHotkeyProvider");
  }
  return context;
}
