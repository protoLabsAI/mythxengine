"use client";

/**
 * Parser input — the action surface under the terminal panel. Verb
 * shortcut buttons (GM-curated SuggestedActions) prefill the input;
 * submit fires onSubmit with either the picked action or free text.
 */

import React from "react";
import { Button, Input, StakesChips } from "@mythxengine/glyphkit";
import type { SuggestedAction } from "@mythxengine/types";

export interface ParserSubmission {
  /** The curated action whose label matches the submitted text, if any. */
  action: SuggestedAction | null;
  text: string;
}

/** False means keep the player's draft: the action was rejected or failed, or its turn is held for the stakes confirm. */
export type ParserSubmit = (
  submission: ParserSubmission
) => void | boolean | Promise<void | boolean>;

export function ParserInput({
  actions,
  allowFreeText,
  onSubmit,
  disabled = false,
  placeholder = "what do you do?",
  value,
  onValueChange,
  autoFocus = false,
}: {
  actions: SuggestedAction[];
  allowFreeText: boolean;
  onSubmit?: ParserSubmit;
  disabled?: boolean;
  placeholder?: string;
  /** Controlled draft, used by the frame recovery layer across reloads. */
  value?: string;
  onValueChange?: (value: string) => void;
  /** Focus the text input whenever it is (or becomes) usable while set. */
  autoFocus?: boolean;
}) {
  const [localText, setLocalText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const submittingRef = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const unavailable = disabled || submitting;
  const text = value ?? localText;
  const textRef = React.useRef(text);
  textRef.current = text;
  React.useEffect(() => {
    if (autoFocus && !unavailable) inputRef.current?.focus();
  }, [autoFocus, unavailable]);
  const setText = React.useCallback(
    (next: string) => {
      if (value === undefined) setLocalText(next);
      onValueChange?.(next);
    },
    [onValueChange, value]
  );

  const submit = async (action: SuggestedAction | null, value: string) => {
    const trimmed = value.trim();
    if (disabled || submittingRef.current || action?.disabled || (!trimmed && !action) || !onSubmit)
      return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const accepted = await onSubmit({ action, text: trimmed });
      if (accepted !== false && textRef.current === value) setText("");
    } catch {
      // The page reports the request error. Retain the input for a retry.
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-shrink-0 flex-col gap-2 border-pixel border-[var(--primary)] bg-[var(--surface)] p-3">
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {actions.map((a) => (
            <Button
              key={a.id}
              variant="secondary"
              size="sm"
              disabled={unavailable || a.disabled}
              onClick={() => {
                if (!allowFreeText) void submit(a, a.label);
                else {
                  setText(a.label);
                  inputRef.current?.focus();
                }
              }}
              title={a.hint}
            >
              {a.label}
              {a.stakes && <StakesChips stakes={a.stakes} className="ml-1" />}
            </Button>
          ))}
        </div>
      )}
      {allowFreeText && (
        <div className="flex items-center gap-2 font-mono">
          <span className="font-pixel text-[12px] text-[var(--primary)]">&gt;</span>
          <Input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                const match = actions.find(
                  (a) => a.label.toLowerCase() === text.trim().toLowerCase()
                );
                void submit(match ?? null, text);
              }
            }}
            placeholder={placeholder}
            disabled={unavailable}
            aria-label="Your action"
            className="flex-1"
          />
          <Button
            variant="pixel"
            disabled={unavailable || !text.trim()}
            aria-label="Submit action"
            onClick={() => {
              const match = actions.find(
                (a) => a.label.toLowerCase() === text.trim().toLowerCase()
              );
              void submit(match ?? null, text);
            }}
          >
            ⏎
          </Button>
        </div>
      )}
    </div>
  );
}
