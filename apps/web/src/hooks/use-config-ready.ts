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

import { useSettings } from "@/contexts/SettingsContext";

export interface ConfigReadyState {
  /** At least one LLM connection exists. */
  llmReady: boolean;
  /**
   * Image-gen has a non-empty pixelgen URL. Image gen is opt-in;
   * gameplay continues without it (frame_scene fails-soft on the
   * scene image), so this only blocks the `/image-gen` page.
   */
  imagegenReady: boolean;
}

export function useConfigReady(): ConfigReadyState {
  const { settings } = useSettings();
  return {
    llmReady: settings.llm.connections.length > 0,
    imagegenReady: settings.imageGen.pixelgenUrl.trim().length > 0,
  };
}
