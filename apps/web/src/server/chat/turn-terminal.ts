/**
 * The single terminal close for a `/api/chat` turn (#712).
 *
 * A chat turn opens two things that must each be closed exactly once:
 * the `chat:turn` OTel span and the `CHAT_TURN_STARTED` bus event (closed
 * by `CHAT_TURN_FINISHED`). A turn can end through several doors —
 * `streamText`'s `onFinish`, `onError` or `onAbort`, the route's
 * synchronous catch, or the UI message stream ending with none of those
 * having fired. Every door calls into one `ChatTurnTerminal`; the first
 * call wins and every later one is a no-op, so no outcome is lost and
 * none is reported twice.
 *
 * Telemetry only. What the chat surface persists for an aborted or
 * capped turn is decided elsewhere (the client saves the act); an
 * `aborted` or `token_cap` outcome here changes nothing about that.
 * Cancellation is not rollback either: tools that ran in completed steps
 * have committed their effects, so terminal payloads say `rolledBack:
 * false` and keep those steps' tool evidence.
 */

/** How the turn ended. One per started turn. */
export type ChatTurnOutcome =
  /** The model finished on its own. */
  | "success"
  /** The step budget ran out while the model still wanted to call tools. */
  | "step_cap"
  /** The provider stopped at its output-token limit (`finishReason: "length"`). */
  | "token_cap"
  /** The request was cancelled (stop button, client disconnect). */
  | "aborted"
  /** The request's deadline fired (a `TimeoutError` abort reason). */
  | "deadline"
  /** Provider / stream error, or a throw before streaming began. */
  | "error"
  /** The response stream ended without any terminal stream event. */
  | "incomplete";

/** The parts of a `StepResult` the terminal reads. */
export interface TerminalStep {
  toolCalls?: ReadonlyArray<{ toolName: string }>;
}

/** Span attributes the terminal writes before closing the span. */
export type TurnSpanAttributes = Record<string, string | number>;

export interface ChatTurnTerminalDeps {
  turnId: string;
  stepCap: number;
  /**
   * Close the turn span: set `attributes`, then end it with `status` —
   * "ok", "unset" (a cancellation is not a failure), or the error.
   */
  endSpan: (attributes: TurnSpanAttributes, status: "ok" | "unset" | { error: unknown }) => void;
  /** Publish the `CHAT_TURN_FINISHED` payload. May throw; the terminal logs and moves on. */
  publishFinished: (payload: Record<string, unknown>) => void;
  /** Where publish / span failures are reported. */
  warn?: (message: string, error: unknown) => void;
}

export interface ChatTurnTerminal {
  /** `streamText` `onFinish`. */
  finish(event: { steps: readonly TerminalStep[]; finishReason: string | undefined }): void;
  /** `streamText` `onError`, or the route's catch (`phase: "setup"`). */
  error(
    error: unknown,
    details?: { phase?: "setup" | "stream"; errorKind?: "credential" | "provider" }
  ): void;
  /** `streamText` `onAbort`. `reason` is the abort signal's reason. */
  abort(event: { steps: readonly TerminalStep[] }, reason?: unknown): void;
  /**
   * The response stream ended. Closes the turn as `incomplete` (or
   * `aborted`, if the stream says so) only when no other door closed it.
   */
  streamEnded(event: { isAborted: boolean; finishReason?: string }): void;
  /** The outcome that closed the turn, or null while it is open. */
  readonly outcome: ChatTurnOutcome | null;
}

function toolsUsed(steps: readonly TerminalStep[]): string[] {
  return steps.flatMap((s) => s.toolCalls?.map((t) => t.toolName) ?? []);
}

function isDeadline(reason: unknown): boolean {
  return (
    typeof reason === "object" &&
    reason !== null &&
    "name" in reason &&
    (reason as { name: unknown }).name === "TimeoutError"
  );
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createChatTurnTerminal(deps: ChatTurnTerminalDeps): ChatTurnTerminal {
  const warn = deps.warn ?? ((message: string, error: unknown) => console.warn(message, error));
  let closed: ChatTurnOutcome | null = null;

  function close(
    outcome: ChatTurnOutcome,
    attributes: TurnSpanAttributes,
    status: "ok" | "unset" | { error: unknown },
    payload: Record<string, unknown>
  ): void {
    if (closed) return;
    closed = outcome;
    // Span and bus event are closed independently: a failure in one
    // must not leave the other open.
    try {
      deps.endSpan({ ...attributes, "chat.turn_outcome": outcome }, status);
    } catch (err) {
      warn(`[/api/chat] chat:turn span close failed (outcome=${outcome})`, err);
    }
    try {
      deps.publishFinished({ turnId: deps.turnId, outcome, ...payload });
    } catch (err) {
      warn(
        `[/api/chat] CHAT_TURN_FINISHED publish failed; turn may appear orphaned. turn=${deps.turnId} outcome=${outcome}`,
        err
      );
    }
  }

  /** Evidence from steps that completed before the turn stopped. */
  function stepEvidence(steps: readonly TerminalStep[]) {
    return { stepCount: steps.length, stepCap: deps.stepCap, toolsUsed: toolsUsed(steps) };
  }

  return {
    get outcome() {
      return closed;
    },

    finish({ steps, finishReason }) {
      const reason = String(finishReason ?? "unknown");
      const outcome: ChatTurnOutcome =
        reason === "tool-calls" && steps.length >= deps.stepCap
          ? "step_cap"
          : reason === "length"
            ? "token_cap"
            : "success";
      const evidence = stepEvidence(steps);
      close(
        outcome,
        {
          "chat.steps": evidence.stepCount,
          "chat.finish_reason": reason,
          "chat.tools_used": evidence.toolsUsed.join(",") || "(none)",
        },
        "ok",
        { finishReason: reason, ...evidence }
      );
    },

    error(error, details = {}) {
      close(
        "error",
        { "chat.error_phase": details.phase ?? "stream" },
        { error },
        {
          errorKind: details.errorKind ?? "provider",
          errorMessage: errorMessageOf(error),
          ...(details.phase === "setup" ? { phase: "setup" } : {}),
        }
      );
    },

    abort({ steps }, reason) {
      const deadline = isDeadline(reason);
      const evidence = stepEvidence(steps);
      close(
        deadline ? "deadline" : "aborted",
        {
          "chat.steps": evidence.stepCount,
          "chat.tools_used": evidence.toolsUsed.join(",") || "(none)",
        },
        deadline ? { error: reason } : "unset",
        { finishReason: "abort", ...evidence, rolledBack: false }
      );
    },

    streamEnded({ isAborted, finishReason }) {
      if (closed) return;
      if (isAborted) {
        close("aborted", {}, "unset", {
          finishReason: "abort",
          rolledBack: false,
          source: "response-stream",
        });
        return;
      }
      const reason = String(finishReason ?? "unknown");
      close(
        "incomplete",
        { "chat.finish_reason": reason },
        { error: new Error("chat turn stream ended without a terminal event") },
        { finishReason: reason, rolledBack: false }
      );
    },
  };
}
