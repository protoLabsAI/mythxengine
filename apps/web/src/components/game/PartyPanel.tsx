"use client";

import { cn } from "@/lib/utils";
import { HPBar } from "./HPBar";
import { PCControlPanel } from "@/components/multiplayer/PCControlPanel";
import type { CharacterSnapshot } from "@rpg-mcp/types";

export interface PartyPanelProps {
  /** All party members (excluding the player) */
  partyMembers: CharacterSnapshot[];
  /** Session ID for the AI/player control toggle */
  sessionId: string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * PartyPanel - Party member list with portraits, HP, conditions,
 * and the AI/player control toggle.
 *
 * Rendered inside the side drawer's PARTY tab.
 */
export function PartyPanel({ partyMembers, sessionId, className }: PartyPanelProps) {
  return (
    <div className={cn("flex flex-col gap-3 p-2", className)}>
      {/* ── Party member cards ──────────────────────────────── */}
      {partyMembers.length > 0 ? (
        partyMembers.map((member) => (
          <div
            key={member.id}
            className="flex items-center gap-2 p-2 border border-[var(--foreground-muted)]/20"
            style={{ background: "var(--surface-elevated, var(--surface))" }}
          >
            {/* Portrait placeholder */}
            <div
              className="w-8 h-8 flex items-center justify-center flex-shrink-0 border border-[var(--primary)]/30"
              style={{ background: "var(--surface)" }}
            >
              <span className="font-pixel text-[12px]">{member.name.charAt(0).toUpperCase()}</span>
            </div>

            {/* Name + HP + conditions */}
            <div className="flex-1 min-w-0">
              <span
                className="font-pixel text-[9px] uppercase tracking-wider block truncate"
                style={{
                  color: member.hp <= 0 ? "var(--error)" : "var(--foreground)",
                }}
              >
                {member.name}
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <HPBar
                  current={member.hp}
                  max={member.maxHp}
                  variant="mini"
                  showValue={false}
                  className="w-12"
                />
                <span
                  className="font-pixel text-[8px] whitespace-nowrap"
                  style={{ color: "var(--foreground-muted)" }}
                >
                  {member.hp}/{member.maxHp}
                </span>
              </div>
              {/* Conditions */}
              {member.conditions && member.conditions.length > 0 && (
                <div className="flex flex-wrap gap-0.5 mt-1">
                  {member.conditions.map((c) => (
                    <span
                      key={c}
                      className="font-pixel text-[7px] uppercase px-1"
                      style={{
                        color: "var(--error)",
                        background: "var(--error-bg, rgba(255,0,0,0.1))",
                      }}
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))
      ) : (
        <span
          className="font-pixel text-[9px] text-center py-4"
          style={{ color: "var(--foreground-muted)" }}
        >
          No party members
        </span>
      )}

      {/* ── AI/Player control toggle ───────────────────────── */}
      <div className="border-t border-[var(--foreground-muted)]/20 pt-2 mt-1">
        <span
          className="font-pixel text-[8px] uppercase tracking-wider block mb-2"
          style={{ color: "var(--foreground-muted)" }}
        >
          Control
        </span>
        <PCControlPanel sessionId={sessionId} onClose={() => {}} />
      </div>
    </div>
  );
}
