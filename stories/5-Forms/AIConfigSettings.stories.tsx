import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import {
  AIConfigTab,
  defaultAISettings,
  type AISettings,
  type ModelOption,
} from "@/components/settings";

/**
 * AIConfigTab provides controls for LLM model selection, generation parameters,
 * and agent behavior settings. This is one of the tabs in the Settings overlay.
 */
const meta: Meta<typeof AIConfigTab> = {
  title: "5 Forms/AIConfigSettings",
  component: AIConfigTab,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-[400px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AIConfigTab>;

const defaultModels: ModelOption[] = [
  { id: "gpt-4", name: "GPT-4", description: "Most capable, best for complex scenarios" },
  { id: "gpt-3.5", name: "GPT-3.5", description: "Faster responses, good for most tasks" },
  { id: "claude-3", name: "Claude 3", description: "Balanced capability and speed" },
  { id: "local", name: "Local Model", description: "Run locally via Ollama" },
];

/**
 * Default AI configuration
 */
export const Default: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>(defaultAISettings);
    return <AIConfigTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * With custom model list
 */
export const CustomModels: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>(defaultAISettings);
    const customModels: ModelOption[] = [
      { id: "gpt-4-turbo", name: "GPT-4 Turbo", description: "Latest and fastest GPT-4" },
      { id: "claude-3-opus", name: "Claude 3 Opus", description: "Most capable Claude model" },
      { id: "claude-3-sonnet", name: "Claude 3 Sonnet", description: "Balanced performance" },
      { id: "llama-3-70b", name: "Llama 3 70B", description: "Open source, local" },
      { id: "mixtral-8x7b", name: "Mixtral 8x7B", description: "Fast mixture of experts" },
    ];
    return (
      <AIConfigTab
        settings={settings}
        onChange={setSettings}
        models={customModels}
      />
    );
  },
};

/**
 * High creativity settings
 */
export const HighCreativity: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>({
      model: "gpt-4",
      temperature: 1.5,
      maxTokens: 4000,
      agentMode: "auto",
    });
    return <AIConfigTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Deterministic/focused settings
 */
export const Deterministic: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>({
      model: "gpt-4",
      temperature: 0.2,
      maxTokens: 1000,
      agentMode: "manual",
    });
    return <AIConfigTab settings={settings} onChange={setSettings} />;
  },
};

/**
 * Local model selected
 */
export const LocalModel: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>({
      model: "local",
      temperature: 0.7,
      maxTokens: 2000,
      agentMode: "assist",
    });
    return (
      <AIConfigTab
        settings={settings}
        onChange={setSettings}
        models={defaultModels}
      />
    );
  },
};

/**
 * All agent modes
 */
export const AgentModes: Story = {
  decorators: [
    (Story) => (
      <div className="w-[450px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [settings, setSettings] = useState<AISettings>(defaultAISettings);

    return (
      <div className="space-y-4">
        <AIConfigTab settings={settings} onChange={setSettings} />

        <div className="border-t-2 border-[var(--foreground-muted)]/30 pt-4 mt-4">
          <div className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
            MODE EXPLANATIONS
          </div>
          <div className="space-y-2 text-xs text-[var(--foreground)]">
            <div>
              <strong>Manual:</strong> You control everything, AI only provides suggestions
            </div>
            <div>
              <strong>Assist:</strong> AI handles mechanics, you drive the narrative
            </div>
            <div>
              <strong>Auto:</strong> AI handles routine actions automatically
            </div>
          </div>
        </div>
      </div>
    );
  },
};

/**
 * Interactive with state display
 */
export const Interactive: Story = {
  decorators: [
    (Story) => (
      <div className="w-[450px] bg-[var(--surface)] p-4 border-2 border-[var(--foreground-muted)]/30">
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [settings, setSettings] = useState<AISettings>(defaultAISettings);

    return (
      <div className="space-y-4">
        <AIConfigTab
          settings={settings}
          onChange={setSettings}
          models={defaultModels}
        />

        <div className="border-t-2 border-[var(--foreground-muted)]/30 pt-4 mt-4">
          <div className="font-pixel text-xs text-[var(--foreground-muted)] mb-2">
            CURRENT VALUES
          </div>
          <pre className="text-xs text-[var(--foreground)] bg-[var(--background)] p-2 overflow-auto">
            {JSON.stringify(settings, null, 2)}
          </pre>
        </div>
      </div>
    );
  },
};

/**
 * With advanced options enabled
 */
export const WithAdvanced: Story = {
  render: () => {
    const [settings, setSettings] = useState<AISettings>(defaultAISettings);
    return (
      <AIConfigTab
        settings={settings}
        onChange={setSettings}
        showAdvanced
      />
    );
  },
};
