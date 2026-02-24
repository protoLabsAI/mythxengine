/**
 * Types for interrupt form components
 *
 * These types are used by form components rendered via CopilotKit interactive actions.
 * The interrupt infrastructure (InterruptContext, InterruptOverlay, InterruptRouter)
 * has been removed — forms are now rendered directly by CopilotKit's renderAndWaitForResponse.
 */

/**
 * Types of interrupt/interaction requests
 */
export type InterruptType =
  | "PROPOSE_ACTION"
  | "CHOOSE_COMBAT_ACTION"
  | "ROLL_TEST"
  | "CONFIRMATION"
  | "SELECTION"
  | "FREE_TEXT"
  | "PUSH_ROLL"
  | "RESIST_CONSEQUENCE"
  | "SET_POSITION_EFFECT";

/**
 * Option for selection-type forms
 */
export interface SelectionOption {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

/**
 * Request data passed to form components
 */
export interface InterruptRequest {
  id: string;
  type: InterruptType;
  prompt: string;
  characterId?: string;
  context?: {
    skill?: string;
    difficulty?: number;
    options?: SelectionOption[];
    actions?: string[];
    defaultAnswer?: boolean;
    timeoutMs?: number;
  };
  timestamp: number;
}

/**
 * Common props for all form components
 */
export interface InterruptFormProps {
  interrupt: InterruptRequest;
  onSubmit: (response: unknown) => void;
  onCancel: () => void;
}
