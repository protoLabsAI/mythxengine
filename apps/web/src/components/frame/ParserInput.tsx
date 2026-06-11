"use client";

/**
 * Parser input — the action surface under the terminal panel. Verb
 * shortcut buttons (GM-curated SuggestedActions) prefill the input;
 * submit fires onSubmit with either the picked action or free text.
 */

import React from "react";
import { Button, Input } from "@mythxengine/glyphkit";
import type { ActionStakes, SuggestedAction } from "@mythxengine/types";

const POSITION_COLOR: Record<ActionStakes["position"], string> = {
  controlled: "text-[var(--success)]",
  risky: "text-[var(--warning)]",
  desperate: "text-[var(--error)]",
};

/**
 * Inline stakes readout on an action button: color-coded position,
 * effect, and the test line ("WIT · hard") — the player sees what
 * they're risking BEFORE they commit to the roll.
 */
function StakesChips({ stakes }: { stakes: ActionStakes }) {
  const test = [stakes.skill ?? stakes.ability, stakes.difficulty].filter(Boolean).join(" · ");
  return (
    <span className="ml-1 inline-flex items-center gap-1 font-pixel text-[7px] uppercase">
      <span className={POSITION_COLOR[stakes.position]}>{stakes.position}</span>
      <span className="text-[var(--foreground-muted)]">{stakes.effect}</span>
      {test && <span className="text-[var(--info)]">{test}</span>}
    </span>
  );
}

export interface ParserSubmission {
  /** The curated action whose label matches the submitted text, if any. */
  action: SuggestedAction | null;
  text: string;
}

export function ParserInput({
  actions,
  allowFreeText,
  onSubmit,
  disabled = false,
  placeholder = "what do you do?",
}: {
  actions: SuggestedAction[];
  allowFreeText: boolean;
  onSubmit?: (submission: ParserSubmission) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = React.useState("");

  const submit = (action: SuggestedAction | null, value: string) => {
    const trimmed = value.trim();
    if (!trimmed && !action) return;
    onSubmit?.({ action, text: trimmed });
    setText("");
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
              disabled={disabled || a.disabled}
              onClick={() => setText(a.label.toLowerCase())}
              title={a.hint}
            >
              {a.label}
              {a.stakes && <StakesChips stakes={a.stakes} />}
            </Button>
          ))}
        </div>
      )}
      {allowFreeText && (
        <div className="flex items-center gap-2 font-mono">
          <span className="font-pixel text-[12px] text-[var(--primary)]">&gt;</span>
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const match = actions.find(
                  (a) => a.label.toLowerCase() === text.trim().toLowerCase()
                );
                submit(match ?? null, text);
              }
            }}
            placeholder={placeholder}
            disabled={disabled}
            className="flex-1"
          />
          <Button
            variant="pixel"
            disabled={disabled}
            onClick={() => {
              const match = actions.find(
                (a) => a.label.toLowerCase() === text.trim().toLowerCase()
              );
              submit(match ?? null, text);
            }}
          >
            ⏎
          </Button>
        </div>
      )}
    </div>
  );
}
