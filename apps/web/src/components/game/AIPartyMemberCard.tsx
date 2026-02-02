"use client";

import { PixelCard } from "@rpg-mcp/mythx-theme/motion";
import { Icon } from "@rpg-mcp/mythx-theme";
import type { CharacterSnapshot } from "@rpg-mcp/types";
import { cn } from "@/lib/utils";
import { HPBar } from "./HPBar";
import { ConditionList } from "./ConditionBadge";

/**
 * Pixel-perfect container styles using CSS variables
 */
const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

/**
 * Extended character type with AI party member specific fields
 */
export interface AIPartyMember extends CharacterSnapshot {
  /** Current action the AI is taking (for display) */
  currentAction?: string;
  /** AI persona/personality hint */
  persona?: string;
}

/**
 * Props for AIPartyMemberCard component
 */
export interface AIPartyMemberCardProps {
  /** AI party member character data */
  character: AIPartyMember;
  /** Whether this character's turn in combat */
  isCurrentTurn?: boolean;
  /** Click handler to expand/select */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * AIPartyMemberCard - Compact display for AI-controlled party members
 *
 * Shows essential info in a condensed format:
 * - Name with AI indicator
 * - HP bar (mini variant)
 * - Active conditions (icon-only)
 * - Current action hint (when available)
 *
 * @example
 * ```tsx
 * <AIPartyMemberCard
 *   character={aiPartyMember}
 *   isCurrentTurn={currentTurnId === aiPartyMember.id}
 *   onClick={() => expandPartyMember(aiPartyMember)}
 * />
 * ```
 */
export function AIPartyMemberCard({
  character,
  isCurrentTurn = false,
  onClick,
  className,
}: AIPartyMemberCardProps) {
  const { name, hp, maxHp, conditions, currentAction } = character;
  const isDead = hp <= 0;

  return (
    <PixelCard
      variant={onClick ? "selectable" : "interactive"}
      onClick={onClick}
      className={cn(
        "p-2 rounded-none",
        pixelSurface,
        isCurrentTurn && "ring-2 ring-yellow-500/50",
        isDead && "opacity-50 grayscale",
        onClick && "cursor-pointer",
        className
      )}
    >
      {/* Header row: Name + AI badge */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span
          className={cn(
            "text-sm font-medium font-pixel truncate flex-1",
            "text-[var(--foreground)]"
          )}
        >
          {name}
        </span>
        <span
          className={cn(
            "text-[8px] font-pixel px-1.5 py-0.5 rounded-none",
            "bg-[var(--primary)]/20 text-[var(--primary)]",
            "border border-[var(--primary)]/30",
            "flex items-center gap-1"
          )}
        >
          <Icon name="ui-zap" size="xs" aria-hidden />
          AI
        </span>
      </div>

      {/* HP Bar */}
      <HPBar
        current={hp}
        max={maxHp}
        variant="compact"
        showValue={false}
        className="mb-1.5"
      />

      {/* HP text */}
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] font-mono text-[var(--foreground-secondary)]">
          HP: {hp}/{maxHp}
        </span>
        {isCurrentTurn && (
          <span className="text-[8px] font-pixel text-yellow-400">
            ACTING
          </span>
        )}
        {isDead && (
          <span className="text-[8px] font-pixel text-red-400">
            DOWN
          </span>
        )}
      </div>

      {/* Conditions */}
      {conditions.length > 0 && (
        <ConditionList
          conditions={conditions}
          variant="icon-only"
          className="mb-1.5"
        />
      )}

      {/* Current action hint */}
      {currentAction && !isDead && (
        <p
          className={cn(
            "text-[10px] italic truncate",
            "text-[var(--foreground-muted)]"
          )}
        >
          {currentAction}
        </p>
      )}
    </PixelCard>
  );
}

/**
 * AIPartyMemberList - Display multiple AI party members
 */
export interface AIPartyMemberListProps {
  /** Array of AI party members */
  members: AIPartyMember[];
  /** ID of character with current turn */
  currentTurnId?: string | null;
  /** Click handler for individual members */
  onMemberClick?: (member: AIPartyMember) => void;
  /** Additional CSS classes */
  className?: string;
}

export function AIPartyMemberList({
  members,
  currentTurnId,
  onMemberClick,
  className,
}: AIPartyMemberListProps) {
  if (members.length === 0) {
    return (
      <div
        className={cn(
          "text-[var(--foreground-muted)] text-xs font-pixel text-center py-3",
          pixelSurface,
          "rounded-none",
          className
        )}
      >
        No AI party members
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {members.map((member) => (
        <AIPartyMemberCard
          key={member.id}
          character={member}
          isCurrentTurn={currentTurnId === member.id}
          onClick={onMemberClick ? () => onMemberClick(member) : undefined}
        />
      ))}
    </div>
  );
}
