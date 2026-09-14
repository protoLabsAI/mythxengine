"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useHotkey } from "@/hooks/use-hotkey";
import { useSettings } from "@/contexts/SettingsContext";
import { SettingsOverlay } from "./SettingsOverlay";
import { ExitConfirmDialog } from "./ExitConfirmDialog";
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
    initialTab?: "display" | "audio" | "session" | "imagegen" | "dev" | "connections" | "assignment"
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
    "display" | "audio" | "session" | "imagegen" | "dev" | "connections" | "assignment"
  >("display");
  const settingsSnapshotRef = React.useRef<typeof settings | null>(null);

  // Get settings context
  const { settings, updateSettings, updateDisplay, resetToDefaults } = useSettings();

  // Open settings handler — snapshot current settings for Cancel restore
  const openSettings = React.useCallback(
    (tab?: "display" | "audio" | "session" | "imagegen" | "dev" | "connections" | "assignment") => {
      if (tab) setInitialTab(tab);
      settingsSnapshotRef.current = {
        display: { ...settings.display },
        audio: { ...settings.audio },
        imageGen: { ...settings.imageGen },
        dev: { ...settings.dev },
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
  useHotkey({ ...hotkey, enabled: !disabled && !isOpen, ignoreRepeat: true }, openSettings);

  // Escape to close (handled in SettingsOverlay, but also here for safety)
  useHotkey({ key: "Escape", enabled: isOpen }, closeSettings);

  // Escape on non-home pages opens the settings overlay — gives the
  // user a quick "pause menu" affordance from anywhere in the app.
  // Home page intentionally skips this so ESC doesn't fight the title
  // screen's keyboard navigation.
  const pathname = usePathname();
  const isHome = pathname === "/";
  const router = useRouter();
  const [exitConfirmOpen, setExitConfirmOpen] = React.useState(false);

  const handleExitGame = React.useCallback(() => {
    setExitConfirmOpen(true);
  }, []);

  const handleExitConfirm = React.useCallback(() => {
    setExitConfirmOpen(false);
    setIsOpen(false);
    router.push("/");
  }, [router]);
  // Yields to any open modal: that Escape belongs to the dialog (to close
  // it, or to be ignored by a forced choice like PushOverlay). Opening
  // Settings on the same press would stack the overlay over the page and
  // eat the next click (#694).
  useHotkey(
    {
      key: "Escape",
      enabled: !disabled && !isOpen && !isHome,
      ignoreRepeat: true,
      yieldToModals: true,
    },
    React.useCallback(() => openSettings(), [openSettings])
  );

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

  // No role-based gating — the desktop build is the developer surface
  // (gated by NEXT_PUBLIC_FEATURE_DEV at the menu level), and the
  // future user-test web variant will rely on the FEATURE_DEV flag
  // rather than Payload roles. All sections are visible here; we only
  // honor an explicit `hiddenTabs` override passed in by the caller.
  const hiddenTabs = React.useMemo<
    Array<"display" | "audio" | "session" | "imagegen" | "dev" | "connections" | "assignment">
  >(() => [], []);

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
        showExitGame={!isHome}
        onExitGame={handleExitGame}
      />
      <ExitConfirmDialog
        open={exitConfirmOpen}
        onCancel={() => setExitConfirmOpen(false)}
        onConfirm={handleExitConfirm}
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
