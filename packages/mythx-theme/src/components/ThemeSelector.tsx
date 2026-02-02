"use client";

import { useTheme } from "../provider/ThemeProvider.js";
import type { ThemePresetId } from "../config/theme-config.js";
import { getThemeDisplayInfo } from "../registry/theme-registry.js";

/**
 * Genre icons for theme display
 */
const genreIcons: Record<string, string> = {
  fantasy: "\u2694\uFE0F", // Crossed swords
  scifi: "\uD83E\uDD16", // Robot
  paranoia: "\uD83D\uDC41\uFE0F", // Eye
  horror: "\uD83D\uDC80", // Skull
  dungeon: "\uD83C\uDFF0", // Castle
};

/**
 * Theme selector component props
 */
interface ThemeSelectorProps {
  /** Custom class name */
  className?: string;
  /** Show genre icons */
  showIcons?: boolean;
  /** Compact mode (dropdown vs buttons) */
  compact?: boolean;
  /** Callback when theme changes */
  onThemeChange?: (themeId: ThemePresetId) => void;
}

/**
 * Theme Selector Component
 *
 * Allows users to switch between the 5 genre themes.
 * Mobile-first with 44px minimum touch targets.
 *
 * @example
 * ```tsx
 * <ThemeSelector />
 * <ThemeSelector compact showIcons />
 * ```
 */
export function ThemeSelector({
  className = "",
  showIcons = true,
  compact = false,
  onThemeChange,
}: ThemeSelectorProps) {
  const { themeId, setTheme } = useTheme();
  const themes = getThemeDisplayInfo();

  const handleThemeChange = (id: ThemePresetId) => {
    setTheme(id);
    onThemeChange?.(id);
  };

  if (compact) {
    return (
      <select
        value={themeId}
        onChange={(e) => handleThemeChange(e.target.value as ThemePresetId)}
        aria-label="Select theme"
        className={`
          bg-[var(--surface-primary,#16161e)]
          text-[var(--foreground-primary,#f0f0f5)]
          border-2 border-[var(--color-primary-500)]
          px-4 py-3
          min-h-[44px]
          font-[var(--font-pixel)]
          text-sm
          cursor-pointer
          focus-visible:outline-2 focus-visible:outline-offset-2
          focus-visible:outline-[var(--color-accent-500)]
          ${className}
        `}
        style={{
          imageRendering: "pixelated",
        }}
      >
        {themes.map((theme) => (
          <option key={theme.id} value={theme.id}>
            {showIcons ? `${genreIcons[theme.genre] || ""} ` : ""}
            {theme.displayName}
          </option>
        ))}
      </select>
    );
  }

  return (
    <div
      className={`flex flex-wrap gap-2 ${className}`}
      role="group"
      aria-label="Theme selection"
    >
      {themes.map((theme) => (
        <button
          key={theme.id}
          onClick={() => handleThemeChange(theme.id)}
          aria-pressed={themeId === theme.id}
          className={`
            px-4 py-3
            min-h-[44px]
            border-2
            font-[var(--font-pixel)]
            text-xs
            transition-none
            focus-visible:outline-2 focus-visible:outline-offset-2
            focus-visible:outline-[var(--color-accent-500)]
            ${
              themeId === theme.id
                ? "bg-[var(--color-primary-500)] text-[var(--background-primary)] border-[var(--color-accent-500)]"
                : "bg-[var(--surface-primary,#16161e)] text-[var(--foreground-primary,#f0f0f5)] border-[var(--color-primary-700,#645574)] hover:border-[var(--color-primary-500)]"
            }
          `}
          style={{
            boxShadow:
              themeId === theme.id
                ? "var(--shadow-raised, 2px 2px 0 rgba(0,0,0,0.8))"
                : "var(--shadow-inset, inset 2px 2px 0 rgba(0,0,0,0.5))",
          }}
        >
          {showIcons && (
            <span className="mr-2" aria-hidden="true">{genreIcons[theme.genre] || ""}</span>
          )}
          {theme.displayName}
        </button>
      ))}
    </div>
  );
}

/**
 * Minimal theme toggle (cycles through themes)
 * Accessible icon button with proper labeling.
 */
export function ThemeToggle({
  className = "",
}: {
  className?: string;
}) {
  const { themeId, setTheme, theme } = useTheme();
  const themeIds = getThemeDisplayInfo().map((t) => t.id);

  const cycleTheme = () => {
    const currentIndex = themeIds.indexOf(themeId);
    const nextIndex = (currentIndex + 1) % themeIds.length;
    setTheme(themeIds[nextIndex]);
  };

  return (
    <button
      onClick={cycleTheme}
      aria-label={`Current theme: ${theme.displayName}. Click to cycle themes.`}
      className={`
        min-w-[44px] min-h-[44px]
        px-3 py-2
        border-2 border-[var(--color-primary-500)]
        bg-[var(--surface-primary,#16161e)]
        text-[var(--foreground-primary,#f0f0f5)]
        font-[var(--font-pixel)]
        text-base
        focus-visible:outline-2 focus-visible:outline-offset-2
        focus-visible:outline-[var(--color-accent-500)]
        ${className}
      `}
      style={{
        boxShadow: "var(--shadow-raised, 2px 2px 0 rgba(0,0,0,0.8))",
      }}
    >
      <span aria-hidden="true">{genreIcons[theme.genre] || "\uD83C\uDFA8"}</span>
    </button>
  );
}
