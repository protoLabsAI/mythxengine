"use client";

import { cn } from "@/lib/utils";
import { useAppliedDisplaySettings } from "@/hooks/use-display-settings";
import { GameViewport, viewportPresets } from "./GameViewport";
import { ScreenFrame, type ScreenEffect } from "./ScreenFrame";

/**
 * Props for GameMenuLayout
 */
export interface GameMenuLayoutProps {
  /** Child content to render within the menu layout */
  children: React.ReactNode;
  /** Use display settings from SettingsContext (overrides other props) */
  useSettings?: boolean;
  /** Viewport preset configuration */
  preset?: keyof typeof viewportPresets;
  /** Screen effect overlay */
  screenEffect?: ScreenEffect;
  /** Enable scanlines */
  scanlines?: boolean;
  /** Enable all effects */
  effectsEnabled?: boolean;
  /** Frame variant for the viewport */
  frameVariant?: "none" | "simple" | "ornate" | "terminal";
  /** Center on page */
  centerOnPage?: boolean;
  /** Additional CSS classes for the inner content wrapper */
  className?: string;
}

/**
 * Inner component that reads from SettingsContext.
 * Separated so the useSettings hook is only called when the provider exists.
 */
function GameMenuLayoutWithSettings({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const settingsProps = useAppliedDisplaySettings();

  return (
    <GameViewport
      maxWidth={settingsProps.viewport.maxWidth}
      maxHeight={settingsProps.viewport.maxHeight}
      aspectRatio={settingsProps.viewport.aspectRatio}
      frameVariant={settingsProps.viewport.frameVariant}
      centerOnPage={settingsProps.viewport.centerOnPage}
    >
      <ScreenFrame
        effect={settingsProps.screenFrame.effect}
        scanlines={settingsProps.screenFrame.scanlines}
        effectsEnabled={settingsProps.screenFrame.effectsEnabled}
      >
        <div
          className={cn(
            "h-full w-full flex flex-col bg-[var(--background)] overflow-hidden",
            className
          )}
        >
          {children}
        </div>
      </ScreenFrame>
    </GameViewport>
  );
}

/**
 * GameMenuLayout - Wrapper for menu and navigation screens
 *
 * Simpler than GameSessionLayout, used for hub pages like:
 * - Home (title screen)
 * - Dashboard (status/save screen)
 * - Play Hub (multiplayer lobby)
 * - Worlds (world map)
 * - Generate (world forge)
 *
 * Layout hierarchy:
 * ```
 * GameViewport → ScreenFrame → content
 * ```
 *
 * @example
 * ```tsx
 * // Using global settings (requires SettingsProvider ancestor)
 * <GameMenuLayout useSettings>
 *   <TitleScreen />
 * </GameMenuLayout>
 *
 * // Manual props (no provider needed — works in Storybook)
 * <GameMenuLayout preset="standard" screenEffect="vignette" frameVariant="ornate">
 *   <DashboardContent />
 * </GameMenuLayout>
 * ```
 */
export function GameMenuLayout({
  children,
  useSettings: useSettingsFromContext = false,
  preset = "retro",
  screenEffect = "none",
  scanlines = false,
  effectsEnabled = true,
  frameVariant = "simple",
  centerOnPage = true,
  className,
}: GameMenuLayoutProps) {
  // When useSettings is true, delegate to the settings-aware inner component
  // which calls useAppliedDisplaySettings() (requires SettingsProvider)
  if (useSettingsFromContext) {
    return (
      <GameMenuLayoutWithSettings className={className}>
        {children}
      </GameMenuLayoutWithSettings>
    );
  }

  // Use prop values directly — no SettingsProvider required
  const presetValues = viewportPresets[preset];

  return (
    <GameViewport
      maxWidth={presetValues.maxWidth}
      maxHeight={presetValues.maxHeight}
      aspectRatio={presetValues.aspectRatio}
      frameVariant={frameVariant}
      centerOnPage={centerOnPage}
    >
      <ScreenFrame
        effect={screenEffect}
        scanlines={scanlines}
        effectsEnabled={effectsEnabled}
      >
        <div
          className={cn(
            "h-full w-full flex flex-col bg-[var(--background)] overflow-hidden",
            className
          )}
        >
          {children}
        </div>
      </ScreenFrame>
    </GameViewport>
  );
}

export default GameMenuLayout;
