import { describe, expect, it } from "vitest";
import { channelMarkerTransform, stripChannelMarkers } from "../chat/channel-marker-filter";

// Helper: pipe an array of chunks through the transform factory and
// collect everything it emits. The transform is per-chunk and
// stateless, so this gives us full coverage without spinning up the
// AI SDK's streamText harness.
async function runTransform(chunks: unknown[]): Promise<unknown[]> {
  const factory = channelMarkerTransform();
  // The transform factory receives an options object at runtime
  // (`{ stopStream, tools }`); we pass an empty stand-in since the
  // transform body doesn't read it.
  const ts = (factory as unknown as () => TransformStream<unknown, unknown>)();
  const writer = ts.writable.getWriter();
  const reader = ts.readable.getReader();
  const out: unknown[] = [];
  const readAll = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      out.push(value);
    }
  })();
  for (const c of chunks) {
    await writer.write(c);
  }
  await writer.close();
  await readAll;
  return out;
}

describe("stripChannelMarkers", () => {
  it("removes the full <|TOKEN>...<TOKEN|> block including content", () => {
    // The exact leak seen in the wild — gpt-oss / Harmony channel
    // marker pair wrapping a 'thought' label that should never reach
    // the player.
    const input = "<|channel>thought<channel|>You ignore the warrior entirely.";
    expect(stripChannelMarkers(input)).toBe("You ignore the warrior entirely.");
  });

  it("removes well-formed <|TOKEN|> standalone markers when they don't pair up", () => {
    // A trailing well-formed marker with no Harmony partner — the
    // standalone WELL_FORMED pass mops it up after the wrapped-pair
    // pass consumed the leading block.
    const input = "<|start|>analysis<|message|>orphan-tail<|end|>";
    expect(stripChannelMarkers(input)).toBe("orphan-tail");
  });

  it("removes wrapped Harmony block including inner content", () => {
    // The Harmony block form: matching well-formed tokens bracketing
    // reasoning. The wrap pass strips marker + interior + marker so
    // the player never sees the inner content.
    expect(stripChannelMarkers("<|start|>inner<|end|>")).toBe("");
    expect(stripChannelMarkers("pre<|start|>inner<|end|>post")).toBe("prepost");
  });

  it("removes wrapped Harmony block with different known tokens", () => {
    // `<|channel|>analysis<|message|>` — both tokens are in the
    // Harmony vocabulary, so the wrap pass strips the whole span.
    expect(stripChannelMarkers("a<|channel|>analysis<|message|>b")).toBe("ab");
  });

  it("does NOT collapse text between mismatched asymmetric markers", () => {
    // Backreference in ASYMMETRIC_BLOCK forces same-token pairing,
    // so a stream that emits `<|channel>` followed by `<message|>`
    // (different names) leaves the inner text alone and only the
    // orphan markers get scrubbed.
    expect(stripChannelMarkers("a<|channel>middle<message|>b")).toBe("amiddleb");
  });

  it("does NOT collapse text between unknown wrapped tokens", () => {
    // `<|foo|>...<|bar|>` — neither token is in HARMONY_TOKENS, so
    // the wrap pass leaves it; the standalone markers still go.
    expect(stripChannelMarkers("a<|foo|>keep<|bar|>b")).toBe("akeepb");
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

describe("channelMarkerTransform", () => {
  it("passes non-text-delta chunks through untouched", async () => {
    const start = { type: "start" };
    const reasoning = { type: "reasoning-delta", id: "r1", text: "thinking" };
    const finish = { type: "finish-step" };
    const out = await runTransform([start, reasoning, finish]);
    expect(out).toEqual([start, reasoning, finish]);
  });

  it("strips channel markers from a text-delta `text` field", async () => {
    const chunk = {
      type: "text-delta",
      id: "t1",
      text: "<|channel>thought<channel|>real content",
    };
    const out = await runTransform([chunk]);
    expect(out).toEqual([{ type: "text-delta", id: "t1", text: "real content" }]);
  });

  it("strips channel markers from a text-delta `delta` field (legacy v6 path)", async () => {
    const chunk = {
      type: "text-delta",
      id: "t1",
      delta: "<|channel>thought<channel|>real content",
    };
    const out = await runTransform([chunk]);
    expect(out).toEqual([{ type: "text-delta", id: "t1", delta: "real content" }]);
  });

  it("strips both `delta` and `text` when both keys exist", async () => {
    // Defensive: some intermediate chunk shapes may carry both. Earlier
    // code returned after sanitizing `delta`, leaving `text` un-filtered.
    const chunk = {
      type: "text-delta",
      id: "t1",
      delta: "<|channel>x<channel|>visible-delta",
      text: "<|channel>y<channel|>visible-text",
    };
    const out = await runTransform([chunk]);
    expect(out).toEqual([
      {
        type: "text-delta",
        id: "t1",
        delta: "visible-delta",
        text: "visible-text",
      },
    ]);
  });

  it("drops a text-delta chunk whose content is entirely channel markers", async () => {
    const chunk = { type: "text-delta", id: "t1", text: "<|channel>thought<channel|>" };
    const out = await runTransform([chunk]);
    expect(out).toEqual([]);
  });

  it("drops a chunk only when every present text field becomes empty", async () => {
    // If `delta` strips empty but `text` still has content, keep the chunk.
    const chunk = {
      type: "text-delta",
      id: "t1",
      delta: "<|channel>x<channel|>",
      text: "still here",
    };
    const out = await runTransform([chunk]);
    expect(out).toEqual([{ type: "text-delta", id: "t1", delta: "", text: "still here" }]);
  });
});
