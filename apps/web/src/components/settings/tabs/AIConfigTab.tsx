"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { PixelSlider } from "@/components/ui/pixel-slider";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";

/**
 * AI configuration settings
 */
export interface AISettings {
  /** Selected model identifier */
  model: string;
  /** Temperature for generation (0.0 - 2.0) */
  temperature: number;
  /** Maximum tokens for responses */
  maxTokens: number;
  /** Agent automation mode */
  agentMode: "manual" | "assist" | "auto";
}

/**
 * Available model option
 */
export interface ModelOption {
  id: string;
  name: string;
  description?: string;
}

export interface AIConfigTabProps {
  /** Current settings */
  settings: AISettings;
  /** Callback when settings change */
  onChange: (settings: AISettings) => void;
  /** Available models */
  models?: ModelOption[];
  /** Show advanced options */
  showAdvanced?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * AIConfigTab - AI configuration settings panel
 *
 * Controls for LLM model selection, temperature, token limits, and agent behavior.
 *
 * @example
 * ```tsx
 * <AIConfigTab
 *   settings={aiSettings}
 *   onChange={setAISettings}
 *   models={[
 *     { id: "gpt-4", name: "GPT-4" },
 *     { id: "claude-3", name: "Claude 3" },
 *   ]}
 * />
 * ```
 */
export function AIConfigTab({
  settings,
  onChange,
  models = defaultModels,
  showAdvanced = false,
  className,
}: AIConfigTabProps) {
  const updateSetting = <K extends keyof AISettings>(
    key: K,
    value: AISettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className={cn("space-y-6", className)}>
      {/* Model Selection */}
      <SettingsSection icon="🤖" title="Model">
        <SettingsRow label="AI Model">
          <Select
            variant="pixel"
            value={settings.model}
            onChange={(e) => updateSetting("model", e.target.value)}
            className="w-44"
          >
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </Select>
        </SettingsRow>
        {models.find((m) => m.id === settings.model)?.description && (
          <p className="text-xs text-[var(--foreground-muted)]">
            {models.find((m) => m.id === settings.model)?.description}
          </p>
        )}
      </SettingsSection>

      {/* Generation Parameters */}
      <SettingsSection icon="🎚" title="Generation">
        <div className="space-y-4">
          <SettingsRow label="Temperature" stacked>
            <PixelSlider
              value={settings.temperature}
              min={0}
              max={2}
              step={0.1}
              onChange={(value) => updateSetting("temperature", value)}
              showValue
              formatValue={(v) => v.toFixed(1)}
            />
            <p className="text-xs text-[var(--foreground-muted)] mt-1">
              Lower = more focused, higher = more creative
            </p>
          </SettingsRow>

          <SettingsRow label="Max tokens">
            <Input
              type="number"
              variant="pixel"
              value={settings.maxTokens}
              min={100}
              max={8000}
              step={100}
              onChange={(e) =>
                updateSetting("maxTokens", parseInt(e.target.value, 10) || 1000)
              }
              className="w-24 text-right"
            />
          </SettingsRow>
        </div>
      </SettingsSection>

      {/* Agent Mode */}
      <SettingsSection icon="🎮" title="Agent Mode">
        <SettingsRow label="Automation level">
          <Select
            variant="pixel"
            value={settings.agentMode}
            onChange={(e) =>
              updateSetting("agentMode", e.target.value as AISettings["agentMode"])
            }
            className="w-36"
          >
            <option value="manual">Manual</option>
            <option value="assist">Assist</option>
            <option value="auto">Auto</option>
          </Select>
        </SettingsRow>
        <p className="text-xs text-[var(--foreground-muted)]">
          {settings.agentMode === "manual" && "Full player control, GM suggests actions"}
          {settings.agentMode === "assist" && "AI helps with mechanics, player drives story"}
          {settings.agentMode === "auto" && "AI handles routine actions automatically"}
        </p>
      </SettingsSection>

      {/* Advanced (if enabled) */}
      {showAdvanced && (
        <SettingsSection icon="⚙️" title="Advanced">
          <p className="text-xs text-[var(--foreground-muted)] italic">
            Advanced options coming soon...
          </p>
        </SettingsSection>
      )}
    </div>
  );
}

/**
 * Default available models
 */
const defaultModels: ModelOption[] = [
  { id: "gpt-4", name: "GPT-4", description: "Most capable, best for complex scenarios" },
  { id: "gpt-3.5", name: "GPT-3.5", description: "Faster responses, good for most tasks" },
  { id: "claude-3", name: "Claude 3", description: "Balanced capability and speed" },
  { id: "local", name: "Local Model", description: "Run locally via Ollama" },
];

/**
 * Default AI settings
 */
export const defaultAISettings: AISettings = {
  model: "gpt-4",
  temperature: 0.7,
  maxTokens: 2000,
  agentMode: "assist",
};
