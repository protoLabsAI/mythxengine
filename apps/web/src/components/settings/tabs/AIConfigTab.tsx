"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "../SettingsSection";
import { SettingsRow } from "../SettingsRow";
import { defaultAISettings } from "@/contexts/SettingsContext";
import type { AISettings } from "@/contexts/SettingsContext";

export { defaultAISettings };

export type { AISettings };

export interface ModelOption {
  id: string;
  name: string;
  description?: string;
}

export interface AIConfigTabProps {
  settings: AISettings;
  onChange: (settings: AISettings) => void;
  className?: string;
}

export function AIConfigTab({ settings, onChange, className }: AIConfigTabProps) {
  const [showKey, setShowKey] = React.useState(false);
  const [models, setModels] = React.useState<ModelOption[]>([]);
  const [fetchingModels, setFetchingModels] = React.useState(false);
  const [modelError, setModelError] = React.useState<string | null>(null);

  const update = <K extends keyof AISettings>(key: K, value: AISettings[K]) =>
    onChange({ ...settings, [key]: value });

  // Fetch available models whenever the API key changes (debounced, abortable)
  React.useEffect(() => {
    const key = settings.apiKey.trim();
    if (!key) {
      setModels([]);
      setModelError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setFetchingModels(true);
      setModelError(null);
      try {
        const res = await fetch("/api/config/models", {
          headers: { Authorization: `Bearer ${key}` },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const data = await res.json();
        if (!res.ok) {
          setModelError(data.error ?? "Failed to load models");
          setModels([]);
        } else {
          setModels(data.models ?? []);
          setModelError(null);
        }
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        setModelError("Could not reach server");
        setModels([]);
      } finally {
        if (!controller.signal.aborted) setFetchingModels(false);
      }
    }, 600);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [settings.apiKey]);

  return (
    <div className={cn("space-y-6", className)}>
      {/* API Key */}
      <SettingsSection icon="🔑" title="Gateway">
        <SettingsRow label="Base URL">
          <Input
            type="url"
            variant="pixel"
            value={settings.baseUrl}
            onChange={(e) => update("baseUrl", e.target.value)}
            placeholder="https://api.proto-labs.ai/v1"
            className="w-72 font-mono text-xs"
            autoComplete="off"
          />
        </SettingsRow>
        <SettingsRow label="API Key">
          <div className="flex items-center gap-1">
            <Input
              type={showKey ? "text" : "password"}
              variant="pixel"
              value={settings.apiKey}
              onChange={(e) => update("apiKey", e.target.value)}
              placeholder="sk-gateway-..."
              className="w-44 font-mono text-xs"
              autoComplete="off"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowKey((v) => !v)}
              className="px-2 text-xs"
              type="button"
            >
              {showKey ? "hide" : "show"}
            </Button>
          </div>
        </SettingsRow>
        <p className="text-xs text-[var(--foreground-muted)]">
          {settings.apiKey
            ? fetchingModels
              ? "Loading models…"
              : modelError
                ? `⚠ ${modelError}`
                : `${models.length} model${models.length !== 1 ? "s" : ""} available`
            : "Enter your gateway key to enable AI features"}
        </p>
      </SettingsSection>

      {/* Model */}
      <SettingsSection icon="🤖" title="Model">
        <SettingsRow label="Active model">
          {models.length > 0 ? (
            <Select
              variant="pixel"
              value={settings.modelOverride}
              onChange={(e) => update("modelOverride", e.target.value)}
              className="w-44"
            >
              <option value="">Server default</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-xs text-[var(--foreground-muted)] italic">
              {settings.apiKey ? "—" : "Set API key first"}
            </span>
          )}
        </SettingsRow>
        <p className="text-xs text-[var(--foreground-muted)]">
          {settings.modelOverride
            ? `Using: ${settings.modelOverride}`
            : "Using server default from llm-config.json"}
        </p>
      </SettingsSection>

      {/* Agent Mode — hidden until AI assist is wired up. The
          settings.agentMode value still defaults to "assist" via
          defaultAISettings; nothing reads it yet, but leaving the
          underlying state intact means we can re-enable this section
          without a migration. */}
      {/*
      <SettingsSection icon="🎮" title="Agent Mode">
        <SettingsRow label="Automation level">
          <Select
            variant="pixel"
            value={settings.agentMode}
            onChange={(e) => update("agentMode", e.target.value as AISettings["agentMode"])}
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
      */}
    </div>
  );
}
