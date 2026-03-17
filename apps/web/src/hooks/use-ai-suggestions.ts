"use client";

import { useState, useCallback } from "react";
import type { AISuggestion } from "@/components/game";

/**
 * Hook stub for AI suggestions.
 *
 * Previously used for receiving suggestions from the agent (now a no-op).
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
 * Previously used for confirmation dialogs.
 * Now a no-op - confirmations are handled by AI SDK interactive tools.
 */
export function useActionConfirmation() {
  // No-op - confirmations handled by AI SDK client tools
}
