"use client";

import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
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
export function WizardProgress({ state, onStepClick, className }: WizardProgressProps) {
  return (
    <nav
      className={cn("flex items-center justify-center gap-2 sm:gap-4", className)}
      aria-label="Wizard progress"
    >
      {WIZARD_STEPS.map((stepDef, index) => {
        const isCompleted = state.step > stepDef.step;
        const isCurrent = state.step === stepDef.step;
        const canNavigate = canNavigateToStep(state, stepDef.step);
        const isClickable = canNavigate && onStepClick && !isCurrent;

        const stepContent = (
          <>
            {/* Step circle — kept compact (icon + label horizontal)
                so the whole progress strip stays a single short row
                rather than the boxy stack the wizard had before. */}
            <div
              className={cn(
                "w-6 h-6 flex items-center justify-center",
                "border-2 rounded-none transition-none",
                isCompleted && "bg-(--success) border-(--success)",
                isCurrent && "bg-(--accent)/20 border-(--accent)",
                !isCompleted && !isCurrent && "bg-(--surface) border-(--foreground-muted)/30",
                isClickable && "group-hover:border-(--accent)/70"
              )}
            >
              {isCompleted ? (
                <Icon
                  name="ui-check"
                  size="xs"
                  className="text-(--success-foreground)"
                  aria-hidden
                />
              ) : (
                <Icon
                  name={stepDef.icon}
                  size="xs"
                  className={cn(isCurrent ? "text-(--accent)" : "text-(--foreground-muted)")}
                  aria-hidden
                />
              )}
            </div>

            {/* Step label — beside the circle on sm+, hidden on
                tiny screens to keep the strip from wrapping. */}
            <span
              className={cn(
                "hidden sm:inline font-pixel text-[10px] tracking-wide uppercase",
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
            {isClickable ? (
              <PixelButton
                onClick={() => onStepClick(stepDef.step)}
                className={cn(
                  "flex flex-row items-center gap-2 px-1.5 py-1",
                  "bg-transparent border-none rounded-none cursor-pointer group"
                )}
                aria-label={`Go to step ${stepDef.step}: ${stepDef.label}`}
              >
                {stepContent}
              </PixelButton>
            ) : (
              <div
                className={cn("flex flex-row items-center gap-2 px-1.5 py-1 cursor-default")}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${stepDef.step}: ${stepDef.label}${isCompleted ? " (completed)" : isCurrent ? " (current)" : ""}`}
              >
                {stepContent}
              </div>
            )}

            {/* Connector — short on all sizes, just enough to read
                as a between-steps cue. */}
            {index < WIZARD_STEPS.length - 1 && (
              <div
                className={cn(
                  "w-4 sm:w-6 h-0.5 mx-1",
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
