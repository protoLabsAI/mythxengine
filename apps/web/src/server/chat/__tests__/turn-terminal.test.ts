/** Unit tests for the chat turn's single terminal close (#712). */
import { describe, expect, it, vi } from "vitest";
import { createChatTurnTerminal, type ChatTurnTerminalDeps } from "../turn-terminal";

function setup(overrides: Partial<ChatTurnTerminalDeps> = {}) {
  const endSpan = vi.fn();
  const publishFinished = vi.fn();
  const warn = vi.fn();
  const terminal = createChatTurnTerminal({
    turnId: "turn-1",
    stepCap: 3,
    endSpan,
    publishFinished,
    warn,
    ...overrides,
  });
  return { terminal, endSpan, publishFinished, warn };
}

const step = (...tools: string[]) => ({ toolCalls: tools.map((toolName) => ({ toolName })) });

describe("chat turn terminal", () => {
  it("the first terminal door wins; later ones are no-ops", () => {
    const { terminal, endSpan, publishFinished } = setup();
    terminal.error(new Error("boom"));
    terminal.finish({ steps: [step()], finishReason: "error" });
    terminal.abort({ steps: [] });
    terminal.streamEnded({ isAborted: false });
    expect(terminal.outcome).toBe("error");
    expect(endSpan).toHaveBeenCalledTimes(1);
    expect(publishFinished).toHaveBeenCalledTimes(1);
    expect(publishFinished).toHaveBeenCalledWith(
      expect.objectContaining({ turnId: "turn-1", outcome: "error", errorMessage: "boom" })
    );
  });

  it("classifies step and token caps", () => {
    const capped = setup();
    capped.terminal.finish({
      steps: [step("a"), step("b"), step("c")],
      finishReason: "tool-calls",
    });
    expect(capped.terminal.outcome).toBe("step_cap");
    expect(capped.publishFinished).toHaveBeenCalledWith(
      expect.objectContaining({ stepCount: 3, stepCap: 3, toolsUsed: ["a", "b", "c"] })
    );

    const length = setup();
    length.terminal.finish({ steps: [step()], finishReason: "length" });
    expect(length.terminal.outcome).toBe("token_cap");
  });

  it("the response-stream backstop closes a turn no stream callback closed", () => {
    const incomplete = setup();
    incomplete.terminal.streamEnded({ isAborted: false, finishReason: undefined });
    expect(incomplete.terminal.outcome).toBe("incomplete");
    expect(incomplete.endSpan).toHaveBeenCalledWith(
      expect.objectContaining({ "chat.turn_outcome": "incomplete" }),
      { error: expect.any(Error) }
    );

    const aborted = setup();
    aborted.terminal.streamEnded({ isAborted: true });
    expect(aborted.terminal.outcome).toBe("aborted");
    expect(aborted.endSpan).toHaveBeenCalledWith(expect.anything(), "unset");
  });

  it("a span failure does not keep the bus event from closing, and vice versa", () => {
    const spanFails = setup({
      endSpan: () => {
        throw new Error("span");
      },
    });
    spanFails.terminal.abort({ steps: [step("roll_dice")] });
    expect(spanFails.publishFinished).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "aborted", toolsUsed: ["roll_dice"], rolledBack: false })
    );
    expect(spanFails.warn).toHaveBeenCalledTimes(1);

    const busFails = setup({
      publishFinished: () => {
        throw new Error("bus");
      },
    });
    busFails.terminal.finish({ steps: [step()], finishReason: "stop" });
    expect(busFails.endSpan).toHaveBeenCalledTimes(1);
    expect(busFails.warn).toHaveBeenCalledTimes(1);
    // Still closed: a retry through another door does not re-emit.
    busFails.terminal.error(new Error("late"));
    expect(busFails.endSpan).toHaveBeenCalledTimes(1);
  });
});
