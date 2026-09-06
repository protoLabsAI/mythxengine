import { describe, expect, it } from "vitest";
import { extractMessageText } from "../message-text.js";

describe("extractMessageText", () => {
  it("preserves plain text and whitespace verbatim", () => {
    const text = '  <seed>\n<name>The "Ash" Coast</name>\n</seed>\n';
    expect(extractMessageText(text)).toBe(text);
  });

  it("joins standard and provider-native text without serializing metadata", () => {
    expect(
      extractMessageText([
        { type: "text", text: "The ", id: "block-1" },
        { type: "output_text", text: "Ash Coast", annotations: [] },
        ".",
      ])
    ).toBe("The Ash Coast.");
  });

  it("preserves generation XML split across blocks and interleaved reasoning", () => {
    expect(
      extractMessageText([
        { type: "thinking", thinking: "Plan the world", signature: "private" },
        { type: "text", text: "<seed>\n<name>Sea &amp; Sky</na" },
        { type: "reasoning", summary: [{ type: "summary_text", text: "Private plan" }] },
        { type: "output_text", text: 'me>\n<description>"Storms"\\tides</description>\n</seed>' },
      ])
    ).toBe(
      '<seed>\n<name>Sea &amp; Sky</name>\n<description>"Storms"\\tides</description>\n</seed>'
    );
  });

  it("excludes reasoning, tool, and media blocks even when they contain text", () => {
    expect(
      extractMessageText([
        { type: "reasoning", text: "Secret plan", encrypted_content: "private" },
        { type: "redacted_thinking", data: "private" },
        { type: "tool_use", name: "save_world", input: { text: "tool input" } },
        { type: "tool_result", content: [{ type: "text", text: "tool result" }] },
        { type: "image", text: "Image caption", source: { data: "image data" } },
        { type: "image_url", image_url: { url: "https://example.com/image.png" } },
        { type: "audio", text: "Audio transcript" },
        { type: "text", text: "Generated world" },
      ])
    ).toBe("Generated world");
  });

  it("returns empty text for absent content or content with no text blocks", () => {
    for (const content of [undefined, null, "", [], { text: "untyped" }, 42]) {
      expect(extractMessageText(content)).toBe("");
    }
    expect(
      extractMessageText([
        null,
        42,
        { text: "untyped" },
        { type: "text", text: null },
        { type: "output_text", text: { value: "not text" } },
        { type: "text" },
      ])
    ).toBe("");
  });
});
