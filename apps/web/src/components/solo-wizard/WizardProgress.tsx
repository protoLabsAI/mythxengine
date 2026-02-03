"use client";

import { PixelButton } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import { cn } from "@/lib/utils";
import { WIZARD_STEPS, canNavigateToStep, type WizardState, type WizardStep } from "./types";

/**
 * Props for WizardProgress component
 */
export interface WizardProgressProps {
  /** Current wizard state */
  state: WizardState;
  /** Callback when a step is clicked */
  onStepClick?: (step: WizardStep) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * WizardProgress - Horizontal step indicator with pixel styling
 *
 * Shows the current progress through the wizard with clickable steps
 * for completed stages.
 *
 * @example
 * ```tsx
 * <WizardProgress
 *   state={wizardState}
 *   onStepClick={(step) => dispatch({ type: "GO_TO_STEP", step })}
 * />
 * ```
 */
export function WizardProgress({
  state,
  onStepClick,
  className,
}: WizardProgressProps) {
  return (
    <nav
      className={cn(
        "flex items-center justify-center gap-2 sm:gap-4",
        className
      )}
      aria-label="Wizard progress"
    >
      {WIZARD_STEPS.map((stepDef, index) => {
        const isCompleted = state.step > stepDef.step;
        const isCurrent = state.step === stepDef.step;
        const canNavigate = canNavigateToStep(state, stepDef.step);
        const isClickable = canNavigate && onStepClick && !isCurrent;

        const stepContent = (
          <>
            {/* Step circle */}
            <div
              className={cn(
                "w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center",
                "border-2 rounded-none",
                "transition-none",
                // Completed state
                isCompleted && "bg-(--success) border-(--success)",
                // Current state
                isCurrent && [
                  "bg-(--accent)/20 border-(--accent)",
                  "ring-2 ring-(--accent)/50 ring-offset-1 ring-offset-(--background)",
                ],
                // Pending state
                !isCompleted && !isCurrent && [
                  "bg-(--surface) border-(--foreground-muted)/30",
                ],
                // Hover state for clickable
                isClickable && "group-hover:border-(--accent)/70"
              )}
            >
              {isCompleted ? (
                <Icon
                  name="ui-check"
                  size="sm"
                  className="text-(--success-foreground)"
                  aria-hidden
                />
              ) : (
                <Icon
                  name={stepDef.icon}
                  size="sm"
                  className={cn(
                    isCurrent ? "text-(--accent)" : "text-(--foreground-muted)"
                  )}
                  aria-hidden
                />
              )}
            </div>

            {/* Step label */}
            <span
              className={cn(
                "font-pixel text-[8px] sm:text-[10px] tracking-wide",
                isCompleted && "text-(--success)",
                isCurrent && "text-(--accent)",
                !isCompleted && !isCurrent && "text-(--foreground-muted)"
              )}
            >
              {stepDef.label}
            </span>
          </>
        );

        return (
          <div key={stepDef.step} className="flex items-center">
            {/* Step indicator */}
            {isClickable ? (
              <PixelButton
                onClick={() => onStepClick(stepDef.step)}
                className={cn(
                  "flex flex-col items-center gap-1.5",
                  "p-2 sm:p-3 rounded-none",
                  "bg-transparent border-none",
                  "cursor-pointer group"
                )}
                aria-label={`Go to step ${stepDef.step}: ${stepDef.label}`}
              >
                {stepContent}
              </PixelButton>
            ) : (
              <div
                className={cn(
                  "flex flex-col items-center gap-1.5",
                  "p-2 sm:p-3 rounded-none",
                  "cursor-default"
                )}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${stepDef.step}: ${stepDef.label}${isCompleted ? " (completed)" : isCurrent ? " (current)" : ""}`}
              >
                {stepContent}
              </div>
            )}

            {/* Connector line (except after last step) */}
            {index < WIZARD_STEPS.length - 1 && (
              <div
                className={cn(
                  "w-6 sm:w-12 h-0.5 mx-1",
                  isCompleted ? "bg-(--success)" : "bg-(--foreground-muted)/30"
                )}
                aria-hidden
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
