"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsOverlay } from "./SettingsOverlay";
import { useSettings, type SettingsState } from "@/contexts/SettingsContext";
import type { SessionInfo } from "./tabs/SessionTab";
import type { ModelOption } from "./tabs/AIConfigTab";

export interface SettingsButtonProps {
  /** Button variant */
  variant?: "default" | "secondary" | "ghost" | "outline" | "pixel";
  /** Button size */
  size?: "default" | "sm" | "lg" | "icon";
  /** Use pixel font */
  pixelFont?: boolean;
  /** Show icon only (no text) */
  iconOnly?: boolean;
  /** Session info for session tab */
  sessionInfo?: SessionInfo;
  /** Available AI models */
  aiModels?: ModelOption[];
  /** Whether audio is available */
  audioAvailable?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SettingsButton - Button that opens the settings overlay
 *
 * Integrates with SettingsContext for state management.
 * Place this anywhere in your app to provide settings access.
 *
 * @example
 * ```tsx
 * // In a header or menu
 * <SettingsButton variant="ghost" iconOnly />
 *
 * // With full label
 * <SettingsButton variant="secondary" pixelFont />
 * ```
 */
export function SettingsButton({
  variant = "secondary",
  size = "default",
  pixelFont = false,
  iconOnly = false,
  sessionInfo,
  aiModels,
  audioAvailable = false,
  className,
}: SettingsButtonProps) {
  const [open, setOpen] = React.useState(false);
  const { settings, updateSettings, resetToDefaults, exportSettings } = useSettings();

  const handleSave = (newSettings: SettingsState) => {
    updateSettings(newSettings);
  };

  const handleExportData = () => {
    const json = exportSettings();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rpg-mcp-settings.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Button
        variant={variant}
        size={iconOnly ? "icon" : size}
        onClick={() => setOpen(true)}
        pixelFont={pixelFont}
        className={cn(className)}
        aria-label="Open settings"
      >
        {iconOnly ? (
          <SettingsIcon className="w-4 h-4" />
        ) : (
          <>
            <SettingsIcon className="w-4 h-4 mr-2" />
            Settings
          </>
        )}
      </Button>

      <SettingsOverlay
        open={open}
        onClose={() => setOpen(false)}
        settings={settings}
        onSave={handleSave}
        sessionInfo={sessionInfo}
        onClearData={() => {
          // Could be wired to session clearing logic
        }}
        onExportData={handleExportData}
        onResetDefaults={resetToDefaults}
        aiModels={aiModels}
        audioAvailable={audioAvailable}
      />
    </>
  );
}

/**
 * Simple gear/cog icon for settings
 */
function SettingsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export default SettingsButton;
