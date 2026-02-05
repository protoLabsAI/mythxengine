"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";

/**
 * Session information display
 */
export interface SessionInfo {
  /** Session ID */
  id: string;
  /** Session name */
  name: string;
  /** World pack name */
  worldName?: string;
  /** Last activity timestamp */
  lastActivity: string;
  /** Character count */
  characterCount?: number;
  /** Note count */
  noteCount?: number;
}

export interface SessionTabProps {
  /** Current session info (undefined if no active session) */
  sessionInfo?: SessionInfo;
  /** Callback to clear session data */
  onClearData: () => void;
  /** Callback to export session data */
  onExportData: () => void;
  /** Callback to reset all settings to defaults */
  onResetDefaults: () => void;
  /** Whether actions are in progress */
  isLoading?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * SessionTab - Session management settings panel
 *
 * Displays current session info and provides data management actions.
 *
 * @example
 * ```tsx
 * <SessionTab
 *   sessionInfo={{
 *     id: "abc123",
 *     name: "Dragon's Lair Campaign",
 *     lastActivity: "2024-01-15T10:30:00Z",
 *   }}
 *   onClearData={() => clearSession()}
 *   onExportData={() => exportSession()}
 *   onResetDefaults={() => resetSettings()}
 * />
 * ```
 */
export function SessionTab({
  sessionInfo,
  onClearData,
  onExportData,
  onResetDefaults,
  isLoading = false,
  className,
}: SessionTabProps) {
  const [confirmClear, setConfirmClear] = React.useState(false);
  const [confirmReset, setConfirmReset] = React.useState(false);

  const handleClearData = () => {
    if (confirmClear) {
      onClearData();
      setConfirmClear(false);
    } else {
      setConfirmClear(true);
    }
  };

  const handleResetDefaults = () => {
    if (confirmReset) {
      onResetDefaults();
      setConfirmReset(false);
    } else {
      setConfirmReset(true);
    }
  };

  // Reset confirmation states after timeout
  React.useEffect(() => {
    if (confirmClear) {
      const timer = setTimeout(() => setConfirmClear(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [confirmClear]);

  React.useEffect(() => {
    if (confirmReset) {
      const timer = setTimeout(() => setConfirmReset(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [confirmReset]);

  const formatDate = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleString();
    } catch {
      return dateStr;
    }
  };

  return (
    <div className={cn("space-y-6", className)}>
      {/* Current Session Info */}
      <SettingsSection iconId="ui-clipboard" title="Current Session">
        {sessionInfo ? (
          <div className="space-y-2">
            <InfoRow label="Name" value={sessionInfo.name} />
            <InfoRow label="ID" value={sessionInfo.id} mono />
            {sessionInfo.worldName && (
              <InfoRow label="World" value={sessionInfo.worldName} />
            )}
            <InfoRow
              label="Last Activity"
              value={formatDate(sessionInfo.lastActivity)}
            />
            {sessionInfo.characterCount !== undefined && (
              <InfoRow
                label="Characters"
                value={String(sessionInfo.characterCount)}
              />
            )}
            {sessionInfo.noteCount !== undefined && (
              <InfoRow label="Notes" value={String(sessionInfo.noteCount)} />
            )}
          </div>
        ) : (
          <p className="text-sm text-[var(--foreground-muted)] italic">
            No active session
          </p>
        )}
      </SettingsSection>

      {/* Data Management */}
      <SettingsSection iconId="ui-database" title="Data Management">
        <div className="space-y-3">
          <SettingsRow label="Export session">
            <Button
              variant="secondary"
              size="sm"
              onClick={onExportData}
              disabled={!sessionInfo || isLoading}
              pixelFont
            >
              Export JSON
            </Button>
          </SettingsRow>

          <SettingsRow label="Clear session data">
            <Button
              variant={confirmClear ? "destructive" : "secondary"}
              size="sm"
              onClick={handleClearData}
              disabled={!sessionInfo || isLoading}
              pixelFont
            >
              {confirmClear ? "Confirm Clear" : "Clear Data"}
            </Button>
          </SettingsRow>
        </div>
      </SettingsSection>

      {/* Reset Section */}
      <SettingsSection iconId="ui-refresh" title="Reset">
        <SettingsRow label="Reset all settings">
          <Button
            variant={confirmReset ? "destructive" : "secondary"}
            size="sm"
            onClick={handleResetDefaults}
            disabled={isLoading}
            pixelFont
          >
            {confirmReset ? "Confirm Reset" : "Reset Defaults"}
          </Button>
        </SettingsRow>
        <p className="text-xs text-[var(--foreground-muted)] mt-1">
          This will reset all settings to their default values.
        </p>
      </SettingsSection>
    </div>
  );
}

/**
 * Info row for displaying session data
 */
function InfoRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-[var(--foreground-muted)]">{label}</span>
      <span
        className={cn(
          "text-[var(--foreground)]",
          mono && "font-mono text-xs"
        )}
      >
        {value}
      </span>
    </div>
  );
}
