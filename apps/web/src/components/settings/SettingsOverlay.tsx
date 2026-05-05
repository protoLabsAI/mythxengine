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
import { AIConfigTab, type AISettings, defaultAISettings } from "./tabs/AIConfigTab";
import { ImageGenTab, type ImageGenSettings, defaultImageGenSettings } from "./tabs/ImageGenTab";
import { ConnectionsTab } from "./tabs/ConnectionsTab";
import { AssignmentTab } from "./tabs/AssignmentTab";
import { AddConnectionModal } from "./AddConnectionModal";
import {
  useLLMConnectionsSettings,
  defaultLLMSettings,
  type LLMConnectionsSettings,
} from "@/contexts/SettingsContext";
import type { Connection } from "@mythxengine/agents/config";

/**
 * Combined settings state
 *
 * Matches the shape of SettingsState in @/contexts/SettingsContext so the
 * onSave / settings props can flow between them without coercion. The `llm`
 * slice isn't edited via the buffered Save/Cancel tabs (connections sync
 * directly to the server-side mirror via SettingsContext), but it travels
 * through here so the type lines up end-to-end.
 */
export interface SettingsState {
  display: DisplaySettings;
  audio: AudioSettings;
  ai: AISettings;
  imageGen: ImageGenSettings;
  llm: LLMConnectionsSettings;
}

export interface SettingsOverlayProps {
  /** Whether the overlay is open */
  open: boolean;
  /** Called when the overlay should close */
  onClose: () => void;
  /** Initial tab to show */
  initialTab?: "display" | "audio" | "session" | "ai" | "imagegen" | "connections" | "assignment";
  /** Current settings (for display, audio, ai tabs) */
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
  /** Tabs to hide (e.g., ["ai"] for non-admin users) */
  hiddenTabs?: Array<
    "display" | "audio" | "session" | "ai" | "imagegen" | "connections" | "assignment"
  >;
  /** Called on display setting changes for live preview (theme, effects, etc.) */
  onPreviewDisplay?: (display: DisplaySettings) => void;
  /** Additional CSS classes for the dialog content */
  className?: string;
}

const TABS = [
  { id: "display", label: "DISPLAY", icon: "🎨" },
  { id: "audio", label: "AUDIO", icon: "🔊" },
  // ASSIGNMENT and CONNECTIONS round out the LLM connections feature
  // (see docs/llm-connections-redesign.md). Their wiring lives at the
  // bottom of this file as small bridge components.
  { id: "session", label: "SESSION", icon: "💾" },
  { id: "ai", label: "AI CONFIG", icon: "🤖" },
  { id: "imagegen", label: "IMAGE GEN", icon: "🖼️" },
  { id: "connections", label: "CONNECTIONS", icon: "🔗" },
  { id: "assignment", label: "ASSIGNMENT", icon: "🎯" },
] as const;

/**
 * SettingsOverlay - Main settings modal with tabbed navigation
 *
 * A comprehensive settings panel covering display, audio, session management,
 * and AI configuration with pixel-perfect retro game styling.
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
}: SettingsOverlayProps) {
  // Filter out hidden tabs
  const visibleTabs = React.useMemo(
    () => TABS.filter((t) => !hiddenTabs.includes(t.id as (typeof hiddenTabs)[number])),
    [hiddenTabs]
  );

  // Ensure initial tab is visible, fallback to first visible tab
  const safeInitialTab = React.useMemo(() => {
    if (hiddenTabs.includes(initialTab)) {
      return visibleTabs[0]?.id ?? "display";
    }
    return initialTab;
  }, [initialTab, hiddenTabs, visibleTabs]);

  const [activeTab, setActiveTab] = React.useState<string>(safeInitialTab);
  const [localSettings, setLocalSettings] = React.useState<SettingsState>({
    display: initialSettings?.display ?? defaultDisplaySettings,
    audio: initialSettings?.audio ?? defaultAudioSettings,
    ai: initialSettings?.ai ?? defaultAISettings,
    imageGen: initialSettings?.imageGen ?? defaultImageGenSettings,
    llm: initialSettings?.llm ?? defaultLLMSettings,
  });

  // Reset local state when settings prop changes
  React.useEffect(() => {
    if (initialSettings) {
      setLocalSettings({
        display: initialSettings.display ?? defaultDisplaySettings,
        audio: initialSettings.audio ?? defaultAudioSettings,
        ai: initialSettings.ai ?? defaultAISettings,
        imageGen: initialSettings.imageGen ?? defaultImageGenSettings,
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
      ai: initialSettings?.ai ?? defaultAISettings,
      imageGen: initialSettings?.imageGen ?? defaultImageGenSettings,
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
        "w-full max-w-lg mx-4",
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

        {/* Tabs */}
        <PixelTabs
          tabs={visibleTabs.map((t) => ({ ...t }))}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          pixelFont
        />

        {/* Content */}
        <ScrollArea variant="pixel" className="h-[400px] max-h-[60vh]">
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

            {!hiddenTabs.includes("ai") && (
              <PixelTabPanel id="ai" activeTab={activeTab}>
                <AIConfigTab
                  settings={localSettings.ai}
                  onChange={(ai) => setLocalSettings((s) => ({ ...s, ai }))}
                />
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
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="px-4 py-3 border-t-2 border-[var(--foreground-muted)]/30 flex items-center justify-between bg-[var(--background)]/50">
          <span className="text-xs text-[var(--foreground-muted)] font-pixel">ESC to cancel</span>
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
  ai: defaultAISettings,
  imageGen: defaultImageGenSettings,
  llm: defaultLLMSettings,
};

/**
 * Bridges the connections slice from the global SettingsContext into the
 * presentational ConnectionsTab. Lives outside SettingsOverlay's `localSettings`
 * because connections sync directly to the server-side mirror file on every
 * change — no Save/Cancel buffering.
 *
 * Owns the AddConnectionModal state. Submit replaces-or-appends in the
 * connections array; the SettingsContext effect handles the server POST.
 */
/**
 * Bridges the assignment slice into AssignmentTab. Same lifecycle pattern
 * as ConnectionsTabContainer — changes flow straight to setAssignment which
 * triggers the server-side mirror POST in SettingsContext.
 */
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

  return (
    <>
      <ConnectionsTab
        connections={llm.connections}
        onAdd={handleAdd}
        onEdit={handleEdit}
        onDelete={handleDelete}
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
