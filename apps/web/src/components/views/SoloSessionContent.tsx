"use client";

import React, { useRef, useEffect, useState } from "react";
import type { UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useGameState } from "@/contexts/GameStateContext";
import { useRpgAgent, useGameStateSync, useMultiplayerChat } from "@/hooks";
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
        <span className="text-[var(--foreground-muted)] text-[length:var(--typo-heading)] font-pixel">
          {message}
        </span>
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
        <span className="text-[var(--destructive)] text-[length:var(--typo-heading)] font-pixel">
          {message}
        </span>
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
        <span className="text-[var(--foreground)] text-[length:var(--typo-heading)] font-pixel">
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
// Host/Joiner Detection
// ============================================================================

/**
 * Detect if current player is the session host.
 *
 * Returns:
 *   true  — player created the session (isHost=true in sessionStorage)
 *   false — player joined the session (isHost=false in sessionStorage)
 *   "unknown" — no session identity at all (direct URL visit, no join/create flow)
 *   null  — not yet determined (SSR / first render)
 *
 * "unknown" prevents strangers from accidentally triggering auto-start by
 * visiting a session URL directly. The caller should redirect to the join flow.
 */
function useIsHost(sessionId: string): true | false | "unknown" | null {
  const [isHost, setIsHost] = useState<true | false | "unknown" | null>(null);
  useEffect(() => {
    const hostFlag = sessionStorage.getItem(`session:${sessionId}:isHost`);
    if (hostFlag === "true") {
      setIsHost(true);
    } else if (hostFlag === "false") {
      setIsHost(false);
    } else {
      // No host flag at all — check if there's any session identity
      // (playerId is set by both NewSoloClient and JoinSession)
      const hasIdentity = sessionStorage.getItem(`session:${sessionId}:playerId`);
      setIsHost(hasIdentity ? true : "unknown");
    }
  }, [sessionId]);
  return isHost;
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
 * Routes to HostSessionContent (full AI chat) or JoinerSessionContent
 * (read-only chat) based on the isHost flag set during session creation
 * or join flow.
 *
 * Used by:
 * - Solo route: /solo/[sessionId]
 * - Main session route: /world/[worldId]/session/[sessionId]
 */
export function SoloSessionContent({ sessionId, worldId }: SoloSessionContentProps) {
  const isHost = useIsHost(sessionId);
  const router = useRouter();

  // Wait for role detection before rendering — prevents joiner from
  // briefly initializing useRpgAgent and firing auto-start
  if (isHost === null) {
    return <LoadingState message="Loading session..." />;
  }

  // No session identity — user opened the URL directly without going through
  // creation or join flow. Redirect to the join page so they get a proper player
  // slot instead of accidentally triggering a second auto-start.
  if (isHost === "unknown") {
    router.replace(`/join`);
    return <LoadingState message="Redirecting to join..." />;
  }

  if (isHost) {
    return <HostSessionContent sessionId={sessionId} worldId={worldId} />;
  }
  return <JoinerSessionContent sessionId={sessionId} worldId={worldId} />;
}

// ============================================================================
// HostSessionContent — Full AI-driven experience (existing behavior)
// ============================================================================

function HostSessionContent({ sessionId, worldId }: SoloSessionContentProps) {
  const { state } = useGameState();
  // Prefer worldPackId from loaded session state, fall back to prop, then "solo"
  const resolvedWorldId = state.worldPackId ?? worldId ?? "solo";
  const { sendMessage, messages, isStreaming, status, stop, addToolOutput } = useRpgAgent(
    sessionId,
    resolvedWorldId
  );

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
        const hasCharacters = state.characters && state.characters.length > 0;
        // A session is "continued" only if it has characters AND has progressed
        // past initial setup (time advanced beyond default 6:00 AM Day 1).
        // Fresh sessions from character creation have characters but no gameplay.
        const hasProgressed =
          state.time && (state.time.day > 1 || state.time.hour > 6 || state.time.minute > 0);
        const isContinuation = hasCharacters && hasProgressed;

        const startContext = isContinuation
          ? { continued: true, characterCount: state.characters.length }
          : { newSession: !isContinuation, worldPackId: resolvedWorldId };

        // Small delay to let setMessages([]) flush before sending
        setTimeout(() => {
          sendMessage(
            { text: isContinuation ? "Resume my adventure." : "Start my adventure." },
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
    resolvedWorldId,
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

  // Resolve which character belongs to this player:
  // 1. Check sessionStorage (set during session creation or join flow)
  // 2. Fall back to first isPlayer character
  // 3. Fall back to first character
  const characters = state.characters;
  const storedCharId =
    typeof window !== "undefined"
      ? sessionStorage.getItem(`session:${sessionId}:characterId`)
      : null;
  const playerCharacter =
    (storedCharId ? characters.find((c) => c.id === storedCharId) : null) ??
    characters.find((c) => c.isPlayer) ??
    characters[0];

  // If no characters exist yet (new session before character creation),
  // show welcome state instead of crashing
  if (!playerCharacter) {
    return <WelcomeState />;
  }

  const characterId = playerCharacter.id;

  return (
    <SoloView
      sessionId={sessionId}
      characterId={characterId}
      messages={messages}
      sendMessage={sendMessage}
      isStreaming={isStreaming}
      status={status}
      stop={stop}
      addToolOutput={addToolOutput}
    />
  );
}

// ============================================================================
// JoinerSessionContent — Read-only chat for joining players
// ============================================================================

function JoinerSessionContent({ sessionId, worldId }: SoloSessionContentProps) {
  const { state } = useGameState();
  const resolvedWorldId = state.worldPackId ?? worldId ?? "solo";
  const {
    messages,
    streamingText,
    isStreamingRemote,
    isLoading: chatLoading,
  } = useMultiplayerChat(sessionId);

  // Subscribe to WebSocket events for real-time state sync
  useGameStateSync(sessionId);

  // Resolve character
  const storedCharId =
    typeof window !== "undefined"
      ? sessionStorage.getItem(`session:${sessionId}:characterId`)
      : null;
  const characters = state.characters;
  const playerCharacter =
    (storedCharId ? characters.find((c) => c.id === storedCharId) : null) ??
    characters.find((c) => c.isPlayer) ??
    characters[0];

  if (chatLoading || state.isLoading) {
    return <LoadingState message="Syncing with game..." />;
  }

  if (state.error) {
    return <ErrorState message="Failed to load session" detail={state.error} />;
  }

  if (!playerCharacter) {
    return <WelcomeState />;
  }

  // Suppress unused variable warning — resolvedWorldId reserved for future use
  void resolvedWorldId;

  // Build a synthetic streaming message if we have in-progress tokens
  const displayMessages: UIMessage[] =
    isStreamingRemote && streamingText
      ? [
          ...messages,
          {
            id: "streaming-remote",
            role: "assistant" as const,
            parts: [{ type: "text" as const, text: streamingText }],
            createdAt: new Date(),
          } as UIMessage,
        ]
      : messages;

  return (
    <SoloView
      sessionId={sessionId}
      characterId={playerCharacter.id}
      messages={displayMessages}
      isStreaming={isStreamingRemote}
      status={isStreamingRemote ? "streaming" : "ready"}
      stop={() => {}}
      addToolOutput={async () => {}}
      readOnly
    />
  );
}
