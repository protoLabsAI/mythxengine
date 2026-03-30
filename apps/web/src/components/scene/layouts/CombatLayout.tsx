"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";

export interface CombatLayoutProps {
  /** Initiative bar slot — rendered at the top */
  initiativeBar?: ReactNode;
  /** Battle scene image */
  image?: string;
  /** Scene/battle title */
  title?: string;
  /** Narrative text for the battle scene */
  narrative?: string;
  /** Primary action tier tools (attack, defend, abilities) */
  primaryActions?: ReactNode;
  /** Secondary action tier tools (items, special) */
  secondaryActions?: ReactNode;
  /** Additional tool cards slot */
  tools?: ReactNode;
  /** Whether the AI is currently streaming */
  isStreaming?: boolean;
  /** Whether to render in read-only mode */
  isReadOnly?: boolean;
  /** Additional CSS classes */
  className?: string;
}

const narrativeMarkdownStyles = cn(
  "text-sm leading-relaxed text-[var(--foreground)]",
  "[&_p]:mb-2 [&_p:last-child]:mb-0",
  "[&_strong]:text-[var(--error)]",
  "[&_em]:text-[var(--foreground-secondary)]"
);

/**
 * CombatLayout — Initiative bar + battle scene + tiered action slots.
 *
 * Layout from top to bottom:
 * 1. Initiative bar (turn order)
 * 2. Battle scene image (optional)
 * 3. Narrative description
 * 4. Primary action tier (attack, defend)
 * 5. Secondary action tier (items, special abilities)
 * 6. Additional tool cards
 */
export function CombatLayout({
  initiativeBar,
  image,
  title,
  narrative,
  primaryActions,
  secondaryActions,
  tools,
  isStreaming = false,
  isReadOnly = false,
  className,
}: CombatLayoutProps) {
  return (
    <div
      className={cn(
        "h-dvh w-full flex flex-col bg-[var(--background)]",
        className
      )}
    >
      {/* Initiative bar — top strip */}
      {initiativeBar && (
        <div className="flex-shrink-0 border-b-2 border-[var(--error)]/40">
          {initiativeBar}
        </div>
      )}

      {/* Battle scene image */}
      {image && (
        <div
          className="flex-shrink-0 relative w-full"
          style={{ maxHeight: "30vh" }}
        >
          <img
            src={image}
            alt={title ?? "Battle Scene"}
            className="w-full h-full object-cover"
            style={{ maxHeight: "30vh", display: "block" }}
          />
          {title && (
            <div className="absolute bottom-0 left-0 right-0 px-4 py-2 bg-gradient-to-t from-black/70 to-transparent">
              <span className="font-pixel text-sm uppercase tracking-wider text-[var(--error)]">
                {title}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Content area — narrative + action tiers */}
      <div className="flex-1 overflow-y-auto min-h-0 px-4 py-4 space-y-4">
        {/* Narrative */}
        {narrative && (
          <div className="border-2 border-[var(--error)]/30 bg-[var(--surface-elevated)] p-4">
            <div
              className="font-pixel text-[9px] uppercase tracking-wider mb-2"
              style={{ color: "var(--error)" }}
            >
              Combat
            </div>
            <div className={narrativeMarkdownStyles}>
              <ReactMarkdown>{narrative}</ReactMarkdown>
              {isStreaming && !isReadOnly && (
                <span
                  className="inline-block w-2 h-[1em] ml-0.5 align-middle bg-[var(--foreground)] animate-pulse"
                  aria-hidden
                />
              )}
            </div>
          </div>
        )}

        {/* Primary action tier */}
        {!isReadOnly && primaryActions && (
          <div className="space-y-1">
            <span
              className="block font-pixel text-[8px] uppercase tracking-wider"
              style={{ color: "var(--accent)" }}
            >
              Actions
            </span>
            <div className="flex flex-wrap gap-2">{primaryActions}</div>
          </div>
        )}

        {/* Secondary action tier */}
        {!isReadOnly && secondaryActions && (
          <div className="space-y-1">
            <span
              className="block font-pixel text-[8px] uppercase tracking-wider"
              style={{ color: "var(--foreground-muted)" }}
            >
              Other
            </span>
            <div className="flex flex-wrap gap-2">{secondaryActions}</div>
          </div>
        )}

        {/* Extra tool cards */}
        {!isReadOnly && tools && (
          <div className="flex flex-wrap gap-2">{tools}</div>
        )}
      </div>
    </div>
  );
}

export default CombatLayout;
