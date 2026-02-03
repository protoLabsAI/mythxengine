"use client";

import { cn } from "@/lib/utils";
import { GameViewport, viewportPresets } from "./GameViewport";
import { ScreenFrame, type ScreenEffect } from "./ScreenFrame";

/**
 * Props for GameSessionLayout
 */
export interface GameSessionLayoutProps {
  /** Child content to render within the session layout */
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
 * // Standard game session
 * <GameSessionLayout preset="standard" screenEffect="scanlines">
 *   <SplitLayout
 *     statusRail={<StatusRailContent />}
 *     mainContent={<MainStage />}
 *     commandBar={<CommandBar />}
 *   />
 * </GameSessionLayout>
 *
 * // Retro 4:3 with CRT effect
 * <GameSessionLayout preset="retro" screenEffect="crt" frameVariant="ornate">
 *   <YourGameContent />
 * </GameSessionLayout>
 * ```
 */
export function GameSessionLayout({
  children,
  preset = "standard",
  screenEffect = "none",
  frameVariant = "simple",
  className,
}: GameSessionLayoutProps) {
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
