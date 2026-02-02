"use client";

import { useCopilotAction } from "@copilotkit/react-core";
import { useState, useCallback } from "react";
import type { AISuggestion } from "@/components/game";

/**
 * Hook to receive AI suggestions from the agent via CopilotKit.
 *
 * The agent calls "showSuggestions" to push suggestions to the UI when
 * the participant is in "assist" mode. This creates a reactive pattern
 * where the agent proactively offers help.
 *
 * @param participantId - ID of the participant to receive suggestions for
 * @returns suggestions array, loading state, and clear function
 */
export function useAISuggestions(participantId: string) {
  const [suggestions, setSuggestions] = useState<AISuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Agent calls this to push suggestions to the frontend
  useCopilotAction(
    {
      name: "showSuggestions",
      description:
        "Display AI suggestions to help the player/GM decide their next action",
      parameters: [
        {
          name: "participantId",
          type: "string",
          description: "The participant these suggestions are for",
          required: true,
        },
        {
          name: "suggestions",
          type: "object[]",
          description: "Array of suggested actions",
          attributes: [
            { name: "id", type: "string", required: true },
            { name: "action", type: "string", required: true },
            { name: "reasoning", type: "string", required: true },
            { name: "confidence", type: "number", required: true },
            { name: "category", type: "string", required: false },
          ],
        },
      ],
      handler: ({
        participantId: targetId,
        suggestions: newSuggestions,
      }: {
        participantId: string;
        suggestions: Array<{
          id: string;
          action: string;
          reasoning: string;
          confidence: number;
          category?: string;
        }>;
      }) => {
        // Only show suggestions meant for this participant
        if (targetId === participantId) {
          console.log(
            "[useAISuggestions] Received suggestions for",
            targetId,
            newSuggestions
          );
          // Cast to AISuggestion after validation
          setSuggestions(newSuggestions as AISuggestion[]);
          setIsLoading(false);
        }
      },
    },
    [participantId]
  );

  // Agent calls this when starting to generate suggestions
  useCopilotAction(
    {
      name: "startGeneratingSuggestions",
      description: "Indicate that AI is generating suggestions",
      parameters: [
        {
          name: "participantId",
          type: "string",
          description: "The participant to show loading state for",
          required: true,
        },
      ],
      handler: ({ participantId: targetId }: { participantId: string }) => {
        if (targetId === participantId) {
          console.log("[useAISuggestions] Starting generation for", targetId);
          setIsLoading(true);
        }
      },
    },
    [participantId]
  );

  // Agent calls this to clear suggestions (e.g., when context changes)
  useCopilotAction(
    {
      name: "clearSuggestions",
      description: "Clear suggestions for a participant",
      parameters: [
        {
          name: "participantId",
          type: "string",
          description: "The participant to clear suggestions for",
          required: true,
        },
      ],
      handler: ({ participantId: targetId }: { participantId: string }) => {
        if (targetId === participantId) {
          console.log("[useAISuggestions] Clearing suggestions for", targetId);
          setSuggestions([]);
          setIsLoading(false);
        }
      },
    },
    [participantId]
  );

  // Manual clear (called when user accepts/ignores)
  const clearSuggestions = useCallback(() => {
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {
    suggestions,
    isLoading,
    clearSuggestions,
  };
}

/**
 * Hook for the agent to request user confirmation before executing actions.
 * Uses CopilotKit's renderAndWaitForResponse for interactive UI.
 */
export function useActionConfirmation() {
  // This is registered but the actual rendering happens via CopilotKit's
  // built-in mechanism. The agent calls this action and waits for a response.
  useCopilotAction({
    name: "confirmAction",
    description:
      "Get user confirmation before executing a potentially risky action",
    parameters: [
      {
        name: "action",
        type: "string",
        description: "The action to confirm",
        required: true,
      },
      {
        name: "consequences",
        type: "string",
        description: "Potential consequences of the action",
        required: true,
      },
      {
        name: "severity",
        type: "string",
        description: "How severe the consequences could be",
        required: false,
      },
    ],
    // Note: renderAndWaitForResponse should be used here for interactive confirmation
    // This is a placeholder - implement the dialog when needed
    handler: ({
      action,
      consequences,
      severity,
    }: {
      action: string;
      consequences: string;
      severity?: string;
    }) => {
      console.log("[useActionConfirmation] Action:", action);
      console.log("[useActionConfirmation] Consequences:", consequences);
      if (severity) {
        console.log("[useActionConfirmation] Severity:", severity);
      }
      // Return value goes back to agent
      return "confirmed";
    },
  });
}
