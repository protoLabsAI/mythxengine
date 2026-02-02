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
import type {
  PixelThemeConfig,
  ColorScheme,
  ThemePresetId,
  TransitionVariant,
} from "../config/theme-config.js";
import { generateCSSVariables } from "../generator/css-generator.js";

/**
 * Theme context value
 */
interface ThemeContextValue {
  /** Current theme configuration */
  theme: PixelThemeConfig;
  /** Current theme preset ID */
  themeId: ThemePresetId;
  /** Current color scheme (dark/light) - defaults to dark */
  colorScheme: ColorScheme;
  /** Set the active theme by ID */
  setTheme: (themeId: ThemePresetId) => void;
  /** Set the color scheme (hidden from most UI) */
  setColorScheme: (scheme: ColorScheme) => void;
  /** Active transition variant */
  transition: TransitionVariant;
  /** Set transition variant */
  setTransition: (variant: TransitionVariant) => void;
  /** Whether theme is loaded */
  isLoaded: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Theme provider props
 */
interface ThemeProviderProps {
  /** Child components */
  children: ReactNode;
  /** Registry of available themes */
  themes: Record<ThemePresetId, PixelThemeConfig>;
  /** Default theme ID */
  defaultTheme?: ThemePresetId;
  /** Default color scheme (defaults to "dark") */
  defaultColorScheme?: ColorScheme;
  /** Default transition variant */
  defaultTransition?: TransitionVariant;
  /** Storage key for persisting theme preference */
  storageKey?: string;
}

/**
 * MythxEngine Theme Provider
 *
 * Provides dark-mode-first theming with pixel-perfect styling.
 * Note: System preference (prefers-color-scheme) is intentionally ignored.
 *
 * @example
 * ```tsx
 * import { ThemeProvider, themeRegistry } from "@rpg-mcp/mythx-theme";
 *
 * function App() {
 *   return (
 *     <ThemeProvider themes={themeRegistry}>
 *       <YourApp />
 *     </ThemeProvider>
 *   );
 * }
 * ```
 */
export function ThemeProvider({
  children,
  themes,
  defaultTheme = "kingdom-quest",
  defaultColorScheme = "dark", // Dark mode by default
  defaultTransition = "none",
  storageKey = "mythx-theme",
}: ThemeProviderProps) {
  const [themeId, setThemeId] = useState<ThemePresetId>(defaultTheme);
  const [colorScheme, setColorSchemeState] = useState<ColorScheme>(defaultColorScheme);
  const [transition, setTransition] = useState<TransitionVariant>(defaultTransition);
  const [isLoaded, setIsLoaded] = useState(false);

  // Load persisted theme preference on mount
  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.themeId && themes[parsed.themeId as ThemePresetId]) {
          setThemeId(parsed.themeId);
        }
        // Only restore color scheme if explicitly saved
        if (parsed.colorScheme === "light" || parsed.colorScheme === "dark") {
          setColorSchemeState(parsed.colorScheme);
        }
        if (parsed.transition) {
          setTransition(parsed.transition);
        }
      }
    } catch {
      // Ignore storage errors
    }

    setIsLoaded(true);
  }, [storageKey, themes]);

  // Persist theme preference
  const persistPreference = useCallback(
    (newThemeId: ThemePresetId, newColorScheme: ColorScheme, newTransition: TransitionVariant) => {
      if (typeof window === "undefined") return;
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({
            themeId: newThemeId,
            colorScheme: newColorScheme,
            transition: newTransition,
          })
        );
      } catch {
        // Ignore storage errors
      }
    },
    [storageKey]
  );

  // Set theme with optional transition animation
  const setTheme = useCallback(
    (newThemeId: ThemePresetId) => {
      if (!themes[newThemeId]) {
        console.warn(`Theme "${newThemeId}" not found in registry`);
        return;
      }

      setThemeId(newThemeId);
      persistPreference(newThemeId, colorScheme, transition);
    },
    [themes, colorScheme, transition, persistPreference]
  );

  // Set color scheme (hidden from most UI - POC only)
  const setColorScheme = useCallback(
    (scheme: ColorScheme) => {
      setColorSchemeState(scheme);
      persistPreference(themeId, scheme, transition);
    },
    [themeId, transition, persistPreference]
  );

  // Set transition variant
  const setTransitionVariant = useCallback(
    (variant: TransitionVariant) => {
      setTransition(variant);
      persistPreference(themeId, colorScheme, variant);
    },
    [themeId, colorScheme, persistPreference]
  );

  // Get current theme config
  const theme = useMemo(() => themes[themeId], [themes, themeId]);

  // Generate CSS variables
  const cssVariables = useMemo(
    () => generateCSSVariables(theme, colorScheme),
    [theme, colorScheme]
  );

  // Apply theme to document
  useEffect(() => {
    if (typeof document === "undefined") return;

    const root = document.documentElement;

    // Set data attributes
    root.setAttribute("data-theme", themeId);
    root.setAttribute("data-color-scheme", colorScheme);
    root.setAttribute("data-genre", theme.genre);

    // Force dark color scheme
    root.style.colorScheme = colorScheme;

    // Apply CSS variables
    Object.entries(cssVariables).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    // Apply pixel-perfect rendering
    root.style.setProperty("image-rendering", "pixelated");
    root.style.setProperty("-webkit-font-smoothing", "none");
    root.style.setProperty("-moz-osx-font-smoothing", "unset");

    // Add effects classes based on theme
    root.classList.remove(
      "effect-scanlines",
      "effect-crt",
      "effect-vignette",
      "effect-torch",
      "effect-glitch"
    );

    theme.pixel.effects.forEach((effect) => {
      if (effect !== "none") {
        if (effect === "crt-glow") {
          root.classList.add("effect-crt");
        } else if (effect === "torch-flicker") {
          root.classList.add("effect-torch");
        } else {
          root.classList.add(`effect-${effect}`);
        }
      }
    });

    return () => {
      // Cleanup CSS variables on unmount
      Object.keys(cssVariables).forEach((key) => {
        root.style.removeProperty(key);
      });
    };
  }, [themeId, colorScheme, theme, cssVariables]);

  const contextValue = useMemo<ThemeContextValue>(
    () => ({
      theme,
      themeId,
      colorScheme,
      setTheme,
      setColorScheme,
      transition,
      setTransition: setTransitionVariant,
      isLoaded,
    }),
    [theme, themeId, colorScheme, setTheme, setColorScheme, transition, setTransitionVariant, isLoaded]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
}

/**
 * Hook to access theme context
 *
 * @throws Error if used outside ThemeProvider
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { theme, setTheme, themeId } = useTheme();
 *
 *   return (
 *     <button onClick={() => setTheme("neon-terminal")}>
 *       Current: {theme.displayName}
 *     </button>
 *   );
 * }
 * ```
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

/**
 * Hook to get current theme without throwing
 * Returns null if used outside provider
 */
export function useThemeOptional(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
