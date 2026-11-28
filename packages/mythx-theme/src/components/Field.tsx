"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";
import { Label } from "./Label.js";

export interface FieldProps {
  /** Visible label, rendered as a pixel `Label` tied to the control. */
  label: React.ReactNode;
  /** Helper text under the control, linked via `aria-describedby`. */
  hint?: React.ReactNode;
  /** Error text; marks the control `aria-invalid` and is announced (`role="alert"`). */
  error?: React.ReactNode;
  /** Marks the control `required`/`aria-required` and shows the label's `*`. */
  required?: boolean;
  /** Control id. Falls back to the child's own `id`, then a generated one. */
  id?: string;
  /** The single form control (Input, Textarea, Select, …). */
  children: React.ReactElement;
  className?: string;
}

interface FieldControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
  "aria-required"?: React.AriaAttributes["aria-required"];
  required?: boolean;
}

function hasContent(node: React.ReactNode): boolean {
  return node !== undefined && node !== null && node !== false && node !== "";
}

/**
 * Field — wraps one form control with its label, hint and error, and wires
 * the accessibility links (`htmlFor`/`id`, `aria-describedby`,
 * `aria-invalid`, `aria-required`) so call sites don't do it by hand.
 */
export function Field({ label, hint, error, required, id, children, className }: FieldProps) {
  const generatedId = React.useId();
  const child = React.Children.only(children) as React.ReactElement<FieldControlProps>;
  const controlId = id ?? child.props.id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const showHint = hasContent(hint);
  const showError = hasContent(error);

  const describedBy =
    [child.props["aria-describedby"], showHint && hintId, showError && errorId]
      .filter(Boolean)
      .join(" ") || undefined;

  const injected: FieldControlProps = {
    id: controlId,
    "aria-describedby": describedBy,
  };
  if (showError) injected["aria-invalid"] = true;
  if (required) {
    injected.required = true;
    injected["aria-required"] = true;
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={controlId} variant="pixel" required={required}>
        {label}
      </Label>
      {React.cloneElement(child, injected)}
      {showHint && (
        <p
          id={hintId}
          className="text-[length:var(--typo-label,11px)] leading-snug text-[var(--foreground-muted)]"
        >
          {hint}
        </p>
      )}
      {showError && (
        <p
          id={errorId}
          role="alert"
          className="text-[length:var(--typo-label,11px)] leading-snug text-[var(--error)]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
