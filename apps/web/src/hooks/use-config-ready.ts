"use client";

/**
 * useConfigReady — derived readiness flags for the LLM and image-gen
 * config slots.
 *
 * `<ConfigSetupGate>` consumes this to decide whether to render its
 * setup-prompt dialog or pass through to the page content.
 *
 * Both flags read from the in-memory settings (already mirrored to
 * disk via SettingsContext's POST hooks, so server-side checks see
 * the same values).
 */

import type { Connection, TierRoleAssignment } from "@mythxengine/agents/config";
import { TIER_NAMES } from "@mythxengine/types";
import { useSettings } from "@/contexts/SettingsContext";

export interface ConfigReadyState {
  /**
   * Every tier (`TIER_NAMES`) has a model assigned: its assignment names
   * a connection that exists and is enabled, and carries a non-empty
   * modelId. A connection with no tier assignment is NOT ready — the
   * first GM turn would fail to resolve a model (#1351).
   */
  llmReady: boolean;
  /**
   * Image-gen has a non-empty pixelgen URL. Image gen is opt-in;
   * gameplay continues without it (frame_scene fails-soft on the
   * scene image), so this only blocks the `/image-gen` page.
   */
  imagegenReady: boolean;
}

/**
 * True when every tier resolves to a model on an existing, enabled
 * connection. Mirrors the connections resolver, which drops a tier whose
 * connection is missing or disabled (and, via `ConnectionSchema`, treats a
 * connection without an `enabled` field as enabled).
 */
export function everyTierAssigned(
  connections: readonly Connection[],
  assignment: TierRoleAssignment
): boolean {
  return TIER_NAMES.every((tier) => {
    const ref = assignment.tiers[tier];
    if (!ref || ref.modelId.trim().length === 0) return false;
    const conn = connections.find((c) => c.id === ref.connectionId);
    // `enabled` defaults to true in ConnectionSchema, and the client loads
    // connections from localStorage without that parse — so only an
    // explicit `false` disables, exactly as the server resolver reads it.
    return conn !== undefined && conn.enabled !== false;
  });
}

export function useConfigReady(): ConfigReadyState {
  const { settings } = useSettings();
  return {
    llmReady: everyTierAssigned(settings.llm.connections, settings.llm.assignment),
    imagegenReady: settings.imageGen.pixelgenUrl.trim().length > 0,
  };
}
