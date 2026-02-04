"use client";

import * as React from "react";
import { useHotkey } from "@/hooks/use-hotkey";
import { useUser } from "@/hooks/use-user";
import { useSettings } from "@/contexts/SettingsContext";
import { SettingsOverlay } from "./SettingsOverlay";
import type { SessionInfo } from "./tabs/SessionTab";
import type { ModelOption } from "./tabs/AIConfigTab";

export interface SettingsHotkeyProviderProps {
  children: React.ReactNode;
  /** Session info for session tab */
  sessionInfo?: SessionInfo;
  /** Session tab callbacks */
  onClearData?: () => void;
  onExportData?: () => void;
  onResetDefaults?: () => void;
  /** Available AI models */
  aiModels?: ModelOption[];
  /** Whether audio is available */
  audioAvailable?: boolean;
  /** Custom hotkey (default: Cmd/Ctrl + ,) */
  hotkey?: { key: string; ctrl?: boolean; shift?: boolean; alt?: boolean };
  /** Disable the hotkey (e.g., when another modal is open) */
  disabled?: boolean;
}

interface SettingsHotkeyContextValue {
  /** Open the settings overlay */
  openSettings: (initialTab?: "display" | "audio" | "session" | "ai") => void;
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
 *     aiModels={availableModels}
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
  aiModels,
  audioAvailable = false,
  hotkey = { key: ",", ctrl: true },
  disabled = false,
}: SettingsHotkeyProviderProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [initialTab, setInitialTab] = React.useState<"display" | "audio" | "session" | "ai">("display");

  // Get user role
  const { isAdmin, isLoading: userLoading } = useUser();

  // Get settings context
  const { settings, updateSettings, resetToDefaults } = useSettings();

  // Open settings handler
  const openSettings = React.useCallback((tab?: "display" | "audio" | "session" | "ai") => {
    if (tab) setInitialTab(tab);
    setIsOpen(true);
  }, []);

  // Close settings handler
  const closeSettings = React.useCallback(() => {
    setIsOpen(false);
  }, []);

  // Register hotkey
  useHotkey(
    { ...hotkey, enabled: !disabled && !isOpen },
    openSettings
  );

  // Escape to close (handled in SettingsOverlay, but also here for safety)
  useHotkey(
    { key: "Escape", enabled: isOpen },
    closeSettings
  );

  // Handle save
  const handleSave = React.useCallback(
    (newSettings: typeof settings) => {
      updateSettings(newSettings);
    },
    [updateSettings]
  );

  // Handle reset defaults
  const handleResetDefaults = React.useCallback(() => {
    resetToDefaults();
    onResetDefaults?.();
  }, [resetToDefaults, onResetDefaults]);

  // Determine hidden tabs based on role
  // Non-admins cannot see AI Config (serious config)
  const hiddenTabs = React.useMemo(() => {
    const hidden: Array<"display" | "audio" | "session" | "ai"> = [];
    if (!isAdmin && !userLoading) {
      hidden.push("ai");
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
        sessionInfo={sessionInfo}
        onClearData={onClearData}
        onExportData={onExportData}
        onResetDefaults={handleResetDefaults}
        aiModels={aiModels}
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
