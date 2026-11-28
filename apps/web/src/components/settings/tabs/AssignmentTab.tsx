"use client";

/**
 * Assignment tab — pick which Connection + model powers each tier and role.
 *
 * This is the user-facing payoff of the connections redesign: a user can pin
 * `smart` to "Claude Code OAuth · claude-opus-4-7" and `fast` to "Protolabs ·
 * llama-3.3-70b" and the GM agent automatically routes to each. Per-role
 * overrides (e.g. world-generator → a specific creative model) are collapsed
 * by default and shown on demand.
 *
 * Mutations flow through `setAssignment`; SettingsContext fires the server
 * POST so chat / world-gen pick up the new mapping on the next request.
 */

import * as React from "react";
import type {
  Connection,
  ConnectionModelRef,
  TierRoleAssignment,
} from "@mythxengine/agents/config";
// Role + tier types AND constants live in @mythxengine/types so the UI can
// derive its display lists from the same source the resolver uses. Adding
// a new role / changing a tier mapping in one place flows through to this
// settings UI without a separate edit here.
import {
  RPG_AGENT_ROLES,
  ROLE_TO_TIER,
  TIER_NAMES,
  type RPGAgentRole,
  type TierName,
} from "@mythxengine/types";
import { cn } from "@/lib/utils";
import { Select } from "@mythxengine/glyphkit";
import { Button } from "@mythxengine/glyphkit";
import { Label } from "@mythxengine/glyphkit";
import { SettingsSection } from "../SettingsSection";

// Display metadata is the only thing this UI owns — the tier id list and
// the role-to-tier mapping come from @mythxengine/types so they can't drift.
const TIER_HINTS: Record<TierName, string> = {
  fast: "Quick responses, low cost. Used for lookups and companions; reserved for GM narration.",
  smart:
    "Maximum capability. No role defaults here; the orchestrator uses it if creative is unset.",
  creative: "Used for the orchestrator (main GM) and world generation.",
};

const TIER_LABELS: Record<TierName, string> = {
  fast: "Fast",
  smart: "Smart",
  creative: "Creative",
};

const TIER_DISPLAY: Array<{ id: TierName; label: string; hint: string }> = TIER_NAMES.map((id) => ({
  id,
  label: TIER_LABELS[id],
  hint: TIER_HINTS[id],
}));

// Per-role human-readable label. Adding a role to RPG_AGENT_ROLES without
// adding a label here is a TS error (`satisfies` enforces exhaustiveness)
// so the UI surfaces every shipped role automatically.
const ROLE_LABELS = {
  orchestrator: "Orchestrator (GM)",
  "ai-player": "AI Companion",
  "player-researcher": "Player Researcher",
  "world-generator": "World Generator",
  "deep-roleplay": "Deep Roleplay",
  "combat-narrator": "Combat Narrator",
  "scene-framer": "Scene Framer",
  "ambient-narrator": "Ambient Narrator",
  "gm-narrator": "GM Narrator",
} satisfies Record<RPGAgentRole, string>;

const ROLE_DISPLAY: Array<{ id: RPGAgentRole; label: string; tier: TierName }> =
  RPG_AGENT_ROLES.map((id) => ({
    id,
    label: ROLE_LABELS[id],
    tier: ROLE_TO_TIER[id],
  }));

// "<connectionId>::<modelId>" — the dropdown value format. Empty string =
// unset / inherit-from-tier.
const SEPARATOR = "::";

export interface AssignmentTabProps {
  connections: Connection[];
  assignment: TierRoleAssignment;
  onChange: (assignment: TierRoleAssignment) => void;
  className?: string;
}

interface ModelOption {
  value: string; // <connectionId>::<modelId> or "" for unset
  label: string;
  /** True when the underlying connection is enabled and the model exists. */
  active: boolean;
}

function buildOptions(connections: Connection[], current?: ConnectionModelRef): ModelOption[] {
  const options: ModelOption[] = [{ value: "", label: "— inherit —", active: true }];
  for (const conn of connections) {
    const enabled = conn.enabled !== false;
    for (const modelId of conn.availableModels) {
      options.push({
        value: `${conn.id}${SEPARATOR}${modelId}`,
        label: `${conn.name} · ${modelId}${enabled ? "" : " (disabled)"}`,
        active: enabled,
      });
    }
  }
  // If the current selection points at a connection or model that no longer
  // exists, surface it as a stale option so the user can see + clear it.
  if (current) {
    const value = `${current.connectionId}${SEPARATOR}${current.modelId}`;
    if (!options.some((o) => o.value === value)) {
      options.push({
        value,
        label: `(missing connection) · ${current.modelId}`,
        active: false,
      });
    }
  }
  return options;
}

function refToValue(ref?: ConnectionModelRef): string {
  if (!ref) return "";
  return `${ref.connectionId}${SEPARATOR}${ref.modelId}`;
}

function valueToRef(value: string): ConnectionModelRef | undefined {
  if (!value) return undefined;
  const idx = value.indexOf(SEPARATOR);
  if (idx === -1) return undefined;
  return {
    connectionId: value.slice(0, idx),
    modelId: value.slice(idx + SEPARATOR.length),
  };
}

export function AssignmentTab({
  connections,
  assignment,
  onChange,
  className,
}: AssignmentTabProps) {
  const [showRoleOverrides, setShowRoleOverrides] = React.useState(false);

  const updateTier = React.useCallback(
    (tier: TierName, value: string) => {
      const ref = valueToRef(value);
      const tiers = { ...assignment.tiers };
      if (ref) tiers[tier] = ref;
      else delete tiers[tier];
      onChange({ ...assignment, tiers });
    },
    [assignment, onChange]
  );

  const updateRole = React.useCallback(
    (role: RPGAgentRole, value: string) => {
      const ref = valueToRef(value);
      const roles = { ...assignment.roles };
      if (ref) roles[role] = ref;
      else delete roles[role];
      onChange({ ...assignment, roles });
    },
    [assignment, onChange]
  );

  const resetAll = React.useCallback(() => {
    onChange({ tiers: {}, roles: {} });
  }, [onChange]);

  const hasConnections = connections.length > 0;
  const totalAssignments =
    Object.keys(assignment.tiers).length + Object.keys(assignment.roles).length;

  return (
    <div className={cn("space-y-6", className)}>
      <SettingsSection
        icon="🎯"
        title="Tier Assignments"
        description="Pick which Connection + model powers each tier. The GM agent and other roles inherit from their default tier unless you override per-role below."
      >
        {!hasConnections ? (
          <div className="text-center py-4 text-[var(--foreground-muted)] font-pixel text-[length:var(--typo-body)]">
            Add a Connection in the CONNECTIONS tab first.
          </div>
        ) : (
          <div className="space-y-3">
            {TIER_DISPLAY.map(({ id, label, hint }) => {
              const ref = assignment.tiers[id];
              const options = buildOptions(connections, ref);
              return (
                <div key={id} className="space-y-1">
                  <Label className="font-pixel text-[length:var(--typo-label)] uppercase">
                    {label}
                  </Label>
                  <Select
                    variant="pixel"
                    value={refToValue(ref)}
                    onChange={(e) => updateTier(id, e.target.value)}
                  >
                    {options.map((opt) => (
                      <option key={opt.value || "unset"} value={opt.value} disabled={!opt.active}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                  <p className="text-[length:var(--typo-label)] text-[var(--foreground-muted)]">
                    {hint}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </SettingsSection>

      {hasConnections && (
        <SettingsSection
          icon="🎭"
          title="Role Overrides"
          description="Pin a specific Connection + model for a single role. Leave any role on “inherit” to use its tier assignment above."
        >
          <Button
            variant="secondary"
            size="sm"
            pixelFont
            onClick={() => setShowRoleOverrides((v) => !v)}
            className="w-full"
          >
            {showRoleOverrides ? "Hide" : "Show"} role overrides (
            {Object.keys(assignment.roles).length} active)
          </Button>

          {showRoleOverrides && (
            <div className="space-y-3 pt-3">
              {ROLE_DISPLAY.map(({ id, label, tier }) => {
                const ref = assignment.roles[id];
                const options = buildOptions(connections, ref);
                return (
                  <div key={id} className="space-y-1">
                    <Label className="font-pixel text-[length:var(--typo-label)] uppercase">
                      {label}
                      <span className="ml-2 text-[10px] text-[var(--foreground-muted)] normal-case">
                        defaults to {tier}
                      </span>
                    </Label>
                    <Select
                      variant="pixel"
                      value={refToValue(ref)}
                      onChange={(e) => updateRole(id, e.target.value)}
                    >
                      {options.map((opt) => (
                        <option key={opt.value || "unset"} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>
          )}
        </SettingsSection>
      )}

      {totalAssignments > 0 && (
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" pixelFont onClick={resetAll}>
            Clear all assignments
          </Button>
        </div>
      )}
    </div>
  );
}
