import { describe, expect, it } from "vitest";
import { ClaudeTextTurn, CodexTextTurn } from "../text-turns.js";

const claudeDelta = (text: string) => ({
  type: "stream_event",
  event: { type: "content_block_delta", delta: { type: "text_delta", text } },
});
const claudeDone = {
  type: "result",
  subtype: "success",
  is_error: false,
  result: "<scene>旅</scene>",
};
const ids = { threadId: "thread", turnId: "turn" };
const codexEvent = (method: string, params: Record<string, unknown>) => ({ method, params });
const codexDelta = (delta = "A", overrides = {}) =>
  codexEvent("item/agentMessage/delta", { ...ids, itemId: "item", delta, ...overrides });
const codexItem = (text = "A", overrides = {}) =>
  codexEvent("item/completed", {
    ...ids,
    item: { type: "agentMessage", id: "item", text },
    ...overrides,
  });
const codexDone = (status = "completed", overrides = {}) =>
  codexEvent("turn/completed", {
    threadId: "thread",
    turn: { id: "turn", status, error: null },
    ...overrides,
  });

describe("Claude print text turn", () => {
  it("streams only text deltas and returns the authoritative result without duplicates", () => {
    const turn = new ClaudeTextTurn();
    expect(turn.accept(claudeDelta("<scene>旅</scene>"))).toBe("<scene>旅</scene>");
    expect(
      turn.accept({
        type: "assistant",
        message: { content: [{ type: "text", text: "duplicate" }] },
      })
    ).toBeUndefined();
    expect(turn.accept(claudeDone)).toBeUndefined();
    expect(turn.finish(0)).toBe("<scene>旅</scene>");
  });

  it("ignores reasoning, tool JSON, nested-agent text, and metadata", () => {
    const turn = new ClaudeTextTurn();
    for (const type of ["thinking_delta", "signature_delta", "input_json_delta"]) {
      expect(
        turn.accept({
          type: "stream_event",
          event: { type: "content_block_delta", delta: { type, text: "secret" } },
        })
      ).toBeUndefined();
    }
    expect(turn.accept({ ...claudeDelta("nested"), parent_tool_use_id: "tool" })).toBeUndefined();
    expect(turn.accept({ type: "system", text: "secret" })).toBeUndefined();
    turn.accept(claudeDone);
    expect(turn.finish(0)).toBe(claudeDone.result);
  });

  it.each([
    "error_during_execution",
    "error_max_turns",
    "error_max_budget_usd",
    "error_max_structured_output_retries",
  ])("fails closed on %s", (subtype) => {
    const turn = new ClaudeTextTurn();
    expect(() => turn.accept({ ...claudeDone, subtype })).toThrow("provider");
    expect(() => turn.finish(0)).toThrow("incomplete");
  });

  it("rejects is_error even with success subtype", () => {
    expect(() => new ClaudeTextTurn().accept({ ...claudeDone, is_error: true })).toThrow(
      "provider"
    );
  });

  it("requires both a terminal result and a clean process exit", () => {
    expect(() => new ClaudeTextTurn().finish(0)).toThrow("incomplete");
    for (const exit of [1, 143, null]) {
      const turn = new ClaudeTextTurn();
      turn.accept(claudeDone);
      expect(() => turn.finish(exit)).toThrow("process");
      expect(() => turn.finish(0)).toThrow("incomplete");
    }
  });

  it("rejects data after completion and poisons the result", () => {
    const turn = new ClaudeTextTurn();
    turn.accept(claudeDone);
    expect(() => turn.accept(claudeDone)).toThrow("protocol");
    expect(() => turn.finish(0)).toThrow("incomplete");
  });

  it.each([
    null,
    {},
    { type: "stream_event", event: {} },
    {
      ...claudeDelta("x"),
      event: { type: "content_block_delta", delta: { type: "text_delta", text: 1 } },
    },
  ])("validates incoming wire data", (value) => {
    expect(() => new ClaudeTextTurn().accept(value)).toThrow("protocol");
  });

  it("bounds streamed and terminal text in bytes", () => {
    expect(() => new ClaudeTextTurn(3).accept(claudeDelta("🦊"))).toThrow("output_limit");
    expect(() => new ClaudeTextTurn(3).accept(claudeDone)).toThrow("output_limit");
  });
});

describe("Codex correlated text turn", () => {
  it("does not duplicate completed item text or the turn snapshot", () => {
    const turn = new CodexTextTurn("thread", "turn");
    expect(turn.accept(codexDelta())).toBe("A");
    expect(turn.accept(codexItem())).toBeUndefined();
    turn.accept(codexDone());
    expect(turn.finish()).toBe("A");
  });

  it("accepts completed text when partial events are absent", () => {
    const turn = new CodexTextTurn("thread", "turn");
    turn.accept(codexItem("<scene>旅</scene>"));
    turn.accept(codexDone());
    expect(turn.finish()).toBe("<scene>旅</scene>");
  });

  it("ignores other threads/turns, reasoning, and tool results", () => {
    const turn = new CodexTextTurn("thread", "turn");
    expect(turn.accept(codexDelta("secret", { threadId: "other" }))).toBeUndefined();
    expect(turn.accept(codexDelta("secret", { turnId: "other" }))).toBeUndefined();
    turn.accept(codexDone("failed", { threadId: "other" }));
    turn.accept(codexEvent("item/reasoning/textDelta", { ...ids, delta: "secret" }));
    turn.accept(codexItem("", { item: { type: "mcpToolCall", text: "secret" } }));
    turn.accept(codexItem("visible"));
    turn.accept(codexDone());
    expect(turn.finish()).toBe("visible");
  });

  it.each(["failed", "interrupted", "inProgress", "unknown"])(
    "rejects non-success status %s",
    (status) => {
      expect(() => new CodexTextTurn("thread", "turn").accept(codexDone(status))).toThrow(
        "provider"
      );
    }
  );

  it("rejects success accompanied by an error", () => {
    expect(() =>
      new CodexTextTurn("thread", "turn").accept(
        codexDone("completed", {
          turn: { id: "turn", status: "completed", error: { message: "secret" } },
        })
      )
    ).toThrow("provider");
  });

  it.each([
    "item/tool/call",
    "item/commandExecution/requestApproval",
    "item/fileChange/requestApproval",
    "account/chatgptAuthTokens/refresh",
    "future/request",
  ])("never silently approves server requests: %s", (method) => {
    const turn = new CodexTextTurn("thread", "turn");
    expect(() => turn.accept({ id: 0, method, params: ids })).toThrow("provider");
    expect(() => turn.finish()).toThrow("incomplete");
  });

  it("does not finalize an incomplete item or missing turn completion", () => {
    const turn = new CodexTextTurn("thread", "turn");
    turn.accept(codexDelta());
    expect(() => turn.finish()).toThrow("incomplete");
    expect(() => turn.accept(codexDone())).toThrow("incomplete");
  });

  it("rejects duplicate items, late deltas, and duplicate terminal notifications", () => {
    for (const event of [codexItem(), codexDelta()]) {
      const turn = new CodexTextTurn("thread", "turn");
      turn.accept(codexItem());
      expect(() => turn.accept(event)).toThrow("protocol");
    }
    const turn = new CodexTextTurn("thread", "turn");
    turn.accept(codexDone());
    expect(() => turn.accept(codexDone())).toThrow("protocol");
    expect(() => turn.finish()).toThrow("incomplete");
  });

  it("rejects malformed events and bounds text", () => {
    expect(() =>
      new CodexTextTurn("thread", "turn").accept(codexDelta("x", { itemId: 1 }))
    ).toThrow("protocol");
    expect(() => new CodexTextTurn("thread", "turn", 3).accept(codexDelta("🦊"))).toThrow(
      "output_limit"
    );
    expect(() => new CodexTextTurn("", "turn")).toThrow("configuration");
  });
});
