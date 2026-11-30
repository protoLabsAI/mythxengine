"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import type { ThemePresetId } from "@mythxengine/glyphkit";
import type { Connection, ConnectionsConfig, TierRoleAssignment } from "@mythxengine/agents/config";
// Schema-only subpath: the `config` barrel also carries the fs-backed resolver.
import { ConnectionSchema, TierRoleAssignmentSchema } from "@mythxengine/agents/config/schema";
import { autoAssignSoleConnection } from "@/lib/connections/auto-assign";

// ============================================================================
// Types
// ============================================================================

/**
 * Display settings configuration
 */
export interface DisplaySettings {
  /** Active theme preset ID */
  theme: ThemePresetId;
  /** Viewport size preset */
  viewport: "standard" | "widescreen" | "retro" | "compact";
  /** Screen effect overlay (additional effect on top of scanlines) */
  screenEffect: "none" | "vignette" | "crt";
  /** Frame variant style */
  frameVariant: "none" | "simple" | "ornate" | "terminal";
  /** Center viewport on page */
  centerOnPage: boolean;
  /** Enable screen effects */
  effectsEnabled: boolean;
  /** Enable scanlines overlay (separate from other effects) */
  scanlinesEnabled: boolean;
}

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

/**
 * Image generation (pixelgen) settings
 */
export interface ImageGenSettings {
  /** Pixelgen service URL */
  pixelgenUrl: string;
  /** Inference steps — higher = slower + higher quality */
  steps: number;
  /** Classifier-free guidance scale */
  cfgScale: number;
  /** Enable pixel-cleanup post-processing */
  pixelCleanup: boolean;
  /** Nearest-neighbor upscale factor */
  upscaleFactor: 1 | 2 | 4 | 8;
}

/**
 * Developer-facing settings — debug toggles, telemetry opt-out, etc.
 * Lives in its own slot so a future "Reset Dev defaults" button doesn't
 * touch user-facing settings (display, audio, etc.).
 */
export interface DevSettings {
  /**
   * Anonymous usage telemetry (Langfuse traces of world gen + chat).
   * On by default for the demo build. When off, the OTel span filter
   * rejects every span at export time — no network calls, no spans
   * cached, no fingerprint sent.
   */
  telemetryEnabled: boolean;
}

/**
 * LLM connections + per-tier/per-role assignment.
 * Mirrors `ConnectionsConfig` from @mythxengine/agents/config so the
 * server-side mirror is a 1:1 persistence of this slice.
 */
export interface LLMConnectionsSettings {
  connections: Connection[];
  assignment: TierRoleAssignment;
}

/**
 * Combined settings state
 */
export interface SettingsState {
  display: DisplaySettings;
  audio: AudioSettings;
  imageGen: ImageGenSettings;
  dev: DevSettings;
  llm: LLMConnectionsSettings;
}

/**
 * Context value exposed to consumers
 */
export interface SettingsContextValue {
  /** Current settings state */
  settings: SettingsState;
  /** Whether settings are loaded from storage */
  isLoaded: boolean;
  /** Update display settings */
  updateDisplay: (updates: Partial<DisplaySettings>) => void;
  /** Update audio settings */
  updateAudio: (updates: Partial<AudioSettings>) => void;
  /** Update image generation settings */
  updateImageGen: (updates: Partial<ImageGenSettings>) => void;
  /** Update developer settings (telemetry toggle, etc.) */
  updateDev: (updates: Partial<DevSettings>) => void;
  /**
   * Replace the connections list. Accepts either a new array or a functional
   * updater. Use the updater form when chaining off the latest state (e.g.
   * inside an async health-check callback) — closing over `llm.connections`
   * directly captures a snapshot from when the callback was scheduled and
   * any concurrent edit gets clobbered when the async work resolves.
   */
  setConnections: (next: Connection[] | ((prev: Connection[]) => Connection[])) => void;
  /** Replace the per-tier/role assignment. */
  setAssignment: (assignment: TierRoleAssignment) => void;
  /** Update all settings at once */
  updateSettings: (updates: Partial<SettingsState>) => void;
  /** Reset all settings to defaults */
  resetToDefaults: () => void;
  /** Export settings as JSON string */
  exportSettings: () => string;
  /** Import settings from JSON string */
  importSettings: (json: string) => boolean;
}

// ============================================================================
// Defaults
// ============================================================================

export const defaultDisplaySettings: DisplaySettings = {
  theme: "shadow-realm",
  viewport: "retro",
  screenEffect: "none",
  frameVariant: "simple",
  centerOnPage: true,
  effectsEnabled: true,
  scanlinesEnabled: true,
};

export const defaultAudioSettings: AudioSettings = {
  masterVolume: 80,
  soundVolume: 100,
  musicVolume: 50,
  muted: false,
};

export const defaultImageGenSettings: ImageGenSettings = {
  pixelgenUrl: "",
  steps: 4,
  cfgScale: 1.5,
  pixelCleanup: true,
  upscaleFactor: 4,
};

export const defaultDevSettings: DevSettings = {
  telemetryEnabled: true,
};

export const defaultLLMSettings: LLMConnectionsSettings = {
  connections: [],
  assignment: { tiers: {}, roles: {} },
};

export const defaultSettings: SettingsState = {
  display: defaultDisplaySettings,
  audio: defaultAudioSettings,
  imageGen: defaultImageGenSettings,
  dev: defaultDevSettings,
  llm: defaultLLMSettings,
};

// ============================================================================
// Storage
// ============================================================================

const STORAGE_KEY = "rpg-mcp-settings";

function readImageGenSettingsSlice(value: unknown): ImageGenSettings {
  const candidate = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const upscaleFactor = candidate.upscaleFactor;
  return {
    pixelgenUrl:
      typeof candidate.pixelgenUrl === "string"
        ? candidate.pixelgenUrl
        : defaultImageGenSettings.pixelgenUrl,
    steps: typeof candidate.steps === "number" ? candidate.steps : defaultImageGenSettings.steps,
    cfgScale:
      typeof candidate.cfgScale === "number"
        ? candidate.cfgScale
        : defaultImageGenSettings.cfgScale,
    pixelCleanup:
      typeof candidate.pixelCleanup === "boolean"
        ? candidate.pixelCleanup
        : defaultImageGenSettings.pixelCleanup,
    upscaleFactor:
      upscaleFactor === 1 || upscaleFactor === 2 || upscaleFactor === 4 || upscaleFactor === 8
        ? upscaleFactor
        : defaultImageGenSettings.upscaleFactor,
  };
}

/** The stored entry's `id` when it is a string, for naming it in a warning. */
function describeStoredConnection(entry: unknown, index: number): string {
  if (entry && typeof entry === "object" && "id" in entry && typeof entry.id === "string") {
    return `"${entry.id}"`;
  }
  return `at index ${index} (no readable id)`;
}

/**
 * Parses a stored/imported `llm` slice through the connections schemas so
 * their defaults (`availableModels: []`, `enabled: true`) apply. A connection
 * that fails its schema is dropped; an invalid assignment falls back to the
 * default. Each drop, and a reset of a present-but-invalid assignment, is
 * reported with `console.warn` so a vanished connection is diagnosable.
 */
export function readLLMSettingsSlice(value: unknown): LLMConnectionsSettings {
  const candidate = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const rawConnections: unknown[] = Array.isArray(candidate.connections)
    ? candidate.connections
    : [];
  const connections = rawConnections.flatMap((entry, index) => {
    const result = ConnectionSchema.safeParse(entry);
    if (result.success) return [result.data];
    console.warn(
      `[settings] Dropped stored LLM connection ${describeStoredConnection(entry, index)}: ` +
        `it does not match the connection schema.`,
      result.error.issues
    );
    return [];
  });
  const assignment = TierRoleAssignmentSchema.safeParse(candidate.assignment);
  if (!assignment.success && candidate.assignment !== undefined) {
    console.warn(
      "[settings] Reset the stored LLM tier/role assignment to the default: " +
        "it does not match the assignment schema.",
      assignment.error.issues
    );
  }
  return {
    connections,
    assignment: assignment.success ? assignment.data : defaultLLMSettings.assignment,
  };
}

function loadFromStorage(): SettingsState | null {
  if (typeof window === "undefined") return null;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored);
    // Merge with defaults to handle missing fields from older versions
    // Tolerantly drop the obsolete `parsed.ai` slice if it exists in
    // older localStorage payloads — Connections + Assignment supersede it.
    return {
      display: { ...defaultDisplaySettings, ...parsed.display },
      audio: { ...defaultAudioSettings, ...parsed.audio },
      imageGen: readImageGenSettingsSlice(parsed.imageGen),
      dev: { ...defaultDevSettings, ...parsed.dev },
      llm: readLLMSettingsSlice(parsed.llm),
    };
  } catch {
    return null;
  }
}

function saveToStorage(settings: SettingsState): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors (quota exceeded, etc.)
  }
}

// ============================================================================
// Context
// ============================================================================

const SettingsContext = createContext<SettingsContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface SettingsProviderProps {
  children: ReactNode;
  /** Initial settings override (for testing/SSR) */
  initialSettings?: Partial<SettingsState>;
  /** Callback when theme changes (for wiring to ThemeProvider) */
  onThemeChange?: (themeId: ThemePresetId) => void;
}

/**
 * SettingsProvider - Global settings state management
 *
 * Provides persistent settings with localStorage backup.
 * Designed to work alongside ThemeProvider from @mythxengine/glyphkit.
 *
 * @example
 * ```tsx
 * // In your root layout
 * <SettingsProvider onThemeChange={(id) => setTheme(id)}>
 *   <App />
 * </SettingsProvider>
 * ```
 */
export function SettingsProvider({
  children,
  initialSettings,
  onThemeChange,
}: SettingsProviderProps) {
  const [settings, setSettings] = useState<SettingsState>(() => ({
    display: { ...defaultDisplaySettings, ...initialSettings?.display },
    audio: { ...defaultAudioSettings, ...initialSettings?.audio },
    imageGen: { ...defaultImageGenSettings, ...initialSettings?.imageGen },
    dev: { ...defaultDevSettings, ...initialSettings?.dev },
    llm: {
      connections: initialSettings?.llm?.connections ?? defaultLLMSettings.connections,
      assignment: initialSettings?.llm?.assignment ?? defaultLLMSettings.assignment,
    },
  }));
  const [isLoaded, setIsLoaded] = useState(false);
  // Separate flag for the LLM-connections server hydration. The POST sync
  // below runs whenever settings.llm changes; if it fired during the empty
  // initial render (before GET /api/config/llm comes back) it would clobber
  // the server mirror with an empty payload. We only POST after this flag
  // flips, which happens once the GET settles or skips (no server / fetch
  // failed / already populated).
  const [llmHydrated, setLlmHydrated] = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    const stored = loadFromStorage();
    if (stored) {
      setSettings(stored);
    }
    setIsLoaded(true);
  }, []);

  // Persist to localStorage when settings change
  useEffect(() => {
    if (isLoaded) {
      saveToStorage(settings);
    }
  }, [settings, isLoaded]);

  // Notify theme changes
  useEffect(() => {
    if (isLoaded && onThemeChange) {
      onThemeChange(settings.display.theme);
    }
  }, [settings.display.theme, isLoaded, onThemeChange]);

  // Sync image gen config to the local server so entity-image-gen.ts can use it.
  useEffect(() => {
    if (!isLoaded) return;
    fetch("/api/config/imagegen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings.imageGen),
    }).catch(() => {});
  }, [isLoaded, settings.imageGen]);

  // Sync telemetry toggle to the runtime flag the OTel filter reads.
  useEffect(() => {
    if (!isLoaded) return;
    fetch("/api/config/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: settings.dev.telemetryEnabled }),
    }).catch(() => {});
  }, [isLoaded, settings.dev.telemetryEnabled]);

  // Hydrate LLM connections from server-side mirror on first load if local
  // has none. Covers fresh install on a new machine where the server already
  // has llm-connections.json from a prior run. Sets `llmHydrated` to true
  // when the GET completes (or fails) — the POST-sync effect below waits
  // on that flag so it can't clobber a populated server mirror with an
  // empty initial state.
  useEffect(() => {
    if (!isLoaded) return;
    if (settings.llm.connections.length > 0) {
      setLlmHydrated(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/config/llm");
        if (cancelled) return;
        if (res.ok) {
          const cfg = (await res.json()) as ConnectionsConfig | null;
          if (cancelled) return;
          if (cfg && (cfg.connections.length > 0 || Object.keys(cfg.assignment.roles).length > 0)) {
            setSettings((prev) => ({
              ...prev,
              llm: { connections: cfg.connections, assignment: cfg.assignment },
            }));
          }
        }
      } catch {
        // No server (Storybook, SSR), or fetch failed — stay with the local empty default.
      } finally {
        if (!cancelled) setLlmHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Intentional one-shot: only depend on `isLoaded`.
  }, [isLoaded]);

  // Sync LLM connections + assignment to the server-side mirror. Gated on
  // `llmHydrated` so we don't POST the empty initial state during the same
  // render cycle as the GET hydration — that race could clobber a populated
  // server mirror with `{ connections: [], roles: {} }`.
  useEffect(() => {
    if (!isLoaded || !llmHydrated) return;
    fetch("/api/config/llm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        version: 1,
        connections: settings.llm.connections,
        assignment: settings.llm.assignment,
      }),
    }).catch(() => {});
  }, [isLoaded, llmHydrated, settings.llm.connections, settings.llm.assignment]);

  const updateDisplay = useCallback((updates: Partial<DisplaySettings>) => {
    setSettings((prev) => ({
      ...prev,
      display: { ...prev.display, ...updates },
    }));
  }, []);

  const updateAudio = useCallback((updates: Partial<AudioSettings>) => {
    setSettings((prev) => ({
      ...prev,
      audio: { ...prev.audio, ...updates },
    }));
  }, []);

  const updateImageGen = useCallback((updates: Partial<ImageGenSettings>) => {
    setSettings((prev) => ({
      ...prev,
      imageGen: { ...prev.imageGen, ...updates },
    }));
  }, []);

  const updateDev = useCallback((updates: Partial<DevSettings>) => {
    setSettings((prev) => ({
      ...prev,
      dev: { ...prev.dev, ...updates },
    }));
  }, []);

  const setConnections = useCallback(
    (next: Connection[] | ((prev: Connection[]) => Connection[])) => {
      setSettings((prev) => {
        const nextConnections = typeof next === "function" ? next(prev.llm.connections) : next;
        return { ...prev, llm: { ...prev.llm, connections: nextConnections } };
      });
    },
    []
  );

  const setAssignment = useCallback((assignment: TierRoleAssignment) => {
    setSettings((prev) => ({ ...prev, llm: { ...prev.llm, assignment } }));
  }, []);

  // One enabled connection + unassigned tiers → fill those tiers from it
  // (#1351), so a fresh install's sole Claude Code connection actually
  // serves every role instead of falling through to the keyless legacy
  // config. Runs once hydration settles and whenever connections change —
  // never before hydration, or it would race the GET above. The POST effect
  // below mirrors the result to llm-connections.json. Only connections drive
  // it, so a tier the player deliberately clears isn't instantly refilled.
  useEffect(() => {
    if (!isLoaded || !llmHydrated) return;
    const next = autoAssignSoleConnection(settings.llm.connections, settings.llm.assignment);
    if (next) setAssignment(next);
    // Intentionally keyed on connections (and hydration), not assignment.
  }, [isLoaded, llmHydrated, settings.llm.connections, setAssignment]);

  const updateSettings = useCallback((updates: Partial<SettingsState>) => {
    setSettings((prev) => ({
      display: { ...prev.display, ...updates.display },
      audio: { ...prev.audio, ...updates.audio },
      imageGen: { ...prev.imageGen, ...updates.imageGen },
      dev: { ...prev.dev, ...updates.dev },
      llm: {
        connections: updates.llm?.connections ?? prev.llm.connections,
        assignment: updates.llm?.assignment ?? prev.llm.assignment,
      },
    }));
  }, []);

  const resetToDefaults = useCallback(() => {
    setSettings(defaultSettings);
  }, []);

  const exportSettings = useCallback(() => {
    return JSON.stringify(settings, null, 2);
  }, [settings]);

  const importSettings = useCallback((json: string): boolean => {
    try {
      const parsed = JSON.parse(json);
      const validated: SettingsState = {
        display: { ...defaultDisplaySettings, ...parsed.display },
        audio: { ...defaultAudioSettings, ...parsed.audio },
        imageGen: readImageGenSettingsSlice(parsed.imageGen),
        dev: { ...defaultDevSettings, ...parsed.dev },
        llm: readLLMSettingsSlice(parsed.llm),
      };
      setSettings(validated);
      return true;
    } catch {
      return false;
    }
  }, []);

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      isLoaded,
      updateDisplay,
      updateAudio,
      updateImageGen,
      updateDev,
      setConnections,
      setAssignment,
      updateSettings,
      resetToDefaults,
      exportSettings,
      importSettings,
    }),
    [
      settings,
      isLoaded,
      updateDisplay,
      updateAudio,
      updateImageGen,
      updateDev,
      setConnections,
      setAssignment,
      updateSettings,
      resetToDefaults,
      exportSettings,
      importSettings,
    ]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Hook to access settings context
 * @throws if used outside SettingsProvider
 */
export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return context;
}

/**
 * Non-throwing variant. Returns `null` when no SettingsProvider is
 * in the tree — used by display-shell components (AppShell,
 * GameSessionLayout) so vitest cases that render those without
 * setting up a provider still work. Real pages always have the
 * provider via `(frontend)/SettingsProviders.tsx`, so they get a
 * populated value.
 */
export function useSettingsOptional(): SettingsContextValue | null {
  return useContext(SettingsContext);
}

/**
 * Hook to access just the settings value (no actions)
 */
export function useSettingsValue(): SettingsState {
  return useSettings().settings;
}

/**
 * Hook to access display settings only
 */
export function useDisplaySettings(): DisplaySettings {
  return useSettings().settings.display;
}

/**
 * Hook to access audio settings only
 */
export function useAudioSettings(): AudioSettings {
  return useSettings().settings.audio;
}

/**
 * Hook to access image generation settings only
 */
export function useImageGenSettings(): ImageGenSettings {
  return useSettings().settings.imageGen;
}

/**
 * Hook to access LLM connections + assignment with their setters.
 */
export function useLLMConnectionsSettings(): {
  llm: LLMConnectionsSettings;
  setConnections: (next: Connection[] | ((prev: Connection[]) => Connection[])) => void;
  setAssignment: (assignment: TierRoleAssignment) => void;
} {
  const ctx = useSettings();
  return {
    llm: ctx.settings.llm,
    setConnections: ctx.setConnections,
    setAssignment: ctx.setAssignment,
  };
}
