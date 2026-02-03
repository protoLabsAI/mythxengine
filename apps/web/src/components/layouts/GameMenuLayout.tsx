"use client";

import { cn } from "@/lib/utils";
import { GameViewport, viewportPresets } from "./GameViewport";
import { ScreenFrame, type ScreenEffect } from "./ScreenFrame";

/**
 * Props for GameMenuLayout
 */
export interface GameMenuLayoutProps {
  /** Child content to render within the menu layout */
  children: React.ReactNode;
  /** Viewport preset configuration */
  preset?: keyof typeof viewportPresets;
  /** Screen effect overlay */
  screenEffect?: ScreenEffect;
  /** Frame variant for the viewport */
  frameVariant?: "none" | "simple" | "ornate" | "terminal";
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
 * // Title screen with ornate frame
 * <GameMenuLayout preset="standard" frameVariant="ornate">
 *   <TitleScreen />
 * </GameMenuLayout>
 *
 * // Status screen with subtle effect
 * <GameMenuLayout preset="standard" screenEffect="vignette">
 *   <DashboardContent />
 * </GameMenuLayout>
 * ```
 */
export function GameMenuLayout({
  children,
  preset = "standard",
  screenEffect = "none",
  frameVariant = "simple",
  className,
}: GameMenuLayoutProps) {
  const presetConfig = viewportPresets[preset];

  return (
    <GameViewport
      {...presetConfig}
      frameVariant={frameVariant}
      centerOnPage={true}
    >
      <ScreenFrame effect={screenEffect}>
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
