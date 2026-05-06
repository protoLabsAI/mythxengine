/**
 * Quick-pick presets for the "Add Connection" modal.
 *
 * Pasting a baseUrl correctly is the most error-prone step in adding a
 * provider — every gateway has its own path convention and a typo'd URL
 * means a discovery 404 the user has to debug. AionUi solved this with a
 * platform dropdown; we do the same here.
 *
 * Each preset pre-fills `kind`, `baseUrl`, and a sensible default `name`.
 * The user can edit any field afterwards (presets seed the form, they
 * don't lock it). Selecting "Custom" clears the form back to defaults
 * so the user can type freely.
 *
 * baseUrl values reflect what the provider expects at the `/models`
 * endpoint at the time of writing. The fetch-models flow will retry
 * common path conventions if these go stale, but starting at the right
 * one saves a roundtrip + makes the saved Connection.baseUrl land on
 * the prefix the SDK should hit (see resolvedBaseUrl normalization).
 */

import type { OAuthSource } from "@mythxengine/agents/config";

interface BasePreset {
  /** Stable identifier; also the dropdown's `value`. */
  id: string;
  /** What the dropdown shows. */
  label: string;
  /** One-line hint shown under the dropdown when this preset is active. */
  hint: string;
  /** Default `name` to seed (user can edit before saving). */
  defaultName: string;
}

/**
 * Discriminated union mirroring the Connection schema's per-kind shape.
 * Encoding the invariants (openai-compatible REQUIRES baseUrl,
 * anthropic-oauth REQUIRES oauthSource) in the type stops invalid presets
 * from compiling rather than relying on a runtime test sweep.
 */
export type ConnectionPreset =
  | (BasePreset & {
      kind: "anthropic";
      baseUrl?: string;
      oauthSource?: never;
    })
  | (BasePreset & {
      kind: "anthropic-oauth";
      baseUrl?: string;
      oauthSource: OAuthSource;
    })
  | (BasePreset & {
      kind: "openai-compatible";
      baseUrl: string;
      oauthSource?: never;
    });

export const CUSTOM_PRESET_ID = "custom";

export const CONNECTION_PRESETS: ConnectionPreset[] = [
  {
    id: "anthropic-direct",
    label: "Anthropic (direct)",
    hint: "Personal Anthropic API key against api.anthropic.com.",
    kind: "anthropic",
    defaultName: "Anthropic",
  },
  {
    id: "anthropic-oauth-claude-cli",
    label: "Claude Code OAuth",
    hint: "Reuses the Claude CLI session token (no API key needed).",
    kind: "anthropic-oauth",
    oauthSource: "claude-cli",
    defaultName: "Claude Code",
  },
  {
    id: "openai-direct",
    label: "OpenAI",
    hint: "api.openai.com — needs an OpenAI key, not an Anthropic one.",
    kind: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    defaultName: "OpenAI",
  },
  {
    id: "protolabs-gateway",
    label: "Protolabs Gateway",
    hint: "Internal gateway covering multiple upstreams behind one key.",
    kind: "openai-compatible",
    baseUrl: "https://api.proto-labs.ai/v1",
    defaultName: "Protolabs Gateway",
  },
  {
    id: "groq",
    label: "Groq",
    hint: "Llama / Mixtral / Qwen, cheap + fast for non-reasoning roles.",
    kind: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultName: "Groq",
  },
  {
    id: "together",
    label: "Together AI",
    hint: "Wide model catalog over the OpenAI-compatible API.",
    kind: "openai-compatible",
    baseUrl: "https://api.together.xyz/v1",
    defaultName: "Together",
  },
  {
    id: "fireworks",
    label: "Fireworks",
    hint: "OSS models with low latency.",
    kind: "openai-compatible",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    defaultName: "Fireworks",
  },
  {
    id: "ollama-localhost",
    label: "Ollama (localhost)",
    hint: "Local Ollama server. No API key required by default.",
    kind: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    defaultName: "Ollama",
  },
  {
    id: "lmstudio-localhost",
    label: "LM Studio (localhost)",
    hint: "Local LM Studio server. Start the server from LM Studio's UI.",
    kind: "openai-compatible",
    baseUrl: "http://localhost:1234/v1",
    defaultName: "LM Studio",
  },
];

/**
 * Look up a preset by id. Returns `undefined` for `custom` or unknown ids.
 */
export function findPreset(id: string): ConnectionPreset | undefined {
  return CONNECTION_PRESETS.find((p) => p.id === id);
}
