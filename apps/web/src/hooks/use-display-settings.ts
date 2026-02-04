"use client";

import { useMemo } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { viewportPresets, type GameViewportProps } from "@/components/layouts/GameViewport";
import type { ScreenEffect } from "@/components/layouts/ScreenFrame";

/**
 * Props for GameViewport derived from display settings
 */
export interface ViewportSettingsProps {
  maxWidth: number;
  maxHeight: number;
  aspectRatio: GameViewportProps["aspectRatio"];
  frameVariant: GameViewportProps["frameVariant"];
  centerOnPage: boolean;
}

/**
 * Props for ScreenFrame derived from display settings
 */
export interface ScreenFrameSettingsProps {
  effect: ScreenEffect;
  scanlines: boolean;
  effectsEnabled: boolean;
}

/**
 * Combined display settings for layout components
 */
export interface AppliedDisplaySettings {
  /** Props to spread on GameViewport */
  viewport: ViewportSettingsProps;
  /** Props to spread on ScreenFrame */
  screenFrame: ScreenFrameSettingsProps;
  /** Whether settings are loaded */
  isLoaded: boolean;
}

/**
 * Hook to get display settings formatted for layout components
 *
 * Converts settings from SettingsContext into props ready to use
 * with GameViewport and ScreenFrame components.
 *
 * @example
 * ```tsx
 * function GameLayout({ children }) {
 *   const { viewport, screenFrame } = useAppliedDisplaySettings();
 *
 *   return (
 *     <GameViewport {...viewport}>
 *       <ScreenFrame {...screenFrame}>
 *         {children}
 *       </ScreenFrame>
 *     </GameViewport>
 *   );
 * }
 * ```
 */
export function useAppliedDisplaySettings(): AppliedDisplaySettings {
  const { settings, isLoaded } = useSettings();
  const display = settings.display;

  return useMemo(() => {
    // Get viewport preset values
    const preset = viewportPresets[display.viewport] ?? viewportPresets.standard;

    return {
      viewport: {
        maxWidth: preset.maxWidth,
        maxHeight: preset.maxHeight,
        aspectRatio: preset.aspectRatio,
        frameVariant: display.frameVariant,
        centerOnPage: display.centerOnPage,
      },
      screenFrame: {
        effect: display.screenEffect,
        scanlines: display.scanlinesEnabled,
        effectsEnabled: display.effectsEnabled,
      },
      isLoaded,
    };
  }, [display, isLoaded]);
}

/**
 * Hook to get just viewport props
 */
export function useViewportSettings(): ViewportSettingsProps {
  const { viewport } = useAppliedDisplaySettings();
  return viewport;
}

/**
 * Hook to get just screen frame props
 */
export function useScreenFrameSettings(): ScreenFrameSettingsProps {
  const { screenFrame } = useAppliedDisplaySettings();
  return screenFrame;
}
