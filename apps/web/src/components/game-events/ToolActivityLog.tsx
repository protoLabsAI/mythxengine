"use client";

import type { UIMessage } from "ai";
import { filterLogMessages } from "@/utils/messageFilter";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";

export interface ToolActivityLogProps {
  messages: UIMessage[];
  className?: string;
}

/** Icons for common tool categories */
const TOOL_ICONS: Record<string, string> = {
  roll_dice: "🎲",
  roll_test: "🎲",
  attack: "⚔",
  start_combat: "⚔",
  end_combat: "⚔",
  load_session: "📋",
  load_world_summary: "🌍",
  get_character: "👤",
  heal_character: "👤",
  damage_character: "👤",
  apply_condition: "👤",
  remove_condition: "👤",
  advance_time: "⏰",
  get_time: "⏰",
  add_note: "📝",
  start_turns: "🔄",
  advance_turn: "🔄",
  request_player_input: "💬",
  submit_ai_player_action: "🤖",
  get_ai_player_context: "🤖",
};

function getToolIcon(toolName: string): string {
  return TOOL_ICONS[toolName] ?? "🔧";
}

/**
 * ToolActivityLog — Renders tool calls and results as compact log entries.
 * Displayed in the game log drawer alongside GameEventFeed.
 */
export function ToolActivityLog({ messages, className }: ToolActivityLogProps) {
  const logMessages = filterLogMessages(messages);

  if (logMessages.length === 0) return null;

  // Extract tool invocations from assistant messages
  const entries: Array<{ id: string; icon: string; label: string; time: string }> = [];

  for (const msg of logMessages) {
    if (msg.role === "assistant") {
      for (const part of msg.parts) {
        if (part.type === "tool-invocation" && "toolInvocation" in part) {
          const inv = (part as { toolInvocation: { toolName: string; toolCallId: string } })
            .toolInvocation;
          entries.push({
            id: inv.toolCallId,
            icon: getToolIcon(inv.toolName),
            label: inv.toolName.replace(/_/g, " "),
            time: "",
          });
        }
      }
    }
  }

  // Show most recent 20
  const recent = entries.slice(-20);

  return (
    <div className={className}>
      {recent.map((entry) => (
        <div
          key={entry.id}
          className="flex items-center gap-1.5 px-2 py-0.5"
          style={{ color: "var(--foreground-muted)" }}
        >
          <span className="text-[10px]">{entry.icon}</span>
          <span className={cn(typo.secondary, "truncate")}>{entry.label}</span>
        </div>
      ))}
    </div>
  );
}
