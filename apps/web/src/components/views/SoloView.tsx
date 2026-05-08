"use client";

import React from "react";
import type { UIMessage, ChatStatus } from "ai";
import { useGameState } from "@/contexts/GameStateContext";
import { HudBar } from "@/components/game/HudBar";
import { PartyPanel } from "@/components/game/PartyPanel";
import { QuestsPanel } from "@/components/game/QuestsPanel";
import { ArtifactPanel } from "@/components/game/ArtifactPanel";
import { GameLogDrawer } from "@/components/game-log";
import { GameEventFeed } from "@/components/game-events/GameEventFeed";
import { ToolActivityLog } from "@/components/game-events/ToolActivityLog";
import { NarrativeChat } from "@/components/game/NarrativeChat";
import { cn } from "@/lib/utils";

export interface SoloViewProps {
  sessionId: string;
  characterId: string;
  location?: string;
  className?: string;
  messages: UIMessage[];
  sendMessage?: (
    message?: { text: string; messageId?: string },
    options?: { body?: object }
  ) => Promise<void>;
  isStreaming: boolean;
  status: ChatStatus;
  stop: () => void;
  addToolOutput: (options: { tool: string; toolCallId: string; output: unknown }) => Promise<void>;
  /** When true, hides the input form (joiner/observer mode) */
  readOnly?: boolean;
}

/**
 * SoloView — the main gameplay view for solo sessions.
 *
 * Pure solo experience: HUD, narrative chat, party panel, game log.
 * No multiplayer elements (join codes, invite links, chorus channel).
 */
export function SoloView({
  sessionId,
  characterId,
  location,
  className,
  messages,
  sendMessage,
  isStreaming,
  status,
  stop,
  addToolOutput,
  readOnly,
}: SoloViewProps) {
  const { state, getCharacter } = useGameState();
  const { combat, time, deadlines, clocks } = state;
  const myCharacter = getCharacter(characterId);
  const isMyTurn = Boolean(combat?.active && combat.currentTurnId === characterId);
  const partyMembers = state.characters.filter((c) => c.id !== characterId);

  return (
    <div
      className={cn("h-full flex flex-col", className)}
      style={{ background: "var(--background)" }}
    >
      <div className="flex items-center flex-shrink-0">
        <div className="flex-1 min-w-0">
          <HudBar character={myCharacter} time={time} location={location} deadlines={deadlines} />
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 overflow-hidden min-w-0 flex flex-col">
          <NarrativeChat
            messages={messages}
            sendMessage={sendMessage}
            isStreaming={isStreaming}
            status={status}
            stop={stop}
            addToolOutput={addToolOutput}
            isMyTurn={isMyTurn}
            className="flex-1 min-h-0"
            sessionId={sessionId}
            readOnly={readOnly}
          />
        </div>

        <GameLogDrawer
          defaultOpen={false}
          partyContent={
            <PartyPanel
              currentCharacter={myCharacter}
              partyMembers={partyMembers}
              sessionId={sessionId}
            />
          }
          questsContent={<QuestsPanel clocks={clocks} deadlines={deadlines} />}
          visualContent={<ArtifactPanel messages={messages} bare />}
        >
          <GameEventFeed sessionId={sessionId} />
          <ToolActivityLog messages={messages} />
        </GameLogDrawer>
      </div>
    </div>
  );
}
