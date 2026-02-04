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
 * // Using global settings (recommended)
 * <GameMenuLayout useSettings>
 *   <TitleScreen />
 * </GameMenuLayout>
 *
 * // Manual props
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
  // Get settings from context if enabled
  const settingsProps = useAppliedDisplaySettings();

  // Use settings from context or props
  const viewportProps = useSettingsFromContext
    ? settingsProps.viewport
    : {
        ...viewportPresets[preset],
        frameVariant,
        centerOnPage,
      };

  const frameProps = useSettingsFromContext
    ? settingsProps.screenFrame
    : {
        effect: screenEffect,
        scanlines,
        effectsEnabled,
      };

  return (
    <GameViewport
      maxWidth={viewportProps.maxWidth}
      maxHeight={viewportProps.maxHeight}
      aspectRatio={viewportProps.aspectRatio}
      frameVariant={viewportProps.frameVariant}
      centerOnPage={viewportProps.centerOnPage}
    >
      <ScreenFrame
        effect={frameProps.effect}
        scanlines={frameProps.scanlines}
        effectsEnabled={frameProps.effectsEnabled}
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
