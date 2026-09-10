/**
 * Capability auto-detection regex sanity tests.
 *
 * The regex is a heuristic — it doesn't have to be perfect, just a good
 * starting point. The user can override per-model in the AddConnection UI.
 * These tests lock down the cases that are likely to regress when the
 * regex is touched: new model families landing, families being renamed,
 * accidental cross-matches between text and embedding patterns.
 */

import { describe, it, expect } from "vitest";
import { detectCapabilities } from "../capabilities";

describe("detectCapabilities", () => {
  describe("text", () => {
    it.each([
      "gpt-4o",
      "gpt-5",
      "gpt-5-thinking",
      "claude-opus-4-7",
      "claude-haiku-4-5",
      "claude-sonnet-4-6",
      "gemini-2.5-pro",
      "qwen-2.5-72b",
      "llama-3.3-70b",
      "llama-4-scout",
      "mistral-large",
      "mixtral-8x7b",
      "deepseek-v3",
      "deepseek-r1",
      "grok-3",
      "command-r-plus",
      "o1",
      "o3-mini",
      "o4-mini",
      "qwq-32b",
    ])("classifies %s as text", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("text");
    });

    it("does NOT classify a pure embedding model as text", () => {
      // text-embedding-3-small contains "text" but no chat-family keyword.
      expect(detectCapabilities("text-embedding-3-small")).not.toContain("text");
    });
  });

  describe("vision", () => {
    it.each([
      "claude-fable-5",
      "claude-fable-5-1",
      "gpt-4o",
      "gpt-4.1",
      "gpt-5",
      "claude-opus-4-7",
      "claude-sonnet-4-6",
      "claude-haiku-4-5",
      "claude-3-5-sonnet",
      "gemini-2.5-pro",
      "gemini-1.5-flash",
      "qwen2-vl-72b",
      "pixtral-12b",
      "llava-1.6",
      "llama-3.2-11b-vision",
      "llama-4-scout",
    ])("classifies %s as vision", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("vision");
    });

    it.each([
      // Text-only models should NOT pick up vision.
      "gpt-3.5-turbo",
      "claude-2",
      "llama-3.3-70b",
      "mistral-large",
      "o1",
    ])("does NOT classify %s as vision", (modelId) => {
      expect(detectCapabilities(modelId)).not.toContain("vision");
    });
  });

  describe("function_calling", () => {
    it.each([
      "gpt-4o",
      "gpt-4.1",
      "gpt-5",
      "claude-opus-4-7",
      "claude-haiku-4-5",
      // The fable family was missing from the pattern, so these were
      // reported text-only — while the smart tier, which the GM
      // orchestrator runs on, was assigned to one of them.
      "claude-fable-5",
      "claude-fable-5-1",
      "gemini-2.5-pro",
      "qwen-2.5-72b",
      "deepseek-v3",
      "llama-3.3-70b",
      "llama-4-maverick",
      "mistral-large",
      "command-r-plus",
      "grok-3",
    ])("classifies %s as function_calling", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("function_calling");
    });
  });

  describe("reasoning", () => {
    it.each([
      "o1",
      "o1-mini",
      "o3",
      "o3-mini",
      "o4-mini",
      "deepseek-r1",
      "qwq-32b",
      "gpt-5-thinking",
    ])("classifies %s as reasoning", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("reasoning");
    });

    it.each([
      // Random "o" prefixes shouldn't trigger.
      "openai-some-model",
      "ollama-llama",
      "claude-haiku-4-5",
    ])("does NOT classify %s as reasoning", (modelId) => {
      expect(detectCapabilities(modelId)).not.toContain("reasoning");
    });
  });

  describe("embedding", () => {
    it.each([
      "text-embedding-3-small",
      "text-embedding-ada-002",
      "embed-english-v3.0",
      "bge-large-en",
      "e5-mistral-7b",
      "jina-embeddings-v3",
      "nomic-embed-text-v1.5",
      "gte-large",
    ])("classifies %s as embedding", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("embedding");
    });
  });

  describe("image_generation", () => {
    it.each([
      "flux.1-dev",
      "stable-diffusion-xl",
      "sd-3.5-large",
      "dall-e-3",
      "dalle-3",
      "cogview-3",
      "midjourney-v6",
      "gpt-image-1",
      "imagen-3",
    ])("classifies %s as image_generation", (modelId) => {
      expect(detectCapabilities(modelId)).toContain("image_generation");
    });
  });
});
