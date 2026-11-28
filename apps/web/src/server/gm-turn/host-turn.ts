/**
 * Provider-neutral boundary for one host-owned GM turn.
 *
 * Mythx owns the prompt, history, trusted tool allowlist, tool context and
 * narration sink. A transport owns only the provider loop that turns those
 * inputs into normalized steps. Keeping this contract free of AI SDK types is
 * what lets a future native runner implement it without masquerading as an SDK
 * model or executing host tools twice.
 */

import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../lib/guarded-tool-dispatch";

export type HostGMTurnMessage = {
  role: "user" | "assistant";
  content: string;
};

export interface HostGMTurnToolCall {
  toolCallId: string;
  toolName: string;
  input?: unknown;
}

export interface HostGMTurnToolResult {
  toolCallId?: string;
  toolName: string;
  output?: unknown;
  result?: unknown;
}

export interface HostGMTurnStep {
  text: string;
  toolCalls: HostGMTurnToolCall[];
  toolResults: HostGMTurnToolResult[];
}

export interface HostGMTurnStreamSink {
  /** A player-safe narration fragment, after tool-step preambles are removed. */
  delta(chunk: string): void;
  /** Deliver pending fragments now, including immediately before a failure. */
  flush(): void;
}

export type HostGMTurnToolExecutor = (call: {
  toolCallId: string;
  tool: DispatchableSharedTool;
  input: unknown;
  /** The guarded host dispatch for this selected definition. */
  execute: () => Promise<unknown>;
}) => Promise<unknown>;

/**
 * The system prompt split into its two cache lifetimes. `stable` is fixed
 * for the whole session (the pinned rules/templates/roster slab plus the
 * frame-turn instructions); `perTurn` is the part that changes every turn
 * (the session/world snapshot, history, and the "now" time/clock block).
 * The transport caches `stable` so a session's turns reuse that prefix, and
 * never folds `perTurn` into it — concatenating them would make the whole
 * block change every turn and cache nothing.
 */
export interface HostGMTurnSystem {
  stable: string;
  perTurn: string;
}

export interface HostGMTurnRequest {
  system: HostGMTurnSystem;
  messages: HostGMTurnMessage[];
  /** Host-selected definitions; the transport must not expand this allowlist. */
  tools: readonly DispatchableSharedTool[];
  /**
   * Resolve the subset available for the next tool-capable provider step. The
   * host reads authoritative game state; the transport calls this before every
   * main-loop step and may only select names present in `tools`.
   */
  resolveActiveToolNames(): Promise<readonly string[]> | readonly string[];
  /** Trusted host context used when a selected tool executes. */
  toolContext: ToolContext;
  /** Durable host-owned dispatch; transports must never invoke tools around it. */
  executeTool?: HostGMTurnToolExecutor;
  /** Disconnect/cancel propagation for the model call and every tool. */
  signal?: AbortSignal;
  stepCap: number;
  stream: HostGMTurnStreamSink;
  /** Frame turn number — telemetry metadata only, never prompt content. */
  turn?: number;
  /**
   * Called once RESOLVE ends, with its steps. Returning true pauses the turn
   * at DECIDE (#863 Phase 1, S3): NARRATE does not run, and the result comes
   * back with `paused: true` and no narration. Absent: NARRATE always runs.
   */
  pauseAfterResolve?(steps: readonly HostGMTurnStep[]): boolean;
  /**
   * BOOKKEEP (#863 latency, part 3): after NARRATE has streamed, one more
   * tool-only call records the turn with `bookkeep.toolNames` (the next
   * actions, pacing, notes, time). Its text is never streamed. A failure or
   * abort there never fails the turn: the result's `bookkeeping` keeps only
   * the steps whose tools already ran (#1187), and the host falls back for
   * the rest. Skipped on a paused turn. Absent: no BOOKKEEP call.
   */
  bookkeep?: HostGMBookkeepSpec;
}

/** What BOOKKEEP may call and what it is told. */
export interface HostGMBookkeepSpec {
  /** The only tools BOOKKEEP offers; intersected with the request's `tools`. */
  toolNames: readonly string[];
  /** The closing instruction, appended after the narration. */
  prompt: string;
}

export interface HostGMTurnResult {
  steps: HostGMTurnStep[];
  narration: string;
  finishReason: string;
  outcome: "ok" | "capped";
  toolsUsed: string[];
  /** RESOLVE ended on a decision (`pauseAfterResolve`); NARRATE did not run. */
  paused?: boolean;
  /**
   * BOOKKEEP's steps, when it ran; separate from RESOLVE's `steps`. On a
   * BOOKKEEP that failed or aborted partway, the steps whose tools already
   * ran (their results are persisted, so the frame must read them).
   */
  bookkeeping?: HostGMTurnStep[];
}

/**
 * NARRATE on its own, for a turn resumed after a DECIDE pause. The RESOLVE
 * transcript is gone by then, so `messages` carries the turn's results in
 * canonical form; the transport appends its narration prompt and streams
 * the prose through `stream`, with tools disabled.
 */
export interface HostGMNarrateRequest {
  system: HostGMTurnSystem;
  messages: HostGMTurnMessage[];
  /** Trusted host context; read for telemetry metadata only. */
  toolContext: ToolContext;
  signal?: AbortSignal;
  stream: HostGMTurnStreamSink;
  turn?: number;
}

export interface HostGMNarrateResult {
  narration: string;
  finishReason: string;
}

/**
 * BOOKKEEP on its own, for a turn resumed after a DECIDE pause: `messages`
 * is the same canonical record NARRATE read, and `narration` what it wrote.
 * Unlike `run`, a failure is reported to the host, which decides what it
 * means (a resumed turn still commits): a failure partway resolves with the
 * steps that already ran plus `error`; the call may also throw.
 */
export interface HostGMBookkeepRequest {
  system: HostGMTurnSystem;
  messages: HostGMTurnMessage[];
  narration: string;
  /** Host-selected definitions; only `bookkeep.toolNames` among them are offered. */
  tools: readonly DispatchableSharedTool[];
  bookkeep: HostGMBookkeepSpec;
  toolContext: ToolContext;
  /** Durable host-owned dispatch, as on `run`; every BOOKKEEP tool goes through it. */
  executeTool?: HostGMTurnToolExecutor;
  signal?: AbortSignal;
  turn?: number;
}

export interface HostGMBookkeepResult {
  /** The steps that ran — all of them, or those before `error`. */
  steps: HostGMTurnStep[];
  /** Set when BOOKKEEP failed or aborted partway; `steps` still hold what ran. */
  error?: unknown;
}

export interface HostGMTurnPort {
  readonly transport: "api-sdk" | "native";
  run(request: HostGMTurnRequest): Promise<HostGMTurnResult>;
  /** NARRATE-only call that resumes a paused turn. Required to resume one. */
  narrate?(request: HostGMNarrateRequest): Promise<HostGMNarrateResult>;
  /** BOOKKEEP-only call that follows a resumed turn's NARRATE. */
  bookkeep?(request: HostGMBookkeepRequest): Promise<HostGMBookkeepResult>;
}
