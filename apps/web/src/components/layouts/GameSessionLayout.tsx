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
 * Inner component that reads from SettingsContext.
 * Separated so the useSettings hook is only called when the provider exists.
 */
function GameSessionLayoutWithSettings({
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
 * // Using global settings (requires SettingsProvider ancestor)
 * <GameSessionLayout useSettings>
 *   <SplitLayout ... />
 * </GameSessionLayout>
 *
 * // Manual props (no provider needed — works in Storybook)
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
  // When useSettings is true, delegate to the settings-aware inner component
  // which calls useAppliedDisplaySettings() (requires SettingsProvider)
  if (useSettingsFromContext) {
    return (
      <GameSessionLayoutWithSettings className={className}>
        {children}
      </GameSessionLayoutWithSettings>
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
