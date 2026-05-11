import { describe, expect, it } from "vitest";
import { stripChannelMarkers } from "../chat/channel-marker-filter";

describe("stripChannelMarkers", () => {
  it("removes the full <|TOKEN>...<TOKEN|> block including content", () => {
    // The exact leak seen in the wild — gpt-oss / Harmony channel
    // marker pair wrapping a 'thought' label that should never reach
    // the player.
    const input = "<|channel>thought<channel|>You ignore the warrior entirely.";
    expect(stripChannelMarkers(input)).toBe("You ignore the warrior entirely.");
  });

  it("removes well-formed <|TOKEN|> standalone markers", () => {
    const input = "<|start|>assistant<|message|>hello world<|end|>";
    expect(stripChannelMarkers(input)).toBe("assistanthello world");
  });

  it("removes orphan opening markers", () => {
    const input = "Some text <|channel> appears mid-stream";
    expect(stripChannelMarkers(input)).toBe("Some text  appears mid-stream");
  });

  it("removes orphan closing markers", () => {
    const input = "Trailing tail <channel|> at end";
    expect(stripChannelMarkers(input)).toBe("Trailing tail  at end");
  });

  it("preserves text containing pipe characters but no token names", () => {
    // Negative case: a code-style pipe should NOT be stripped — the
    // regexes only match `<|word|>` / `<|word>...<word|>` shapes.
    const input = "Use `a | b` to pipe values, then echo $? to check.";
    expect(stripChannelMarkers(input)).toBe(input);
  });

  it("preserves XML-like tags that aren't channel markers", () => {
    const input = "Read <code>let x = 1;</code> as inline code.";
    expect(stripChannelMarkers(input)).toBe(input);
  });

  it("leaves empty string alone", () => {
    expect(stripChannelMarkers("")).toBe("");
  });

  it("strips multiple full blocks in one pass", () => {
    const input = "<|a>x<a|>between<|b>y<b|>after";
    expect(stripChannelMarkers(input)).toBe("betweenafter");
  });
});
