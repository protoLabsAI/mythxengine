"use client";

import { cn } from "@/lib/utils";
import { useAppliedDisplaySettings } from "@/hooks/use-display-settings";
import { GameViewport, viewportPresets } from "./GameViewport";
import { ScreenFrame, type ScreenEffect } from "./ScreenFrame";

/**
 * Props for GameSessionLayout
 */
export interface GameSessionLayoutProps {
  /** Child content to render within the session layout */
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
 * GameSessionLayout - Wrapper for active game sessions
 *
 * Combines GameViewport + ScreenFrame for the complete game session
 * experience. Used for /solo/[sessionId] and multiplayer session pages.
 *
 * Layout hierarchy:
 * ```
 * GameViewport → ScreenFrame → content (typically SplitLayout)
 * ```
 *
 * The viewport constrains the game to a maximum size and aspect ratio,
 * preventing the layout from stretching across large displays while
 * maintaining the retro 16-bit aesthetic.
 *
 * @example
 * ```tsx
 * // Using global settings (recommended)
 * <GameSessionLayout useSettings>
 *   <SplitLayout ... />
 * </GameSessionLayout>
 *
 * // Manual props
 * <GameSessionLayout preset="retro" screenEffect="crt" scanlines>
 *   <YourGameContent />
 * </GameSessionLayout>
 * ```
 */
export function GameSessionLayout({
  children,
  useSettings: useSettingsFromContext = false,
  preset = "retro",
  screenEffect = "none",
  scanlines = false,
  effectsEnabled = true,
  frameVariant = "simple",
  centerOnPage = true,
  className,
}: GameSessionLayoutProps) {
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
            "h-full w-full flex flex-col bg-[var(--background)]",
            className
          )}
        >
          {children}
        </div>
      </ScreenFrame>
    </GameViewport>
  );
}

export default GameSessionLayout;
