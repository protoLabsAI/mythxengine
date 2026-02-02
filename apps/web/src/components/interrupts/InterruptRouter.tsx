"use client";

import type { ComponentType } from "react";
import type {
  InterruptRequest,
  InterruptType,
} from "@/contexts/InterruptContext";
import { PlayerActionForm } from "./forms/PlayerActionForm";
import { CombatActionForm } from "./forms/CombatActionForm";
import { RollTestForm } from "./forms/RollTestForm";
import { ConfirmationForm } from "./forms/ConfirmationForm";
import { SelectionForm } from "./forms/SelectionForm";
import { FreeTextForm } from "./forms/FreeTextForm";
import { PushRollForm } from "./forms/PushRollForm";
import { ResistConsequenceForm } from "./forms/ResistConsequenceForm";
import { PositionEffectForm } from "./forms/PositionEffectForm";

/**
 * Common props for all interrupt form components
 */
export interface InterruptFormProps {
  /** The interrupt request being handled */
  interrupt: InterruptRequest;
  /** Callback when form is submitted with response */
  onSubmit: (response: unknown) => void;
  /** Callback when form is cancelled */
  onCancel: () => void;
}

/**
 * Map of interrupt types to their form components
 */
const INTERRUPT_FORMS: Record<InterruptType, ComponentType<InterruptFormProps>> = {
  PROPOSE_ACTION: PlayerActionForm,
  CHOOSE_COMBAT_ACTION: CombatActionForm,
  ROLL_TEST: RollTestForm,
  CONFIRMATION: ConfirmationForm,
  SELECTION: SelectionForm,
  FREE_TEXT: FreeTextForm,
  PUSH_ROLL: PushRollForm,
  RESIST_CONSEQUENCE: ResistConsequenceForm,
  SET_POSITION_EFFECT: PositionEffectForm,
};

/**
 * Props for InterruptRouter component
 */
export interface InterruptRouterProps {
  /** The interrupt request to route */
  interrupt: InterruptRequest;
  /** Callback when form is submitted */
  onSubmit: (response: unknown) => void;
  /** Callback when form is cancelled */
  onCancel: () => void;
}

/**
 * InterruptRouter - Routes interrupt requests to appropriate form components
 *
 * Selects and renders the correct form based on interrupt type.
 * Falls back to FreeTextForm for unknown types.
 *
 * @example
 * ```tsx
 * <InterruptRouter
 *   interrupt={activeInterrupt}
 *   onSubmit={handleSubmit}
 *   onCancel={handleCancel}
 * />
 * ```
 */
export function InterruptRouter({
  interrupt,
  onSubmit,
  onCancel,
}: InterruptRouterProps) {
  // Get the form component for this interrupt type
  const FormComponent = INTERRUPT_FORMS[interrupt.type] ?? FreeTextForm;

  return (
    <FormComponent interrupt={interrupt} onSubmit={onSubmit} onCancel={onCancel} />
  );
}
