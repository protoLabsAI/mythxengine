/** Internal host operation contracts; not an AI SDK model or a provider launcher. */
import { z } from "zod";
import type { NativeRuntimeError } from "./errors.js";
import {
  NativeOperationSchema,
  NativeProviderSchema,
  NativeSelectionSchema,
  type NativeSelection,
} from "./selection.js";

/** Issued by the host registry, never a browser/model-selected filesystem path. */
export const NativeRuntimeProfileSchema = z
  .object({
    provider: NativeProviderSchema,
    runtimeId: NativeSelectionSchema.shape.runtimeId,
    profileId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  })
  .strict();
export type NativeRuntimeProfile = z.infer<typeof NativeRuntimeProfileSchema>;

export const NativeOperationBudgetSchema = z
  .object({
    // Queue time is separate from inference time; both are bounded.
    queueTimeoutMs: z.number().int().min(1).max(600_000).default(60_000),
    executionTimeoutMs: z.number().int().min(1).max(600_000).default(60_000),
    maxInputBytes: z.number().int().min(1).max(1_048_576).default(1_048_576),
    maxOutputBytes: z.number().int().min(1).max(16_777_216).default(4_194_304),
    maxToolCalls: z.number().int().min(0).max(128).default(12),
  })
  .strict();
export type NativeOperationBudget = z.infer<typeof NativeOperationBudgetSchema>;

export const NativeScheduleRequestSchema = z
  .object({
    key: NativeRuntimeProfileSchema,
    role: z.enum(["verification", "gm", "player", "companion", "world-generation"]),
    operation: NativeOperationSchema,
    // Pass the full parsed default so the schedule request resolves the same
    // budget on zod 3 (re-parses the default) and zod 4 (uses it verbatim).
    budget: NativeOperationBudgetSchema.default({
      queueTimeoutMs: 60_000,
      executionTimeoutMs: 60_000,
      maxInputBytes: 1_048_576,
      maxOutputBytes: 4_194_304,
      maxToolCalls: 12,
    }),
  })
  .strict();
export type NativeScheduleRequest = z.input<typeof NativeScheduleRequestSchema> & {
  signal?: AbortSignal;
};

export interface NativeExecutionContext {
  readonly signal: AbortSignal;
  readonly budget: Readonly<NativeOperationBudget>;
  /** Monotonic deadline (performance.now), not a persisted wall-clock timestamp. */
  readonly deadline: number;
}

/**
 * A result may settle before transport cleanup. `settled` MUST settle only once
 * all child processes, streams, callbacks and host tool work are quiescent,
 * including error/abort paths. A rejected result alone does not release a slot.
 * Start factories must return this handle synchronously; put async startup in
 * the task, not in an async factory that hides the cleanup handle.
 */
export interface NativeWorkerTask<T> {
  readonly result: Promise<T>;
  readonly settled: Promise<void>;
}

export type NativeOperationState = "queued" | "active" | "cancelling" | "settled";
export interface NativeScheduledOperation<T> extends NativeWorkerTask<T> {
  readonly state: NativeOperationState;
  /** Idempotent. Never implies that committed SQLite tool work was rolled back. */
  cancel(): void;
}

export interface NativeTextMessage {
  readonly role: "system" | "user" | "assistant";
  readonly text: string;
}
export interface NativeTextRequest {
  readonly selection: NativeSelection;
  readonly messages: readonly NativeTextMessage[];
  /** Provisional narration only; the terminal result remains authoritative. */
  readonly onText?: (text: string) => void;
}
export interface NativeTextResult {
  readonly kind: "text";
  readonly text: string;
}
export interface NativeStructuredRequest<T> extends NativeTextRequest {
  readonly schema: z.ZodType<T>;
}
export interface NativeStructuredResult<T> {
  readonly kind: "structured";
  /** Validated against the host schema, never an unchecked provider object. */
  readonly value: T;
}
export interface NativeToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: unknown;
}
export interface NativeToolResult {
  readonly callId: string;
  readonly value: unknown;
}
export interface NativeTurnRequest extends NativeTextRequest {
  /** Host-only allowlist and guarded dispatcher; never the generic HTTP route. */
  readonly tools: readonly {
    readonly name: string;
    readonly description: string;
    readonly inputSchema: Readonly<Record<string, unknown>>;
  }[];
  readonly dispatchTool: (call: NativeToolCall) => Promise<NativeToolResult>;
}
export interface NativeTurnResult {
  readonly kind: "turn";
  readonly text: string;
  readonly toolResults: readonly NativeToolResult[];
}
export type NativeOperationFailure = NativeRuntimeError;

/**
 * One provider-owned loop per operation; no nested model/tool loop emulation.
 * Host consumers schedule these methods, not whole multi-node workflows.
 * Implementations enforce input/output/tool budgets and propagate the signal
 * through their own transport and guarded tool dispatch. No implementation is
 * wired yet; passive discovery is deliberately absent from this inference port.
 */
export interface NativeInferencePort {
  text(
    request: NativeTextRequest,
    context: NativeExecutionContext
  ): NativeWorkerTask<NativeTextResult>;
  structured<T>(
    request: NativeStructuredRequest<T>,
    context: NativeExecutionContext
  ): NativeWorkerTask<NativeStructuredResult<T>>;
  turn(
    request: NativeTurnRequest,
    context: NativeExecutionContext
  ): NativeWorkerTask<NativeTurnResult>;
}
