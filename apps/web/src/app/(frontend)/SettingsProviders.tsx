"use client";

import { ReactNode, useEffect } from "react";
import { ThemeProvider, themeRegistry, useTheme } from "@mythxengine/glyphkit";
import { GlyphMotionProvider } from "@mythxengine/glyphkit/motion";
import { SettingsProvider, useSettings } from "@/contexts/SettingsContext";
import { SettingsHotkeyProvider } from "@/components/settings";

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
 * - GlyphMotionProvider so GlyphKit core components animate (the design
 *   system's top-level chunk is motion-free; this injects framer-motion)
 * - SettingsContext for persistent settings (localStorage)
 * - SettingsHotkeyProvider for Cmd+, / Ctrl+, hotkey
 * - Role-based tab visibility (AI Config hidden for non-admins)
 * - Automatic theme sync between settings and ThemeProvider
 */
export function SettingsProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider themes={themeRegistry} defaultTheme="shadow-realm" storageKey="mythx-theme">
      <GlyphMotionProvider>
        <InnerProviders>{children}</InnerProviders>
      </GlyphMotionProvider>
    </ThemeProvider>
  );
}
