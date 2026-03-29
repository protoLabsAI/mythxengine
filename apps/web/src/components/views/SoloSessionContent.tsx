"use client";

import React, { useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useGameState } from "@/contexts/GameStateContext";
import type { UIMessage } from "ai";
import { useRpgAgent, useGameStateSync, useMultiplayerChat, useSessionIdentity } from "@/hooks";
import { SoloView } from "./SoloView";

// ============================================================================
// Loading and Error States
// ============================================================================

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
// SoloSessionContent
// ============================================================================

export interface SoloSessionContentProps {
  sessionId: string;
  worldId?: string;
}

/**
 * SoloSessionContent — solo-only gameplay wrapper.
 *
 * Validates identity via session cookie. Non-hosts are redirected to /join
 * (solo sessions don't have joiners — that's the multiplayer lobby's job).
 */
export function SoloSessionContent({ sessionId, worldId }: SoloSessionContentProps) {
  const identity = useSessionIdentity(sessionId);
  const router = useRouter();

  useEffect(() => {
    if (identity === "unauthenticated") {
      router.replace("/join");
    }
  }, [identity, router]);

  if (identity === "loading" || identity === "unauthenticated") {
    return <LoadingState message="Loading session..." />;
  }

  if (identity.isHost) {
    return (
      <HostSessionContent
        sessionId={sessionId}
        worldId={worldId}
        characterId={identity.characterId}
      />
    );
  }
  return <JoinerSessionContent sessionId={sessionId} characterId={identity.characterId} />;
}

// ============================================================================
// HostSessionContent — Full AI-driven solo experience
// ============================================================================

function HostSessionContent({
  sessionId,
  worldId,
  characterId: cookieCharId,
}: SoloSessionContentProps & { characterId?: string }) {
  const { state } = useGameState();
  const resolvedWorldId = state.worldPackId ?? worldId ?? "solo";
  const { sendMessage, messages, isStreaming, status, stop, addToolOutput } = useRpgAgent(
    sessionId,
    resolvedWorldId
  );

  useGameStateSync(sessionId);

  const startMessageSentRef = useRef(false);

  useEffect(() => {
    if (
      !state.isLoading &&
      !state.error &&
      state.lastUpdated !== null &&
      !startMessageSentRef.current &&
      messages.length === 0
    ) {
      startMessageSentRef.current = true;

      try {
        const hasCharacters = state.characters && state.characters.length > 0;
        const hasProgressed =
          state.time && (state.time.day > 1 || state.time.hour > 6 || state.time.minute > 0);
        const isContinuation = hasCharacters && hasProgressed;

        const startContext = isContinuation
          ? { continued: true, characterCount: state.characters.length }
          : { newSession: !isContinuation, worldPackId: resolvedWorldId };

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

  if (state.isLoading) {
    return <LoadingState message="Loading session..." />;
  }

  if (state.error) {
    return <ErrorState message="Failed to load session" detail={state.error} />;
  }

  const characters = state.characters;
  // Use characterId from session cookie when available (multiplayer),
  // fall back to first isPlayer character (solo backward compat)
  const playerCharacter = cookieCharId
    ? (characters.find((c) => c.id === cookieCharId) ?? characters[0])
    : (characters.find((c) => c.isPlayer) ?? characters[0]);

  if (!playerCharacter) {
    return <WelcomeState />;
  }

  return (
    <SoloView
      sessionId={sessionId}
      characterId={playerCharacter.id}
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
// JoinerSessionContent — Read-only view for multiplayer joiners
// ============================================================================

function JoinerSessionContent({
  sessionId,
  characterId,
}: {
  sessionId: string;
  characterId?: string;
}) {
  const { state } = useGameState();
  const {
    messages,
    streamingText,
    isStreamingRemote,
    isLoading: chatLoading,
  } = useMultiplayerChat(sessionId);

  useGameStateSync(sessionId);

  const characters = state.characters;
  // Use the joiner's own characterId from the session cookie
  const playerCharacter = characterId
    ? (characters.find((c) => c.id === characterId) ?? characters[0])
    : characters[0];

  if (chatLoading || state.isLoading) {
    return <LoadingState message="Syncing with game..." />;
  }

  if (state.error) {
    return <ErrorState message="Failed to load session" detail={state.error} />;
  }

  if (!playerCharacter) {
    return <WelcomeState />;
  }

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
