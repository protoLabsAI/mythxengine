import React, { useEffect } from "react";
import type { Decorator } from "@storybook/react";

/**
 * Theme configurations for CSS variable injection
 */
const themeConfigs: Record<string, {
  name: string;
  genre: string;
  effects: string[];
  colors: {
    dark: Record<string, string>;
  };
}> = {
  "kingdom-quest": {
    name: "kingdom-quest",
    genre: "fantasy",
    effects: [],
    colors: {
      dark: {
        "--primary": "#9686ab",
        "--primary-foreground": "#0a0a0c",
        "--accent": "#d4a72c",
        "--accent-foreground": "#0a0a0c",
        "--secondary": "#8b6914",
        "--success": "#2d7a30",
        "--error": "#c73030",
        "--warning": "#d4a72c",
        "--info": "#6686ab",
        "--background": "#0a0a0c",
        "--background-secondary": "#12121a",
        "--background-tertiary": "#1a1a24",
        "--foreground": "#f0f0f5",
        "--foreground-secondary": "#c0c0d0",
        "--foreground-muted": "#808090",
        "--surface": "#16161e",
        "--surface-elevated": "#1e1e28",
      },
    },
  },
  "neon-terminal": {
    name: "neon-terminal",
    genre: "scifi",
    effects: ["scanlines", "crt"],
    colors: {
      dark: {
        "--primary": "#00d4ff",
        "--primary-foreground": "#0a0a10",
        "--accent": "#ff00ff",
        "--accent-foreground": "#0a0a10",
        "--secondary": "#00ff66",
        "--success": "#00ff66",
        "--error": "#ff3366",
        "--warning": "#ffff00",
        "--info": "#00d4ff",
        "--background": "#0a0a10",
        "--background-secondary": "#0f0f18",
        "--background-tertiary": "#141420",
        "--foreground": "#e0f0ff",
        "--foreground-secondary": "#a0c0e0",
        "--foreground-muted": "#607090",
        "--surface": "#10101a",
        "--surface-elevated": "#181828",
      },
    },
  },
  "alpha-complex": {
    name: "alpha-complex",
    genre: "paranoia",
    effects: [],
    colors: {
      dark: {
        "--primary": "#cc0000",
        "--primary-foreground": "#ffffff",
        "--accent": "#ffcc00",
        "--accent-foreground": "#1a1a1a",
        "--secondary": "#ffffff",
        "--success": "#00cc00",
        "--error": "#cc0000",
        "--warning": "#ff6600",
        "--info": "#0066cc",
        "--background": "#1a1a1a",
        "--background-secondary": "#222222",
        "--background-tertiary": "#2a2a2a",
        "--foreground": "#ffffff",
        "--foreground-secondary": "#cccccc",
        "--foreground-muted": "#888888",
        "--surface": "#202020",
        "--surface-elevated": "#282828",
      },
    },
  },
  "shadow-realm": {
    name: "shadow-realm",
    genre: "horror",
    effects: ["vignette"],
    colors: {
      dark: {
        "--primary": "#8b2942",
        "--primary-foreground": "#e0d8d8",
        "--accent": "#4a8b2a",
        "--accent-foreground": "#0a0808",
        "--secondary": "#3d2944",
        "--success": "#4a8b2a",
        "--error": "#8b2942",
        "--warning": "#8b6914",
        "--info": "#4a4a58",
        "--background": "#0a0808",
        "--background-secondary": "#0f0c0c",
        "--background-tertiary": "#141010",
        "--foreground": "#e0d8d8",
        "--foreground-secondary": "#a09090",
        "--foreground-muted": "#605858",
        "--surface": "#0e0a0a",
        "--surface-elevated": "#161212",
      },
    },
  },
  "deep-dungeon": {
    name: "deep-dungeon",
    genre: "dungeon",
    effects: ["torch"],
    colors: {
      dark: {
        "--primary": "#4a4a58",
        "--primary-foreground": "#d8d0c8",
        "--accent": "#e07020",
        "--accent-foreground": "#08080a",
        "--secondary": "#6a5a4a",
        "--success": "#40804a",
        "--error": "#a03030",
        "--warning": "#e07020",
        "--info": "#4a6080",
        "--background": "#08080a",
        "--background-secondary": "#0e0e12",
        "--background-tertiary": "#14141a",
        "--foreground": "#d8d0c8",
        "--foreground-secondary": "#a09890",
        "--foreground-muted": "#686058",
        "--surface": "#0c0c10",
        "--surface-elevated": "#141418",
      },
    },
  },
};

/**
 * Apply theme to document
 */
function applyTheme(themeId: string, colorScheme: string) {
  const config = themeConfigs[themeId] || themeConfigs["kingdom-quest"];
  const root = document.documentElement;

  // Set data attributes
  root.setAttribute("data-theme", config.name);
  root.setAttribute("data-color-scheme", colorScheme);
  root.setAttribute("data-genre", config.genre);

  // Apply color scheme
  root.style.colorScheme = colorScheme;

  // Apply CSS variables
  const colors = config.colors.dark;
  Object.entries(colors).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });

  // Apply pixel-perfect rendering
  root.style.setProperty("image-rendering", "pixelated");

  // Remove all effect classes
  root.classList.remove(
    "effect-scanlines",
    "effect-crt",
    "effect-vignette",
    "effect-torch",
    "effect-glitch"
  );

  // Add effect classes for this theme
  config.effects.forEach((effect) => {
    root.classList.add(`effect-${effect}`);
  });
}

/**
 * Theme decorator for Storybook
 * Applies the selected theme to all stories
 */
export const withTheme: Decorator = (Story, context) => {
  const themeId = context.globals.theme || "kingdom-quest";
  const colorScheme = context.globals.colorScheme || "dark";

  useEffect(() => {
    applyTheme(themeId, colorScheme);
  }, [themeId, colorScheme]);

  // Also apply immediately for initial render
  if (typeof document !== "undefined") {
    applyTheme(themeId, colorScheme);
  }

  return (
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
  );
};
