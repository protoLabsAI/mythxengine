import { z } from "zod";
import { NativeRuntimeError } from "./errors.js";
import { JsonlRpcProcess, rpcLimit, type RpcProcessOptions } from "./rpc-process.js";

const requestId = z.union([z.string().min(1).max(256), z.number().int().safe()]);
const methodName = z.string().min(1).max(256);
const notification = z.object({ method: methodName, params: z.unknown().optional() }).strict();
const serverRequest = notification.extend({ id: requestId });
const success = z.object({ id: requestId, result: z.unknown() }).strict();
const failure = z
  .object({
    id: requestId,
    error: z.object({ code: z.number().int(), message: z.string(), data: z.unknown().optional() }),
  })
  .strict();
const initializedResult = z.object({
  userAgent: z.string(),
  platformFamily: z.string(),
  platformOs: z.string(),
});
const initializeParams = z
  .object({
    clientInfo: z
      .object({
        name: z.string().min(1).max(80),
        version: z.string().min(1).max(80),
        title: z.string().max(128).nullable().optional(),
      })
      .strict(),
    capabilities: z
      .object({
        experimentalApi: z.boolean().optional(),
        optOutNotificationMethods: z.array(methodName).max(128).optional(),
      })
      .strict()
      .nullable(),
  })
  .strict();

export type CodexNotification = z.infer<typeof notification>;
export type CodexServerRequest = z.infer<typeof serverRequest>;
export interface RpcRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}
export interface CodexRpcOptions extends RpcProcessOptions {
  requestTimeoutMs?: number;
  maxPendingRequests?: number;
  maxServerRequests?: number;
  /** Host-only registration. Each handler must validate its method-specific params/result. */
  serverRequests?: ReadonlyMap<
    string,
    (request: CodexServerRequest, signal: AbortSignal) => Promise<unknown>
  >;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: NativeRuntimeError) => void;
  dispose: () => void;
}

/** Internal correlation layer, not authentication, capability isolation, or a model adapter. */
export class CodexRpcClient {
  readonly closed: Promise<void>;
  private readonly process: JsonlRpcProcess;
  private state: "new" | "initializing" | "ready" | "closed" = "new";
  private failure?: NativeRuntimeError;
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly serverIds = new Set<string>();
  private readonly serverControllers = new Map<AbortController, ReturnType<typeof setTimeout>>();
  private readonly serverTasks = new Set<Promise<void>>();
  private readonly requestTimeoutMs: number;
  private readonly maxPendingRequests: number;
  private readonly maxServerRequests: number;
  private readonly handlers: NonNullable<CodexRpcOptions["serverRequests"]>;
  private notificationListener?: (event: CodexNotification) => void;
  private failureListener?: (error: NativeRuntimeError) => void;

  constructor(options: CodexRpcOptions) {
    this.requestTimeoutMs = rpcLimit(options.requestTimeoutMs, 30_000, 600_000);
    this.maxPendingRequests = rpcLimit(options.maxPendingRequests, 32, 256);
    this.maxServerRequests = rpcLimit(options.maxServerRequests, 8, 64);
    this.handlers = new Map(options.serverRequests);
    this.process = new JsonlRpcProcess(
      options,
      (record) => this.receive(record),
      (error) => this.failed(error)
    );
    // Transport closure alone cannot release a profile permit while an admitted
    // host callback is still applying effects. Ignored cancellation fails closed.
    this.closed = this.process.closed.then(async () => {
      await Promise.allSettled([...this.serverTasks]);
    });
  }

  /** One host lifecycle consumer; install before initialize so early events cannot be lost. */
  listen(
    onNotification: (event: CodexNotification) => void,
    onFailure: (error: NativeRuntimeError) => void
  ): void {
    if (this.state !== "new" || this.notificationListener)
      throw new NativeRuntimeError("configuration");
    this.notificationListener = onNotification;
    this.failureListener = onFailure;
  }

  async initialize(
    params: z.infer<typeof initializeParams>,
    options?: RpcRequestOptions
  ): Promise<z.infer<typeof initializedResult>> {
    if (this.state !== "new") throw this.failure ?? new NativeRuntimeError("configuration");
    const parsed = initializeParams.safeParse(params);
    if (!parsed.success) throw new NativeRuntimeError("configuration");
    this.state = "initializing";
    try {
      const result = initializedResult.safeParse(
        await this.sendRequest("initialize", parsed.data, options)
      );
      if (!result.success) throw new NativeRuntimeError("protocol");
      await this.process.send({ method: "initialized", params: {} });
      if (this.failure) throw this.failure;
      this.state = "ready";
      // Deliberately omit codexHome and all other unconsumed provider fields.
      return result.data;
    } catch (error) {
      const safe = error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol");
      this.stop(safe);
      throw safe;
    }
  }

  /**
   * Check synchronous protocol health after an awaited response. A later record
   * in the same stdout batch may poison the client before await resumes.
   */
  assertReady(): void {
    if (this.failure || this.state !== "ready")
      throw this.failure ?? new NativeRuntimeError("configuration");
  }

  request(method: string, params: unknown, options?: RpcRequestOptions): Promise<unknown> {
    if (this.state !== "ready")
      return Promise.reject(this.failure ?? new NativeRuntimeError("configuration"));
    if (
      !methodName.safeParse(method).success ||
      method === "initialize" ||
      method === "initialized"
    ) {
      return Promise.reject(new NativeRuntimeError("configuration"));
    }
    return this.sendRequest(method, params, options);
  }

  stop(error = new NativeRuntimeError("aborted")): void {
    this.process.stop(error);
  }
  async close(): Promise<void> {
    this.stop();
    await this.closed;
  }

  private sendRequest(
    method: string,
    params: unknown,
    options: RpcRequestOptions = {}
  ): Promise<unknown> {
    const timeout = rpcLimit(options.timeoutMs, this.requestTimeoutMs, 600_000);
    if (this.failure) return Promise.reject(this.failure);
    if (options.signal?.aborted) return Promise.reject(new NativeRuntimeError("aborted"));
    if (this.pending.size >= this.maxPendingRequests)
      return Promise.reject(new NativeRuntimeError("output_limit"));
    if (this.nextId >= Number.MAX_SAFE_INTEGER)
      return Promise.reject(new NativeRuntimeError("output_limit"));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const abort = () => this.stop(new NativeRuntimeError("aborted"));
      const timer = setTimeout(() => this.stop(new NativeRuntimeError("timeout")), timeout);
      const dispose = () => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
      };
      this.pending.set(id, { resolve, reject, dispose });
      options.signal?.addEventListener("abort", abort, { once: true });
      if (options.signal?.aborted) {
        abort();
        return;
      }
      void this.process.send({ id, method, params }).catch((error: unknown) => {
        this.stop(error instanceof NativeRuntimeError ? error : new NativeRuntimeError("process"));
      });
    });
  }

  private receive(value: unknown): void {
    if (this.failure) return;
    if (typeof value !== "object" || value === null || Array.isArray(value))
      throw new NativeRuntimeError("protocol");
    if ("method" in value) {
      if ("id" in value) {
        const request = serverRequest.safeParse(value);
        if (!request.success) throw new NativeRuntimeError("protocol");
        this.handleServerRequest(request.data);
      } else {
        const event = notification.safeParse(value);
        if (!event.success) throw new NativeRuntimeError("protocol");
        const returned: unknown = this.notificationListener?.(event.data);
        if (
          returned !== undefined &&
          returned !== null &&
          (typeof returned === "object" || typeof returned === "function") &&
          "then" in returned &&
          typeof returned.then === "function"
        ) {
          void Promise.resolve(returned).catch(() => {});
          throw new NativeRuntimeError("configuration");
        }
      }
      return;
    }
    const result = "result" in value ? success.safeParse(value) : failure.safeParse(value);
    if (!result.success || !("result" in value || "error" in value))
      throw new NativeRuntimeError("protocol");
    // Client IDs are numeric. String "1" is never interchangeable with numeric 1.
    if (typeof result.data.id !== "number") throw new NativeRuntimeError("protocol");
    const pending = this.pending.get(result.data.id);
    if (!pending) throw new NativeRuntimeError("protocol");
    this.pending.delete(result.data.id);
    pending.dispose();
    if ("error" in result.data) pending.reject(new NativeRuntimeError("provider"));
    else pending.resolve(result.data.result);
  }

  private handleServerRequest(request: CodexServerRequest): void {
    const key = `${typeof request.id}:${request.id}`;
    if (this.state !== "ready" || this.serverIds.has(key)) throw new NativeRuntimeError("protocol");
    // Cumulative record cap on the transport bounds this deduplication set.
    this.serverIds.add(key);
    if (this.serverControllers.size >= this.maxServerRequests)
      throw new NativeRuntimeError("output_limit");
    const handler = this.handlers.get(request.method);
    if (!handler) {
      const error = new NativeRuntimeError("provider");
      // Poison dispatch immediately, while giving the small denial a bounded
      // opportunity to flush. Later records cannot start other host callbacks.
      this.failed(error);
      const deadline = setTimeout(() => this.stop(error), 200);
      void this.process
        .send({ id: request.id, error: { code: -32601, message: "Unsupported host request" } })
        .finally(() => {
          clearTimeout(deadline);
          this.stop(error);
        })
        .catch(() => {});
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(
      () => this.stop(new NativeRuntimeError("timeout")),
      this.requestTimeoutMs
    );
    this.serverControllers.set(controller, timer);
    const task = Promise.resolve()
      .then(() => {
        if (controller.signal.aborted) throw new NativeRuntimeError("aborted");
        return handler(request, controller.signal);
      })
      .then(async (result) => {
        if (controller.signal.aborted) return;
        // Check the serialized envelope too: undefined/functions/toJSON can erase
        // the result field even if a caller's TypeScript type says otherwise.
        const serialized: unknown = JSON.parse(JSON.stringify({ id: request.id, result }));
        if (typeof serialized !== "object" || serialized === null || !("result" in serialized))
          throw new NativeRuntimeError("protocol");
        await this.process.send(serialized);
      })
      .catch(() => {
        // Never expose handler/provider exception text or fabricate approval.
        this.stop(new NativeRuntimeError("provider"));
      })
      .finally(() => {
        clearTimeout(timer);
        this.serverControllers.delete(controller);
        this.serverTasks.delete(task);
      });
    this.serverTasks.add(task);
  }

  private failed(error: NativeRuntimeError): void {
    if (this.failure) return;
    this.failure = error;
    this.state = "closed";
    for (const pending of this.pending.values()) {
      pending.dispose();
      pending.reject(error);
    }
    this.pending.clear();
    for (const [controller, timer] of this.serverControllers) {
      clearTimeout(timer);
      controller.abort();
    }
    try {
      void Promise.resolve(this.failureListener?.(error)).catch(() => {});
    } catch {
      // Failure observers cannot replace the safe failure or interrupt cleanup.
    }
  }
}
