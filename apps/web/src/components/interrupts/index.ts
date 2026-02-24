/**
 * Interrupt form component exports
 *
 * These form components are rendered by CopilotKit interactive actions
 * via renderAndWaitForResponse. The old interrupt infrastructure
 * (InterruptContext, InterruptOverlay, InterruptRouter) has been removed.
 */

// Types
export type {
  InterruptFormProps,
  InterruptRequest,
  InterruptType,
  SelectionOption,
} from "./types";

// Form components (used by CopilotKit actions in use-game-interaction-actions.tsx)
export { PlayerActionForm } from "./forms/PlayerActionForm";
export { CombatActionForm } from "./forms/CombatActionForm";
export { ConfirmationForm } from "./forms/ConfirmationForm";
export { SelectionForm } from "./forms/SelectionForm";
