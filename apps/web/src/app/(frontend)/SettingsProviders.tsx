"use client";

import { ReactNode } from "react";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { SettingsHotkeyProvider } from "@/components/settings";

/**
 * Default AI models available in the app
 */
const DEFAULT_AI_MODELS = [
  { id: "gpt-4", name: "GPT-4", description: "Most capable OpenAI model" },
  { id: "gpt-4-turbo", name: "GPT-4 Turbo", description: "Faster GPT-4 variant" },
  { id: "gpt-3.5-turbo", name: "GPT-3.5 Turbo", description: "Fast and cost-effective" },
  { id: "claude-3-opus", name: "Claude 3 Opus", description: "Most capable Anthropic model" },
  { id: "claude-3-sonnet", name: "Claude 3 Sonnet", description: "Balanced performance" },
];

/**
 * Global settings providers for the frontend
 *
 * Provides:
 * - SettingsContext for persistent settings (localStorage)
 * - SettingsHotkeyProvider for Cmd+, / Ctrl+, hotkey
 * - Role-based tab visibility (AI Config hidden for non-admins)
 */
export function SettingsProviders({ children }: { children: ReactNode }) {
  return (
    <SettingsProvider>
      <SettingsHotkeyProvider
        aiModels={DEFAULT_AI_MODELS}
        audioAvailable={false}
        onResetDefaults={() => {
          // Could show a toast here
          console.log("[Settings] Reset to defaults");
        }}
      >
        {children}
      </SettingsHotkeyProvider>
    </SettingsProvider>
  );
}
