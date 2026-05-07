"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext, useEventListener } from "@/contexts/EventBusContext";
import { isTextUIPart } from "ai";
import type { UIMessage } from "ai";
import { useRpgAgent, useGameStateSync, useMultiplayerChat, useSessionIdentity } from "@/hooks";
import { SoloView } from "./SoloView";
import { MultiplayerDebugPanel } from "@/components/debug/MultiplayerDebugPanel";
import { cn } from "@/lib/utils";

// ── Shared UI States ────────────────────────────────────────────────────────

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
        {detail && (
          <span className="text-[var(--foreground-muted)] text-[length:var(--typo-label)]">
            {detail}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Router ───────────────────────────────────────────────────────────────────

export interface SoloSessionContentProps {
  sessionId: string;
  worldId?: string;
}

export function SoloSessionContent({ sessionId, worldId }: SoloSessionContentProps) {
  const identity = useSessionIdentity(sessionId);
  const router = useRouter();

  useEffect(() => {
    if (identity === "unauthenticated") router.replace("/join");
  }, [identity, router]);

  if (identity === "loading" || identity === "unauthenticated") {
    return <LoadingState message="Loading session..." />;
  }

  // Sync identity to sessionStorage so nested components (ActionRound,
  // PartyActionsToolPart) can read playerId and characterId without
  // needing the cookie identity threaded through 5+ levels of props.
  if (typeof window !== "undefined") {
    sessionStorage.setItem(`session:${sessionId}:playerId`, identity.playerId);
    if (identity.characterId) {
      sessionStorage.setItem(`session:${sessionId}:characterId`, identity.characterId);
    }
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

// ── Host ─────────────────────────────────────────────────────────────────────

function HostSessionContent({
  sessionId,
  worldId,
  characterId: cookieCharId,
}: SoloSessionContentProps & { characterId?: string }) {
  const { state } = useGameState();
  // No string fallback — "solo" used to be the sentinel here and it
  // leaked into `/api/chat` as a literal worldPackId, breaking
  // world-summary lookups. If neither the URL (joined-via-/world
  // route) nor the hydrated session state has it, we render a loader
  // below until state arrives. The empty-string passed to useRpgAgent
  // surfaces a validationError, but no chat call ever fires while
  // we're showing the loader.
  const resolvedWorldId = state.worldPackId ?? worldId ?? null;
  const { sendMessage, messages, isStreaming, status, stop, addToolOutput } = useRpgAgent(
    sessionId,
    resolvedWorldId ?? ""
  );
  const { publish } = useEventBusContext();
  const [started, setStarted] = useState(false);
  const [syntheticWelcome, setSyntheticWelcome] = useState<string | null>(null);

  useGameStateSync(sessionId);

  // Clear synthetic welcome once a visible assistant reply arrives.
  // Don't clear on the hidden user-trigger ("Start my adventure.") — that would
  // drop the placeholder before the LLM has anything to show, restoring the
  // empty-UI gap this whole feature is meant to fix.
  useEffect(() => {
    if (!syntheticWelcome) return;
    if (messages.some((m) => m.role === "assistant")) {
      setSyntheticWelcome(null);
    }
  }, [messages, syntheticWelcome]);

  const handleStart = useCallback(() => {
    if (started) return;
    setStarted(true);

    // Notify joiners via the chat channel (state channel blocks client messages)
    publish(`session:${sessionId}:chat`, "GAME_STARTED", { sessionId });

    const hasProgressed =
      state.time && (state.time.day > 1 || state.time.hour > 6 || state.time.minute > 0);
    const isContinuation = state.characters.length > 0 && hasProgressed;

    // For new sessions, show synthetic welcome message instantly
    if (!isContinuation) {
      const playerCharacter = cookieCharId
        ? (state.characters.find((c) => c.id === cookieCharId) ?? state.characters[0])
        : (state.characters.find((c) => c.isPlayer) ?? state.characters[0]);

      if (playerCharacter) {
        setSyntheticWelcome(
          `Welcome, ${playerCharacter.name}. Your adventure is about to begin...`
        );
      }
    }

    sendMessage(
      { text: isContinuation ? "Resume my adventure." : "Start my adventure." },
      {
        body: {
          startContext: isContinuation
            ? { continued: true, characterCount: state.characters.length }
            : { newSession: true, worldPackId: resolvedWorldId },
        },
      }
    );
  }, [
    started,
    publish,
    sessionId,
    state.time,
    state.characters,
    state.characters.length,
    sendMessage,
    resolvedWorldId,
    cookieCharId,
  ]);

  if (state.isLoading) return <LoadingState message="Loading session..." />;
  if (state.error) return <ErrorState message="Failed to load session" detail={state.error} />;
  if (!resolvedWorldId) {
    return (
      <ErrorState
        message="Session has no world"
        detail="This session was created without a world pack. Pick a world before starting."
      />
    );
  }

  const playerCharacter = cookieCharId
    ? (state.characters.find((c) => c.id === cookieCharId) ?? state.characters[0])
    : (state.characters.find((c) => c.isPlayer) ?? state.characters[0]);

  if (!playerCharacter) return <LoadingState message="Loading characters..." />;

  // Hide the bootstrap user trigger from the chat — it's an internal LLM cue,
  // not something the player typed. Suppression is scoped to the FIRST user
  // turn only, so a player typing "Start my adventure." mid-session still shows.
  const HIDDEN_TRIGGERS = ["Start my adventure.", "Resume my adventure."];
  const firstUserIndex = messages.findIndex((m) => m.role === "user");
  const filteredMessages = messages.filter((m, index) => {
    if (index !== firstUserIndex) return true;
    if (m.role !== "user") return true;
    return !m.parts.filter(isTextUIPart).some((p) => HIDDEN_TRIGGERS.includes(p.text.trim()));
  });
  const syntheticMessage: UIMessage = {
    id: "synthetic-welcome",
    role: "assistant",
    parts: [{ type: "text", text: syntheticWelcome ?? "" }],
  };
  const displayMessages =
    syntheticWelcome && filteredMessages.length === 0
      ? [syntheticMessage, ...filteredMessages]
      : filteredMessages;

  // Pre-game: show start button
  if (messages.length === 0 && !started) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-6 p-8">
        <MultiplayerDebugPanel sessionId={sessionId} />
        <button
          type="button"
          onClick={handleStart}
          className={cn(
            "px-8 py-3 font-pixel text-[length:var(--typo-heading)]",
            "border-2 rounded-none inline-flex items-center gap-3",
            "bg-[var(--success)] text-[var(--success-foreground)] border-[var(--success)]",
            "hover:opacity-90 cursor-pointer"
          )}
        >
          Start Adventure
        </button>
      </div>
    );
  }

  return (
    <>
      <MultiplayerDebugPanel sessionId={sessionId} />
      <SoloView
        sessionId={sessionId}
        characterId={playerCharacter.id}
        messages={displayMessages}
        sendMessage={sendMessage}
        isStreaming={isStreaming}
        status={status}
        stop={stop}
        addToolOutput={addToolOutput}
      />
    </>
  );
}

// ── Joiner ───────────────────────────────────────────────────────────────────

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
    streamingParts,
    isStreamingRemote,
    isLoading: chatLoading,
  } = useMultiplayerChat(sessionId);

  useGameStateSync(sessionId);

  // Transition out of waiting when host clicks Start Adventure
  const [gameStarted, setGameStarted] = useState(false);
  useEventListener(`session:${sessionId}:chat`, (event) => {
    if (event.type === "GAME_STARTED") setGameStarted(true);
  });

  if (chatLoading || state.isLoading) return <LoadingState message="Syncing with game..." />;
  if (state.error) return <ErrorState message="Failed to load session" detail={state.error} />;

  const playerCharacter = characterId
    ? (state.characters.find((c) => c.id === characterId) ?? state.characters[0])
    : state.characters[0];

  if (!playerCharacter) return <LoadingState message="Loading characters..." />;

  // Pre-game: wait for host
  const gameActive = gameStarted || messages.length > 0 || isStreamingRemote;
  if (!gameActive) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-8">
        <MultiplayerDebugPanel sessionId={sessionId} />
        <div className="w-6 h-6 border-2 border-[var(--primary)] border-t-transparent rounded-none animate-pixel-spin" />
        <span className="font-pixel text-[length:var(--typo-heading)] text-[var(--foreground-muted)]">
          Waiting for host to start...
        </span>
      </div>
    );
  }

  // Build display messages — append synthetic streaming message with full parts
  // (text + tool invocations) so the joiner sees dice rolls, etc. in real-time
  const displayMessages: UIMessage[] =
    isStreamingRemote && streamingParts.length > 0
      ? [
          ...messages,
          {
            id: "streaming-remote",
            role: "assistant" as const,
            parts: streamingParts,
            createdAt: new Date(),
          } as UIMessage,
        ]
      : messages;

  return (
    <>
      <MultiplayerDebugPanel sessionId={sessionId} />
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
    </>
  );
}
