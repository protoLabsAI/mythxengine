"use client";

/**
 * Connections tab — list of user-managed LLM provider connections.
 *
 * P1 stub: shows the list (with built-in flag, kind icon, model count) and
 * an "Add Connection" placeholder button. Add/edit/delete modal + fetch-models
 * + health check land in subsequent rounds. The state slice and server-sync
 * are already wired up via SettingsContext.
 */

import * as React from "react";
import type { Connection, ConnectionKind } from "@mythxengine/agents/config";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "../SettingsSection";

const KIND_LABEL: Record<ConnectionKind, string> = {
  anthropic: "Anthropic",
  "anthropic-oauth": "Claude OAuth",
  "openai-compatible": "OpenAI-compatible",
};

const KIND_ICON: Record<ConnectionKind, string> = {
  anthropic: "🅰️",
  "anthropic-oauth": "🔐",
  "openai-compatible": "🔌",
};

export interface ConnectionsTabProps {
  connections: Connection[];
  onAdd?: () => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  className?: string;
}

export function ConnectionsTab({
  connections,
  onAdd,
  onEdit,
  onDelete,
  className,
}: ConnectionsTabProps) {
  return (
    <div className={cn("space-y-6", className)}>
      <SettingsSection
        icon="🔗"
        title="Connections"
        description="LLM provider connections used by chat, world generation, and AI companions. Each connection's models can be assigned to a tier or role under AI Config."
      >
        {connections.length === 0 ? (
          <div className="text-center py-6 text-[var(--foreground-muted)] font-pixel text-sm">
            No connections yet. Add one to get started.
          </div>
        ) : (
          <ul className="space-y-2">
            {connections.map((conn) => (
              <li
                key={conn.id}
                className={cn(
                  "flex items-center justify-between gap-2",
                  "px-3 py-2 border border-[var(--foreground-muted)]/30 rounded-none",
                  "bg-[var(--background)]/40"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span aria-hidden>{KIND_ICON[conn.kind]}</span>
                  <div className="min-w-0">
                    <div className="font-pixel text-sm truncate">
                      {conn.name}
                      {conn.builtin ? (
                        <span className="ml-2 text-xs text-[var(--foreground-muted)]">
                          [built-in]
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-[var(--foreground-muted)] truncate">
                      {KIND_LABEL[conn.kind]} · {conn.availableModels.length} model
                      {conn.availableModels.length === 1 ? "" : "s"}
                      {conn.enabled ? "" : " · disabled"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onEdit ? (
                    <Button size="sm" variant="secondary" pixelFont onClick={() => onEdit(conn.id)}>
                      Edit
                    </Button>
                  ) : null}
                  {onDelete && !conn.builtin ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      pixelFont
                      onClick={() => onDelete(conn.id)}
                    >
                      Delete
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="pt-3">
          <Button
            variant="default"
            size="sm"
            pixelFont
            onClick={onAdd}
            disabled={!onAdd}
            className="w-full"
          >
            + Add Connection
          </Button>
        </div>
      </SettingsSection>
    </div>
  );
}
