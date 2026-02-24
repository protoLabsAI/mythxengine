"use client";

import { useState, useCallback } from "react";
import type { AISuggestion } from "@/components/game";

/**
 * Hook stub for AI suggestions.
 *
 * Previously used CopilotKit actions to receive suggestions from the agent.
 * Now a no-op - suggestions will be delivered via WebSocket events in a future update.
 *
 * @param _participantId - ID of the participant (unused, kept for API compatibility)
 */
export function useAISuggestions(_participantId: string) {
  const [suggestions] = useState<AISuggestion[]>([]);
  const [isLoading] = useState(false);

  const clearSuggestions = useCallback(() => {
    // No-op
  }, []);

  return {
    suggestions,
    isLoading,
    clearSuggestions,
  };
}

/**
 * Hook stub for action confirmation.
 *
 * Previously used CopilotKit actions for confirmation dialogs.
 * Now a no-op - confirmations go through CopilotKit interactive actions.
 */
export function useActionConfirmation() {
  // No-op - confirmations handled by CopilotKit requestConfirmation action
}
