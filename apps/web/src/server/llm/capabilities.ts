/**
 * Auto-detect model capabilities from model id strings.
 *
 * Patterns adapted from AionUi (github.com/iOfficeAI/AionUi). User can
 * override per-model in the UI; this is just the default classification
 * shown when a connection's model list is first fetched.
 */

import type { ModelCapability } from "@mythxengine/agents/config";

const CAPABILITY_PATTERNS: Array<{ cap: ModelCapability; rx: RegExp }> = [
  // text — broad catch-all for chat-completion-capable models
  { cap: "text", rx: /gpt|claude|gemini|qwen|llama|mistral|deepseek|grok|command/i },
  // vision
  { cap: "vision", rx: /4o|claude-3|claude-4|gemini-.*-pro|qwen-.*vl|llava|vision/i },
  // function_calling / tools
  { cap: "function_calling", rx: /gpt-4|gpt-5|claude-3|claude-4|gemini|qwen|deepseek/i },
  // reasoning
  // Match `o1` and `o3` (bare) plus `o1-*` / `o3-*` variants. The previous
  // form only matched the dash-suffixed variants, so the bare model ids
  // came back without the reasoning capability.
  { cap: "reasoning", rx: /\bo1(?:-|$)|\bo3(?:-|$)|reasoning|think|deepseek-r1/i },
  // embeddings
  { cap: "embedding", rx: /^text-embedding|embed|bge-|e5-|jina-|nomic-embed/i },
  // image generation
  { cap: "image_generation", rx: /flux|stable.?diffusion|^sd[-_]|dall-?e|cogview|midjourney/i },
];

export function detectCapabilities(modelId: string): ModelCapability[] {
  const out: ModelCapability[] = [];
  for (const { cap, rx } of CAPABILITY_PATTERNS) {
    if (rx.test(modelId)) out.push(cap);
  }
  return out;
}

export function detectCapabilitiesForList(modelIds: string[]): Record<string, ModelCapability[]> {
  const result: Record<string, ModelCapability[]> = {};
  for (const id of modelIds) {
    const caps = detectCapabilities(id);
    if (caps.length > 0) result[id] = caps;
  }
  return result;
}
