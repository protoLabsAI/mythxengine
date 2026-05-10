"use client";

import * as React from "react";
import { PixelDialog } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PixelTabs, PixelTabPanel } from "@/components/ui/pixel-tabs";
import { DisplayTab, type DisplaySettings, defaultDisplaySettings } from "./tabs/DisplayTab";
import { AudioTab, type AudioSettings, defaultAudioSettings } from "./tabs/AudioTab";
import { SessionTab, type SessionInfo } from "./tabs/SessionTab";
import { ImageGenTab, type ImageGenSettings, defaultImageGenSettings } from "./tabs/ImageGenTab";
import { DevTab, type DevSettings, defaultDevSettings } from "./tabs/DevTab";
import { ConnectionsTab } from "./tabs/ConnectionsTab";
import { AssignmentTab } from "./tabs/AssignmentTab";
import { AddConnectionModal } from "./AddConnectionModal";
import {
  useLLMConnectionsSettings,
  defaultLLMSettings,
  type LLMConnectionsSettings,
} from "@/contexts/SettingsContext";
import type { Connection, ConnectionHealth } from "@mythxengine/agents/config";
import { applyProbedHealth, probedIdentityFor } from "@/lib/connections/apply-probed-health";

/**
 * Combined settings state. The legacy `ai` slice (single API key + model
 * override) is gone — Connections + Assignment cover its functionality
 * with multi-provider granularity.
 */
export interface SettingsState {
  display: DisplaySettings;
  audio: AudioSettings;
  imageGen: ImageGenSettings;
  dev: DevSettings;
  llm: LLMConnectionsSettings;
}

export type TabId =
  | "display"
  | "audio"
  | "session"
  | "connections"
  | "assignment"
  | "imagegen"
  | "dev";

export interface SettingsOverlayProps {
  /** Whether the overlay is open */
  open: boolean;
  /** Called when the overlay should close */
  onClose: () => void;
  /** Initial tab to show */
  initialTab?: TabId;
  /** Current settings (for display, audio, imagegen, dev) */
  settings?: Partial<SettingsState>;
  /** Called when settings are saved */
  onSave?: (settings: SettingsState) => void;
  /** Session info for session tab */
  sessionInfo?: SessionInfo;
  /** Session tab callbacks */
  onClearData?: () => void;
  onExportData?: () => void;
  onResetDefaults?: () => void;
  /** Whether audio is available */
  audioAvailable?: boolean;
  /** Tabs to hide */
  hiddenTabs?: TabId[];
  /** Called on display setting changes for live preview (theme, effects, etc.) */
  onPreviewDisplay?: (display: DisplaySettings) => void;
  /** Additional CSS classes for the dialog content */
  className?: string;
  /** Show the Exit Game button in the footer (only when in an active game session) */
  showExitGame?: boolean;
  /** Called when the user confirms Exit Game */
  onExitGame?: () => void;
}

// Order grouped: presentation (display, audio, session) → LLM (connections,
// assignment) → other systems (imagegen) → dev tools last. Audio is hidden
// until the audio system is wired up.
const TABS = [
  { id: "display", label: "DISPLAY" },
  // { id: "audio", label: "AUDIO" },
  // { id: "session", label: "SESSION" }, // hidden — session management not in scope yet
  { id: "connections", label: "CONNECTIONS" },
  { id: "assignment", label: "ASSIGNMENT" },
  { id: "imagegen", label: "IMAGE GEN" },
  { id: "dev", label: "DEV" },
] as const;

/**
 * SettingsOverlay - Main settings modal with vertical sidebar tabs
 *
 * @example
 * ```tsx
 * <SettingsOverlay
 *   open={showSettings}
 *   onClose={() => setShowSettings(false)}
 *   settings={currentSettings}
 *   onSave={handleSaveSettings}
 * />
 * ```
 */
export function SettingsOverlay({
  open,
  onClose,
  initialTab = "display",
  settings: initialSettings,
  onSave,
  sessionInfo,
  onClearData,
  onExportData,
  onResetDefaults,
  audioAvailable = false,
  hiddenTabs = [],
  onPreviewDisplay,
  className,
  showExitGame = false,
  onExitGame,
}: SettingsOverlayProps) {
  // Filter out hidden tabs
  const visibleTabs = React.useMemo(
    () => TABS.filter((t) => !hiddenTabs.includes(t.id as (typeof hiddenTabs)[number])),
    [hiddenTabs]
  );

  // Ensure initial tab is actually rendered. Checks visibility in `TABS`
  // — not just `hiddenTabs` — so a TabId like "audio" (still in the union
  // but commented out of TABS) falls through to the first visible tab
  // instead of leaving the sidebar with no selected button.
  const safeInitialTab = React.useMemo(() => {
    if (!visibleTabs.some((t) => t.id === initialTab)) {
      return visibleTabs[0]?.id ?? "display";
    }
    return initialTab;
  }, [initialTab, visibleTabs]);

  const [activeTab, setActiveTab] = React.useState<string>(safeInitialTab);
  const [localSettings, setLocalSettings] = React.useState<SettingsState>({
    display: initialSettings?.display ?? defaultDisplaySettings,
    audio: initialSettings?.audio ?? defaultAudioSettings,
    imageGen: initialSettings?.imageGen ?? defaultImageGenSettings,
    dev: initialSettings?.dev ?? defaultDevSettings,
    llm: initialSettings?.llm ?? defaultLLMSettings,
  });

  // Reset local state when settings prop changes
  React.useEffect(() => {
    if (initialSettings) {
      setLocalSettings({
        display: initialSettings.display ?? defaultDisplaySettings,
        audio: initialSettings.audio ?? defaultAudioSettings,
        imageGen: initialSettings.imageGen ?? defaultImageGenSettings,
        dev: initialSettings.dev ?? defaultDevSettings,
        llm: initialSettings.llm ?? defaultLLMSettings,
      });
    }
  }, [initialSettings]);

  // Reset to initial tab when opening
  React.useEffect(() => {
    if (open) {
      setActiveTab(safeInitialTab);
    }
  }, [open, safeInitialTab]);

  // Handle ESC key
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const handleSave = () => {
    onSave?.(localSettings);
    onClose();
  };

  const handleCancel = () => {
    setLocalSettings({
      display: initialSettings?.display ?? defaultDisplaySettings,
      audio: initialSettings?.audio ?? defaultAudioSettings,
      imageGen: initialSettings?.imageGen ?? defaultImageGenSettings,
      dev: initialSettings?.dev ?? defaultDevSettings,
      llm: initialSettings?.llm ?? defaultLLMSettings,
    });
    onClose();
  };

  return (
    <PixelDialog
      open={open}
      onClose={onClose}
      variant="scale"
      showOverlay={true}
      closeOnOverlayClick={false}
      className={cn(
        "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2",
        // Wider than the previous max-w-lg — vertical sidebar takes ~160px
        // and we want at least ~480px of content area for the heaviest
        // tabs (Connections list, Assignment dropdowns).
        "w-full max-w-3xl mx-4",
        className
      )}
    >
      <div className="bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30 rounded-none shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3 border-b-2 border-[var(--foreground-muted)]/30">
          <h2 className="text-center font-pixel text-[length:var(--typo-heading)] uppercase tracking-wider text-[var(--foreground)]">
            Settings
          </h2>
        </div>

        {/* Body — vertical sidebar tabs + scrollable content panel */}
        <div className="flex h-[480px] max-h-[70vh]">
          <PixelTabs
            tabs={visibleTabs.map((t) => ({ ...t }))}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            orientation="vertical"
            pixelFont
            className="w-44 shrink-0"
          />

          <ScrollArea variant="pixel" className="flex-1 min-w-0">
            <div className="p-4">
              {!hiddenTabs.includes("display") && (
                <PixelTabPanel id="display" activeTab={activeTab}>
                  <DisplayTab
                    settings={localSettings.display}
                    onChange={(display) => {
                      setLocalSettings((s) => ({ ...s, display }));
                      onPreviewDisplay?.(display);
                    }}
                  />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("audio") && (
                <PixelTabPanel id="audio" activeTab={activeTab}>
                  <AudioTab
                    settings={localSettings.audio}
                    onChange={(audio) => setLocalSettings((s) => ({ ...s, audio }))}
                    audioAvailable={audioAvailable}
                  />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("session") && (
                <PixelTabPanel id="session" activeTab={activeTab}>
                  <SessionTab
                    sessionInfo={sessionInfo}
                    onClearData={onClearData ?? (() => {})}
                    onExportData={onExportData ?? (() => {})}
                    onResetDefaults={onResetDefaults ?? (() => {})}
                  />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("connections") && (
                <PixelTabPanel id="connections" activeTab={activeTab}>
                  <ConnectionsTabContainer />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("assignment") && (
                <PixelTabPanel id="assignment" activeTab={activeTab}>
                  <AssignmentTabContainer />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("imagegen") && (
                <PixelTabPanel id="imagegen" activeTab={activeTab}>
                  <ImageGenTab
                    settings={localSettings.imageGen}
                    onChange={(imageGen) => setLocalSettings((s) => ({ ...s, imageGen }))}
                  />
                </PixelTabPanel>
              )}

              {!hiddenTabs.includes("dev") && (
                <PixelTabPanel id="dev" activeTab={activeTab}>
                  <DevTab
                    settings={localSettings.dev}
                    onChange={(dev) => setLocalSettings((s) => ({ ...s, dev }))}
                  />
                </PixelTabPanel>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t-2 border-[var(--foreground-muted)]/30 flex items-center justify-between bg-[var(--background)]/50">
          <div className="flex items-center gap-2">
            {showExitGame && (
              <Button variant="destructive" size="sm" onClick={onExitGame} pixelFont>
                Exit Game
              </Button>
            )}
            {!showExitGame && (
              <span className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-pixel">
                ESC to cancel
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleCancel} pixelFont>
              Cancel
            </Button>
            <Button variant="default" size="sm" onClick={handleSave} pixelFont>
              Save
            </Button>
          </div>
        </div>
      </div>
    </PixelDialog>
  );
}

/**
 * Default settings state
 */
export const defaultSettings: SettingsState = {
  display: defaultDisplaySettings,
  audio: defaultAudioSettings,
  imageGen: defaultImageGenSettings,
  dev: defaultDevSettings,
  llm: defaultLLMSettings,
};

/**
 * Bridges the connections slice from SettingsContext into ConnectionsTab.
 * Lives outside the buffered Save/Cancel because connections sync directly
 * to the server-side mirror via SettingsContext.
 */
function ConnectionsTabContainer() {
  const { llm, setConnections } = useLLMConnectionsSettings();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const editing = React.useMemo(
    () => (editingId ? (llm.connections.find((c) => c.id === editingId) ?? null) : null),
    [editingId, llm.connections]
  );

  const handleAdd = React.useCallback(() => {
    setEditingId(null);
    setModalOpen(true);
  }, []);

  const handleEdit = React.useCallback((id: string) => {
    setEditingId(id);
    setModalOpen(true);
  }, []);

  const handleClose = React.useCallback(() => {
    setModalOpen(false);
    setEditingId(null);
  }, []);

  const handleSubmit = React.useCallback(
    (connection: Connection) => {
      const idx = llm.connections.findIndex((c) => c.id === connection.id);
      const next =
        idx === -1
          ? [...llm.connections, connection]
          : llm.connections.map((c, i) => (i === idx ? connection : c));
      setConnections(next);
    },
    [llm.connections, setConnections]
  );

  const handleDelete = React.useCallback(
    (id: string) => {
      const next = llm.connections.filter((c) => c.id !== id);
      setConnections(next);
    },
    [llm.connections, setConnections]
  );

  const handleTest = React.useCallback(
    async (id: string) => {
      const conn = llm.connections.find((c) => c.id === id);
      if (!conn) return;
      // Capture the identity we're about to probe so we can refuse to apply
      // the result if the user edits any of these fields mid-flight. Without
      // this, a probe against the OLD endpoint would cheerfully report ✓ on
      // a row whose baseUrl/apiKey is now something we never tested.
      const probed = probedIdentityFor(conn);
      const body: Record<string, unknown> = { kind: probed.kind };
      if (probed.baseUrl) body.baseUrl = probed.baseUrl;
      if (probed.apiKey) body.apiKey = probed.apiKey;
      if (probed.oauthSource) body.oauthSource = probed.oauthSource;
      // setConnections uses the functional-updater form so concurrent edits
      // / parallel in-flight tests can't clobber each other's writes.
      // applyProbedHealth additionally drops the result if the row's probe-
      // relevant fields no longer match `probed` (the stale-probe guard).
      const writeHealth = (health: ConnectionHealth) => {
        setConnections((prev) => applyProbedHealth(prev, probed, health));
      };
      try {
        const res = await window.fetch("/api/config/llm/health", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        // The route always returns 200 with a structured ConnectionHealth body
        // (status: "ok" | "fail") when the probe ran. Non-200 is reserved for
        // requests the handler couldn't even start (4xx schema rejection,
        // malformed JSON). Don't conflate the two — a 200 fail body carries
        // the latency we want to keep.
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          writeHealth({
            status: "fail",
            error: errBody.error ?? `HTTP ${res.status}`,
            lastCheck: new Date().toISOString(),
          });
          return;
        }
        const health = (await res.json()) as ConnectionHealth;
        writeHealth(health);
      } catch (err) {
        writeHealth({
          status: "fail",
          error: err instanceof Error ? err.message : String(err),
          lastCheck: new Date().toISOString(),
        });
      }
    },
    [llm.connections, setConnections]
  );

  return (
    <>
      <ConnectionsTab
        connections={llm.connections}
        onAdd={handleAdd}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onTest={handleTest}
        onCreate={(connection) => {
          // One-click subscription connect from DetectedCLIs.
          // Append directly without going through the modal — the
          // Connection is fully formed (just kind + oauthSource).
          setConnections([...llm.connections, connection]);
        }}
      />
      <AddConnectionModal
        open={modalOpen}
        onClose={handleClose}
        editing={editing}
        onSubmit={handleSubmit}
      />
    </>
  );
}

/** Bridges the assignment slice into AssignmentTab. */
function AssignmentTabContainer() {
  const { llm, setAssignment } = useLLMConnectionsSettings();
  return (
    <AssignmentTab
      connections={llm.connections}
      assignment={llm.assignment}
      onChange={setAssignment}
    />
  );
}
