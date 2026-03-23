"use client";

/**
 * GameLoopView — Scene panel connected to the game loop
 *
 * Wraps the ScenePanel component and connects it to the game loop's
 * sendMessage callback, enabling click-to-navigate functionality.
 *
 * Intended as a drop-in replacement for ArtifactPanel in the split-pane
 * SoloView layout.
 */

import type { UIMessage } from "ai";
import { ScenePanel } from "@/components/game/ScenePanel";
import { cn } from "@/lib/utils";

export interface GameLoopViewProps {
  /** AI SDK messages — passed to ScenePanel for scene state extraction */
  messages: UIMessage[];
  /** Send a message to the game loop agent */
  sendMessage: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GameLoopView - Connects the ScenePanel to the active game loop.
 *
 * Provides real-time scene display driven by AI tool call history and
 * game state context. Navigation options trigger move actions via sendMessage.
 *
 * Usage (in SoloView layout, replacing ArtifactPanel):
 * ```tsx
 * <GameLoopView
 *   messages={messages}
 *   sendMessage={sendMessage}
 *   className="h-full"
 * />
 * ```
 */
export function GameLoopView({ messages, sendMessage, className }: GameLoopViewProps) {
  return (
    <ScenePanel
      messages={messages}
      sendMessage={sendMessage}
      className={cn("h-full", className)}
    />
  );
}
