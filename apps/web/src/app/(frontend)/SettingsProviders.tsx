"use client";

import { ReactNode, useEffect } from "react";
import { ThemeProvider, themeRegistry, useTheme } from "@rpg-mcp/mythx-theme";
import { SettingsProvider, useSettings } from "@/contexts/SettingsContext";
import { SettingsHotkeyProvider } from "@/components/settings";

/**
 * Default AI models available in the app
 */
const DEFAULT_AI_MODELS = [
  { id: "gpt-4", name: "GPT-4", description: "Most capable OpenAI model" },
  { id: "gpt-4-turbo", name: "GPT-4 Turbo", description: "Faster GPT-4 variant" },
  { id: "gpt-3.5-turbo", name: "GPT-3.5 Turbo", description: "Fast and cost-effective" },
  { id: "claude-3-opus", name: "Claude 3 Opus", description: "Most capable Anthropic model" },
  { id: "claude-3-sonnet", name: "Claude 3 Sonnet", description: "Balanced performance" },
];

/**
 * Syncs settings context with theme provider
 * Must be a child of both ThemeProvider and SettingsProvider
 */
function ThemeSync({ children }: { children: ReactNode }) {
  const { settings, isLoaded: settingsLoaded } = useSettings();
  const { setTheme, themeId, isLoaded: themeLoaded } = useTheme();

  // Sync settings theme to ThemeProvider when settings load
  useEffect(() => {
    if (settingsLoaded && themeLoaded && settings.display.theme !== themeId) {
      setTheme(settings.display.theme);
    }
  }, [settingsLoaded, themeLoaded, settings.display.theme, themeId, setTheme]);

  return <>{children}</>;
}

/**
 * Inner providers that require ThemeProvider context
 */
function InnerProviders({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();

  return (
    <SettingsProvider onThemeChange={setTheme}>
      <ThemeSync>
        <SettingsHotkeyProvider
          aiModels={DEFAULT_AI_MODELS}
          audioAvailable={false}
          onResetDefaults={() => {
            console.log("[Settings] Reset to defaults");
          }}
        >
          {children}
        </SettingsHotkeyProvider>
      </ThemeSync>
    </SettingsProvider>
  );
}

/**
 * Global settings providers for the frontend
 *
 * Provides:
 * - ThemeProvider for CSS variable theming (from mythx-theme)
 * - SettingsContext for persistent settings (localStorage)
 * - SettingsHotkeyProvider for Cmd+, / Ctrl+, hotkey
 * - Role-based tab visibility (AI Config hidden for non-admins)
 * - Automatic theme sync between settings and ThemeProvider
 */
export function SettingsProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider
      themes={themeRegistry}
      defaultTheme="shadow-realm"
      storageKey="mythx-theme"
    >
      <InnerProviders>{children}</InnerProviders>
    </ThemeProvider>
  );
}
