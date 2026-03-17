"use client";

import { GameSessionLayout } from "@/components/layouts";
import { ChatPage } from "@/components/chat";

/**
 * Client component wrapper for the /chat route.
 *
 * Wraps ChatPage in GameSessionLayout with retro viewport preset
 * for the 16-bit GlyphKit aesthetic.
 */
export function ChatPageClient() {
  return (
    <GameSessionLayout preset="retro" frameVariant="simple">
      <ChatPage />
    </GameSessionLayout>
  );
}
