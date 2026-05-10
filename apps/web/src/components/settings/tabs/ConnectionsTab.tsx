"use client";

/**
 * Connections tab — list of user-managed LLM provider connections.
 *
 * Rows show kind icon, model count, optional health badge (last test
 * result + latency), and Test / Edit / Delete actions. Adding triggers
 * the AddConnectionModal upstream. State + server-sync are owned by
 * SettingsContext; this component is presentation-only.
 */

import * as React from "react";
import type { Connection, ConnectionHealth, ConnectionKind } from "@mythxengine/agents/config";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "../SettingsSection";
import { DetectedCLIs } from "../DetectedCLIs";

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

function HealthBadge({ health, testing }: { health?: ConnectionHealth; testing: boolean }) {
  if (testing) {
    return (
      <span
        className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-pixel"
        aria-label="Testing"
      >
        … testing
      </span>
    );
  }
  if (!health) return null;
  if (health.status === "ok") {
    const latency = health.latency != null ? `${health.latency}ms` : "ok";
    return (
      <span
        className="text-[length:var(--typo-label)] text-green-400 font-pixel"
        title={health.lastCheck ? `Last check: ${health.lastCheck}` : undefined}
        aria-label={`Healthy, ${latency}`}
      >
        ✓ {latency}
      </span>
    );
  }
  if (health.status === "fail") {
    return (
      <span
        // inline-block + align-bottom so max-w-[12rem] + truncate actually
        // bite — a plain inline span ignores width constraints and would
        // expand the row instead of falling back to the title tooltip.
        className="inline-block max-w-[12rem] truncate align-bottom text-[length:var(--typo-label)] text-red-400 font-pixel"
        title={health.error ?? undefined}
        aria-label={`Failed: ${health.error ?? "unknown error"}`}
      >
        ✕ {health.error ?? "failed"}
      </span>
    );
  }
  return (
    <span
      className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] font-pixel"
      aria-label="Unknown"
    >
      ? unknown
    </span>
  );
}

export interface ConnectionsTabProps {
  connections: Connection[];
  onAdd?: () => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** Ping the connection's provider and update its `health` field. */
  onTest?: (id: string) => void | Promise<void>;
  /**
   * Append a Connection produced by the DetectedCLIs one-click flow.
   * Distinct from `onAdd` (which opens the manual modal) so the parent
   * can apply different defaults (e.g. auto-assign to the small tier
   * since Claude Pro caps don't apply to API-tier usage).
   */
  onCreate?: (connection: Connection) => void;
  className?: string;
}

export function ConnectionsTab({
  connections,
  onAdd,
  onEdit,
  onDelete,
  onTest,
  onCreate,
  className,
}: ConnectionsTabProps) {
  // Track which connection rows have an in-flight test so we can render the
  // "… testing" badge without forcing the parent to manage it.
  const [testingIds, setTestingIds] = React.useState<Set<string>>(() => new Set());

  const handleTest = React.useCallback(
    async (id: string) => {
      if (!onTest) return;
      setTestingIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      try {
        await onTest(id);
      } finally {
        setTestingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [onTest]
  );
  return (
    <div className={cn("space-y-6", className)}>
      {/* Detected CLIs sit above the Connections list so the
          one-click subscription path is visible before the user has
          to think about API keys. The section is small (1 row per
          CLI today) so it doesn't compete for attention with the
          existing list when populated. */}
      <DetectedCLIs connections={connections} onCreate={onCreate} />

      <SettingsSection
        icon="🔗"
        title="Connections"
        description="LLM provider connections used by chat, world generation, and AI companions. Each connection's models can be assigned to a tier or role under AI Config."
      >
        {connections.length === 0 ? (
          <div className="text-center py-6 text-[var(--foreground-muted)] font-pixel text-[length:var(--typo-body)]">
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
                    <div className="font-pixel text-[length:var(--typo-body)] truncate">
                      {conn.name}
                      {conn.builtin ? (
                        <span className="ml-2 text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                          [built-in]
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[length:var(--typo-label)] text-[var(--foreground-muted)] truncate flex items-center gap-2">
                      <span>
                        {KIND_LABEL[conn.kind]} · {conn.availableModels.length} model
                        {conn.availableModels.length === 1 ? "" : "s"}
                        {conn.enabled ? "" : " · disabled"}
                      </span>
                      <HealthBadge health={conn.health} testing={testingIds.has(conn.id)} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {onTest ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      pixelFont
                      onClick={() => handleTest(conn.id)}
                      disabled={testingIds.has(conn.id)}
                    >
                      {testingIds.has(conn.id) ? "Testing…" : "Test"}
                    </Button>
                  ) : null}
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
