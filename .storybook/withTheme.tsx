import React, { useEffect } from "react";
import type { Decorator } from "@storybook/react";
import {
  ThemeProvider,
  themeRegistry,
  useTheme,
  type ThemePresetId,
  type ColorScheme,
} from "@mythxengine/glyphkit";

const DEFAULT_THEME: ThemePresetId = "cassette-retro";

/**
 * Bridges the Storybook toolbar globals to the GlyphKit ThemeProvider.
 *
 * IMPORTANT: there is intentionally NO local copy of theme colors here. Storybook
 * renders through the exact same ThemeProvider + `themeRegistry` the app uses, so
 * theme data can never drift from the design-system source of truth. Adding a new
 * preset to the registry is enough — it shows up here automatically.
 */
function ThemeSync({
  themeId,
  colorScheme,
  children,
}: {
  themeId: ThemePresetId;
  colorScheme: ColorScheme;
  children: React.ReactNode;
}) {
  const { setTheme, setColorScheme } = useTheme();
  useEffect(() => {
    setTheme(themeId);
  }, [themeId, setTheme]);
  useEffect(() => {
    setColorScheme(colorScheme);
  }, [colorScheme, setColorScheme]);
  return <>{children}</>;
}

/**
 * Theme decorator for Storybook — drives the real GlyphKit ThemeProvider from the
 * toolbar globals (theme + colorScheme), so every story renders with production
 * theming and live theme/effect switching.
 */
export const withTheme: Decorator = (Story, context) => {
  const themeId = (context.globals.theme as ThemePresetId) || DEFAULT_THEME;
  const colorScheme = (context.globals.colorScheme as ColorScheme) || "dark";

  return (
    <ThemeProvider
      themes={themeRegistry}
      defaultTheme={themeId}
      defaultColorScheme={colorScheme}
      storageKey="glyphkit-storybook"
    >
      <ThemeSync themeId={themeId} colorScheme={colorScheme}>
        <div
          style={{
            backgroundColor: "var(--background)",
            color: "var(--foreground)",
            padding: "2rem",
            minHeight: "200px",
            fontFamily: "var(--font-body)",
          }}
        >
          <Story />
        </div>
      </ThemeSync>
    </ThemeProvider>
  );
};
