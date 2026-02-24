"use client";

import { useState, useCallback } from "react";
import { useGameState } from "@/contexts/GameStateContext";
import { useEventBusContext } from "@/contexts/EventBusContext";
import { useAISuggestions, useParticipantContext, useRpgAgent, useScenePacing } from "@/hooks";
import {
  CharacterCardList,
  CombatStatus,
  TimeTracker,
  ClockList,
  OutcomePanel,
  GMToolsPanel,
  ControlModeSelector,
  AISuggestionsPanel,
  ScenePacingPanel,
  type GMQuickAction,
} from "@/components/game";
import { SidebarHeader } from "@/components/ui";
import { cn, generateUUID } from "@/lib/utils";
import type { Position, EffectLevel } from "@rpg-mcp/types";

/**
 * Props for GMView component
 */
export interface GMViewProps {
  /** Session ID */
  sessionId: string;
  /** World pack ID for agent context */
  worldId?: string;
  /** Chat component to render */
  chatComponent?: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * GMView - Full game master view
 *
 * Shows all characters, combat controls, clocks, and full chat.
 * Has access to all game controls.
 *
 * Features:
 * - All characters visible (players + NPCs) with stress
 * - Full combat management
 * - Clock controls
 * - Interrupt forms for testing
 * - Full chat with all messages
 * - Right sidebar with OutcomePanel and GMToolsPanel
 */
export function GMView({
  sessionId,
  worldId = "",
  chatComponent,
  className,
}: GMViewProps) {
  const { state, setControlMode } = useGameState();
  const { isConnected } = useEventBusContext();

  // Position/Effect framing state for GM tools
  const [position, setPosition] = useState<Position>("risky");
  const [effect, setEffect] = useState<EffectLevel>("standard");

  const { characters, combat, time, clocks, participants } = state;

  // Get GM participant settings - compute before hooks that depend on it
  const gmSettings = participants.find((p) => p.role === "gm");
  const controlMode = gmSettings?.controlMode ?? "manual";
  const gmParticipantId = gmSettings?.participantId ?? "gm";

  // AI suggestions via CopilotKit frontend tools
  const { suggestions, isLoading: suggestionsLoading, clearSuggestions } = useAISuggestions(gmParticipantId);

  // Scene pacing analysis for GM sidebar
  const scenePacing = useScenePacing();

  // Participant context - exposes control modes to the agent
  useParticipantContext();

  // Agent access for sending messages
  const { agent, runAgentWithContext } = useRpgAgent(sessionId, worldId);

  // Split characters into players and NPCs
  const playerCharacters = characters.filter((c) => c.isPlayer);
  const npcCharacters = characters.filter((c) => !c.isPlayer);

  /**
   * Handle quick actions from GM tools panel.
   *
   * TODO: Implement actual tool execution for each action type.
   * Tracked in: https://github.com/anthropics/rpg-mcp/issues/TBD
   *
   * Each action should call the appropriate MCP tool:
   * - add_stress: Call stress/push_roll or update character stress directly
   * - tick_clock: Call clocks/tick_clock with clock ID
   * - add_condition: Call characters/update_character to add condition
   * - inflict_harm: Call characters/update_character to reduce HP
   */
  const handleQuickAction = (action: GMQuickAction) => {
    switch (action) {
      case "add_stress":
        // TODO: Open stress target selector, call stress tool
        break;
      case "tick_clock":
        // TODO: Open clock selector, call tick_clock tool
        break;
      case "add_condition":
        // TODO: Open condition selector + target, call update_character
        break;
      case "inflict_harm":
        // TODO: Open damage input + target, call update_character
        break;
      default: {
        // Exhaustive check - TypeScript will error if a case is missing
        const _exhaustive: never = action;
        return _exhaustive;
      }
    }

    // Log for development visibility (will be replaced with actual implementation)
    if (process.env.NODE_ENV === "development") {
      console.log("[GMView] Quick action (not yet implemented):", action, { position, effect });
    }
  };

  /**
   * Send accepted/modified suggestion to the agent as a user message.
   * The agent will process this as a player action.
   */
  const handleAcceptSuggestion = useCallback(
    (suggestionId: string, actionText?: string) => {
      const suggestion = suggestions.find((s) => s.id === suggestionId);
      if (!suggestion || !agent) return;

      const action = actionText ?? suggestion.action;
      console.log("[GMView] Sending accepted suggestion to agent:", action);

      // Add the action as a user message
      agent.addMessage({
        id: generateUUID(),
        role: "user" as const,
        content: `[GM Action] ${action}`,
      });

      // Run the agent to process the action
      runAgentWithContext();

      // Clear suggestions after sending
      clearSuggestions();
    },
    [suggestions, agent, runAgentWithContext, clearSuggestions]
  );

  return (
    <div className={cn("flex h-full", className)}>
      {/* Left sidebar - Characters & Combat */}
      <aside className="w-72 bg-[var(--surface)] border-r border-[var(--foreground-muted)]/30 flex flex-col overflow-hidden">
        {/* Connection status */}
        <SidebarHeader
          title="GM View"
          connectionStatus={isConnected ? "connected" : "disconnected"}
        />

        {/* Time display */}
        <div className="px-3 py-2 border-b border-[var(--foreground-muted)]/30">
          <TimeTracker time={time} variant="compact" />
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
          {/* Combat tracker */}
          {combat && combat.active && (
            <section>
              <h3 className="text-xs text-[var(--foreground-muted)] uppercase mb-2">Combat</h3>
              <CombatStatus combat={combat} variant="compact" />
            </section>
          )}

          {/* Player characters with stress */}
          <section>
            <h3 className="text-xs text-[var(--foreground-muted)] uppercase mb-2">
              Players ({playerCharacters.length})
            </h3>
            <CharacterCardList
              characters={playerCharacters}
              currentTurnId={combat?.currentTurnId}
              variant="compact"
              showStress={true}
            />
          </section>

          {/* NPCs with stress */}
          {npcCharacters.length > 0 && (
            <section>
              <h3 className="text-xs text-[var(--foreground-muted)] uppercase mb-2">
                NPCs ({npcCharacters.length})
              </h3>
              <CharacterCardList
                characters={npcCharacters}
                currentTurnId={combat?.currentTurnId}
                variant="compact"
                showStress={true}
              />
            </section>
          )}

          {/* Clocks */}
          {clocks.length > 0 && (
            <section>
              <h3 className="text-xs text-[var(--foreground-muted)] uppercase mb-2">
                Clocks ({clocks.length})
              </h3>
              <ClockList clocks={clocks} variant="compact" />
            </section>
          )}
        </div>

        {/* GM Controls footer */}
        <div className="px-3 py-2 border-t border-[var(--foreground-muted)]/30 bg-[var(--surface-elevated)]">
          <span className="text-xs text-[var(--foreground-muted)]">
            Full GM controls enabled
          </span>
        </div>
      </aside>

      {/* Main content area - Chat */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* AI Suggestions Panel (visible in assist mode) */}
        {controlMode === "assist" && (suggestions.length > 0 || suggestionsLoading) && (
          <div className="p-3 border-b border-[var(--foreground-muted)]/30">
            <AISuggestionsPanel
              suggestions={suggestions}
              isLoading={suggestionsLoading}
              onAccept={(id) => {
                console.log("[GMView] Accept suggestion:", id);
                handleAcceptSuggestion(id);
              }}
              onModify={(id, modified) => {
                console.log("[GMView] Modify suggestion:", id, modified);
                handleAcceptSuggestion(id, modified);
              }}
              onIgnore={() => {
                console.log("[GMView] Ignore suggestions");
                clearSuggestions();
              }}
            />
          </div>
        )}
        {chatComponent ?? (
          <div className="flex-1 flex items-center justify-center text-[var(--foreground-muted)]">
            Chat interface goes here
          </div>
        )}
      </main>

      {/* Right sidebar - Outcomes & GM Tools */}
      <aside className="w-80 bg-[var(--surface)] border-l border-[var(--foreground-muted)]/30 flex flex-col overflow-hidden">
        {/* Control Mode Selector */}
        <div className="px-3 py-2 border-b border-[var(--foreground-muted)]/30 flex items-center justify-between">
          <span className="text-[10px] text-[var(--foreground-muted)] uppercase">AI Mode</span>
          <ControlModeSelector
            currentMode={controlMode}
            onChange={(mode) => setControlMode("gm", mode)}
            canChangeMode={true}
            variant="compact"
          />
        </div>

        {/* Outcome Panel (top section) */}
        <div className="h-2/5 border-b border-[var(--foreground-muted)]/20 flex flex-col min-h-0">
          <OutcomePanel
            sessionId={sessionId}
            mode="gm"
            maxOutcomes={5}
            className="flex-1 min-h-0"
          />
        </div>

        {/* GM Tools Panel (middle section) */}
        <div className="flex-1 overflow-y-auto min-h-0">
          <GMToolsPanel
            position={position}
            effect={effect}
            onPositionChange={setPosition}
            onEffectChange={setEffect}
            onQuickAction={handleQuickAction}
          />
        </div>

        {/* Scene Pacing Panel (bottom section) */}
        <div className="border-t border-[var(--foreground-muted)]/20">
          <ScenePacingPanel pacing={scenePacing} />
        </div>
      </aside>

    </div>
  );
}
