/**
 * Auto-detect model capabilities from model id strings.
 *
 * Patterns adapted from AionUi (github.com/iOfficeAI/AionUi). User can
 * override per-model in the UI; this is just the default classification
 * shown when a connection's model list is first fetched.
 */

import type { ModelCapability } from "@mythxengine/agents/config";

const CAPABILITY_PATTERNS: Array<{ cap: ModelCapability; rx: RegExp }> = [
  // text — broad catch-all for chat-completion-capable models. Includes
  // OpenAI's `o*` reasoning families (which the older regex missed because
  // `o1` doesn't share a prefix with anything else in this list).
  {
    cap: "text",
    rx: /gpt|\bo[1-4](?:-|$)|claude|gemini|qwen|qwq|llama|mistral|mixtral|deepseek|grok|command|phi-|kimi|yi-|nova-|hunyuan/i,
  },
  // vision — current Claude families (3+, 4+, opus/sonnet/haiku/fable
  // name-keyed — a new family name must be added here or its models are
  // silently reported as text-only),
  // gpt-4o / 4.1 / 5, Gemini pro/flash, Qwen-VL, Llama 3.2 11B/90B + Llama-4,
  // Pixtral, LLaVA. Older `4o` shorthand also stays.
  {
    cap: "vision",
    rx: /gpt-(4o|4\.1|5)|4o|claude-[3-9]|claude-(opus|sonnet|haiku|fable)-[2-9]|gemini-[12]\.\d-(pro|flash)|qwen.*-vl|pixtral|llava|llama-3\.2-(11b|90b)|llama-4|vision/i,
  },
  // function_calling / tool use — virtually all current frontier chat
  // models support this. Be inclusive but skip pure embedding models.
  {
    cap: "function_calling",
    rx: /gpt-(4|5)|gpt-4o|gpt-4\.1|claude-[3-9]|claude-(opus|sonnet|haiku|fable)-[2-9]|gemini-[12]\.\d-(pro|flash)|qwen[-\d]|deepseek|mistral|mixtral|llama-3\.[1-9]|llama-4|command-r|grok-[2-9]/i,
  },
  // reasoning — OpenAI o-series, DeepSeek R1, Qwen QwQ, model ids that
  // explicitly say `reasoning` or `thinking`.
  {
    cap: "reasoning",
    rx: /\bo[1-4](?:-|$)|reasoning|thinking|deepseek-r1|qwq|gpt-5-thinking/i,
  },
  // embeddings
  {
    cap: "embedding",
    rx: /^text-embedding|embed|bge-|e5-|jina-(?:embeddings|embed)|nomic-embed|gte-/i,
  },
  // image generation
  {
    cap: "image_generation",
    rx: /flux|stable.?diffusion|^sd[-_]|dall-?e|cogview|midjourney|gpt-image|imagen-?\d/i,
  },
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
