"use client";

import React, { useRef, useEffect } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useRpgAgent, useGameStateSync } from "@/hooks";
import type { AIPartyMember } from "@/components/game/AIPartyMemberCard";
import { SoloView } from "./SoloView";

// ============================================================================
// Loading and Error States
// ============================================================================

/**
 * Loading state component
 */
function LoadingState({ message }: { message: string }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
        <span className="text-[var(--foreground-muted)] text-sm font-pixel">{message}</span>
      </div>
    </div>
  );
}

/**
 * Error state component
 */
function ErrorState({ message, detail }: { message: string; detail?: string }) {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 max-w-md text-center p-6">
        <span className="text-[var(--destructive)] text-sm font-pixel">{message}</span>
        {detail && <span className="text-[var(--foreground-muted)] text-xs">{detail}</span>}
      </div>
    </div>
  );
}

/**
 * Welcome/initial load state when no character is available yet
 */
function WelcomeState() {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 max-w-md text-center p-6">
        <span className="text-[var(--foreground)] text-sm font-pixel">
          Awaiting character creation...
        </span>
        <span className="text-[var(--foreground-muted)] text-xs">
          The game will begin once your character is ready.
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// SoloSessionContent Props and Component
// ============================================================================

export interface SoloSessionContentProps {
  /** Session ID */
  sessionId: string;
  /** World ID (used for chat component context) */
  worldId?: string;
}

/**
 * SoloSessionContent - Chat-first solo gameplay wrapper
 *
 * This component:
 * 1. Accesses GameStateContext to get session state
 * 2. Resolves the player's character ID (first non-NPC character)
 * 3. Builds the AI party list from remaining characters
 * 4. Auto-starts the agent on first load
 * 5. Renders SoloView with AI SDK chat as the game surface
 *
 * Used by:
 * - Solo route: /solo/[sessionId]
 * - Main session route: /world/[worldId]/session/[sessionId]
 *
 * Player input is handled directly by the chat interface.
 */
export function SoloSessionContent({ sessionId, worldId = "solo" }: SoloSessionContentProps) {
  const { state } = useGameState();
  const { sendMessage, messages, isStreaming, status, stop, addToolOutput, setMessages } =
    useRpgAgent(sessionId, worldId);

  // Subscribe to WebSocket events for real-time state sync
  useGameStateSync(sessionId);

  // Track if we've sent start message (prevent duplicate sends)
  const startMessageSentRef = useRef(false);

  // Auto-start mechanism: Send [SYSTEM:START] on first load
  // This triggers the agent to open the game without requiring user input
  //
  // IMPORTANT: We must wait for state.lastUpdated to be set, which means
  // the HTTP fetch has completed and SET_SNAPSHOT has been dispatched.
  // Without this, state.characters is still [] and we'd incorrectly
  // send new_session=true for an existing session.
  useEffect(() => {
    if (
      !state.isLoading &&
      !state.error &&
      state.lastUpdated !== null && // Data has actually loaded from server
      !startMessageSentRef.current &&
      messages.length === 0 // Skip auto-start if chat history was restored
    ) {
      startMessageSentRef.current = true;

      try {
        // Clear any stale messages from useChat's internal cache.
        // AI SDK v6 validates the entire message array on sendMessage(),
        // and stale messages from prior sessions can cause schema errors.
        setMessages([]);

        const hasCharacters = state.characters && state.characters.length > 0;
        const startContext = hasCharacters
          ? { continued: true, characterCount: state.characters.length }
          : { newSession: true, worldPackId: worldId };

        // Small delay to let setMessages([]) flush before sending
        setTimeout(() => {
          sendMessage(
            { text: hasCharacters ? "Resume my adventure." : "Start my adventure." },
            { body: { startContext } }
          );
        }, 50);
      } catch (error) {
        console.error("[SoloSessionContent] Error sending auto-start:", error);
      }
    }
  }, [
    sendMessage,
    messages.length,
    state.isLoading,
    state.error,
    state.lastUpdated,
    sessionId,
    worldId,
    state.characters,
  ]);

  // Show loading state while game state is being fetched
  if (state.isLoading) {
    return <LoadingState message="Loading session..." />;
  }

  // Show error state if loading failed
  if (state.error) {
    return <ErrorState message="Failed to load session" detail={state.error} />;
  }

  // Get the first player character (isPlayer: true)
  // Fall back to first character if no player flag is set
  const characters = state.characters;
  const playerCharacter = characters.find((c) => c.isPlayer) ?? characters[0];

  // If no characters exist yet (new session before character creation),
  // show welcome state instead of crashing
  if (!playerCharacter) {
    return <WelcomeState />;
  }

  const characterId = playerCharacter.id;

  // Build AI party from other characters
  const aiParty: AIPartyMember[] = characters
    .filter((char) => char.id !== characterId)
    .slice(0, 3) // Max 3 AI party members
    .map((char) => ({
      id: char.id,
      name: char.name,
      hp: char.hp,
      maxHp: char.maxHp,
      conditions: char.conditions ?? [],
      isPlayer: false,
      stress: char.stress,
      aiPersonality: "helpful", // Default personality
    }));

  return (
    <SoloView
      sessionId={sessionId}
      characterId={characterId}
      aiParty={aiParty}
      sceneSummary={undefined}
      location={undefined}
      messages={messages}
      sendMessage={sendMessage}
      isStreaming={isStreaming}
      status={status}
      stop={stop}
      addToolOutput={addToolOutput}
    />
  );
}
