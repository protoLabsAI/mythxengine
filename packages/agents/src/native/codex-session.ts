import { z } from "zod";
import { CodexRpcClient, type CodexNotification } from "./codex-rpc.js";
import { NativeRuntimeError } from "./errors.js";
import { rpcLimit } from "./rpc-process.js";

const id = z.string().min(1).max(256);
const threadResult = z.object({ thread: z.object({ id }), model: z.string() });
const turn = z.object({
  id,
  status: z.enum(["inProgress", "completed", "failed", "interrupted"]),
  error: z.object({}).passthrough().nullable(),
});
const turnEvent = z.object({ threadId: id, turn });
const turnResult = z.object({ turn });
const correlation = z.object({ threadId: id, turnId: id });

export interface CodexTurnTerminal {
  status: "completed" | "failed" | "interrupted";
}
export interface CodexTurnHandle {
  threadId: string;
  turnId: string;
  /** Terminal lifecycle only, NOT validated narration, structured output, or successful gameplay. */
  completed: Promise<CodexTurnTerminal>;
  /** Waits for both the interrupt acknowledgement and terminal event; natural completion may win. */
  interrupt: () => Promise<CodexTurnTerminal>;
}
export interface CodexTurnOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Synchronous host consumer; provisional events only. Never forward raw events to a browser. */
  onNotification?: (event: CodexNotification) => void;
}
interface ActiveTurn {
  id?: string;
  started: boolean;
  terminal?: CodexTurnTerminal;
  early: CodexNotification[];
  earlyBytes: number;
  completed: Promise<CodexTurnTerminal>;
  resolve: (terminal: CodexTurnTerminal) => void;
  reject: (error: NativeRuntimeError) => void;
  dispose: () => void;
  options: CodexTurnOptions;
  interrupt?: Promise<CodexTurnTerminal>;
}

/** Single-thread lifecycle owner per RPC connection. No thread resume, auth or game tools. */
export class CodexRpcSession {
  private threadId?: string;
  private startingThread = false;
  private threadNoticeId?: string;
  private active?: ActiveTurn;
  private readonly turnIds = new Set<string>();
  private failure?: NativeRuntimeError;

  constructor(private readonly client: CodexRpcClient) {
    client.listen(
      (event) => this.notification(event),
      (error) => this.failed(error)
    );
  }

  /** Raw thread parameters are trusted host policy, never browser/model configuration. */
  async startThread(
    params: Readonly<Record<string, unknown>>
  ): Promise<{ threadId: string; model: string }> {
    if (this.failure) throw this.failure;
    if (this.threadId || this.startingThread) throw new NativeRuntimeError("configuration");
    this.startingThread = true;
    try {
      const result = threadResult.safeParse(await this.client.request("thread/start", params));
      if (
        !result.success ||
        (this.threadNoticeId && this.threadNoticeId !== result.data.thread.id)
      ) {
        throw new NativeRuntimeError("protocol");
      }
      this.threadId = result.data.thread.id;
      return { threadId: this.threadId, model: result.data.model };
    } catch (error) {
      throw this.poison(error);
    } finally {
      this.startingThread = false;
    }
  }

  /** Install correlation buffering BEFORE writing turn/start, not after awaiting its result. */
  async startTurn(
    params: Readonly<Record<string, unknown>>,
    options: CodexTurnOptions = {}
  ): Promise<CodexTurnHandle> {
    if (this.failure) throw this.failure;
    if (!this.threadId || this.active || this.turnIds.size >= 1024)
      throw new NativeRuntimeError("configuration");
    if (options.signal?.aborted) throw new NativeRuntimeError("aborted");
    const timeout = rpcLimit(options.timeoutMs, 60_000, 600_000);
    let resolve!: ActiveTurn["resolve"];
    let reject!: ActiveTurn["reject"];
    const completed = new Promise<CodexTurnTerminal>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    // A terminal failure can arrive before startTurn has returned the handle.
    void completed.catch(() => {});
    const abort = () => this.client.stop(new NativeRuntimeError("aborted"));
    const timer = setTimeout(() => this.client.stop(new NativeRuntimeError("timeout")), timeout);
    const current: ActiveTurn = {
      started: false,
      early: [],
      earlyBytes: 0,
      completed,
      resolve,
      reject,
      options,
      dispose: () => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", abort);
      },
    };
    this.active = current;
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    try {
      const response = turnResult.safeParse(
        await this.client.request("turn/start", { ...params, threadId: this.threadId })
      );
      if (!response.success || this.turnIds.has(response.data.turn.id))
        throw new NativeRuntimeError("protocol");
      if (this.failure) throw this.failure;
      current.id = response.data.turn.id;
      this.turnIds.add(current.id);
      for (const event of current.early) this.deliver(current, event);
      current.early = [];
      current.earlyBytes = 0;
      // A terminal snapshot is not a substitute for turn/completed notification.
      return {
        threadId: this.threadId,
        turnId: current.id,
        completed,
        interrupt: () => {
          if (current.interrupt) return current.interrupt;
          if (current.terminal) return current.completed;
          current.interrupt ??= this.client
            .request("turn/interrupt", { threadId: this.threadId, turnId: current.id })
            .then((result) => {
              if (!z.object({}).strict().safeParse(result).success)
                throw this.poison(new NativeRuntimeError("protocol"));
              return current.completed;
            })
            .catch((error: unknown) => {
              throw this.poison(error);
            });
          return current.interrupt;
        },
      };
    } catch (error) {
      throw this.poison(error);
    }
  }

  private notification(event: CodexNotification): void {
    if (event.method === "thread/started") {
      const result = z.object({ thread: z.object({ id }) }).safeParse(event.params);
      if (
        !result.success ||
        this.threadNoticeId ||
        (!this.startingThread && !this.threadId) ||
        (this.threadId && this.threadId !== result.data.thread.id)
      )
        throw new NativeRuntimeError("protocol");
      this.threadNoticeId = result.data.thread.id;
      return;
    }
    // Informational notifications (including correlated token usage) can follow
    // completion. Only consumed lifecycle/item forms participate in terminal
    // integrity; an additive method cannot poison an otherwise valid turn.
    if (
      ![
        "turn/started",
        "turn/completed",
        "item/started",
        "item/completed",
        "item/agentMessage/delta",
      ].includes(event.method)
    )
      return;
    let eventThread: string;
    if (event.method === "turn/started" || event.method === "turn/completed") {
      const parsed = turnEvent.safeParse(event.params);
      if (!parsed.success) throw new NativeRuntimeError("protocol");
      eventThread = parsed.data.threadId;
    } else {
      const parsed = correlation.safeParse(event.params);
      if (!parsed.success) throw new NativeRuntimeError("protocol");
      eventThread = parsed.data.threadId;
    }
    if (eventThread !== this.threadId) return;
    const current = this.active;
    if (!current) {
      // A duplicate/late terminal for an owned thread cannot manufacture success.
      if (event.method === "turn/completed" || event.method === "turn/started")
        throw new NativeRuntimeError("protocol");
      return;
    }
    if (!current.id) {
      current.earlyBytes += Buffer.byteLength(JSON.stringify(event));
      if (current.early.length >= 128 || current.earlyBytes > 1024 * 1024)
        throw new NativeRuntimeError("output_limit");
      current.early.push(event);
    } else this.deliver(current, event);
  }

  private deliver(current: ActiveTurn, event: CodexNotification): void {
    const lifecycle = event.method === "turn/started" || event.method === "turn/completed";
    const parsed = lifecycle ? turnEvent.parse(event.params) : correlation.parse(event.params);
    const eventId = "turn" in parsed ? parsed.turn.id : parsed.turnId;
    if (eventId !== current.id) {
      if (this.turnIds.has(eventId)) return; // Delayed events from a preceding turn.
      throw new NativeRuntimeError("protocol");
    }
    if (current.terminal) throw new NativeRuntimeError("protocol");
    if ("turn" in parsed) {
      if (event.method === "turn/started") {
        if (current.started || parsed.turn.status !== "inProgress" || parsed.turn.error != null)
          throw new NativeRuntimeError("protocol");
        current.started = true;
      } else {
        if (
          parsed.turn.status === "inProgress" ||
          (parsed.turn.status === "completed" && parsed.turn.error != null)
        )
          throw new NativeRuntimeError("protocol");
        current.terminal = { status: parsed.turn.status };
      }
    }
    const returned: unknown = current.options.onNotification?.(event);
    if (
      returned !== null &&
      returned !== undefined &&
      (typeof returned === "object" || typeof returned === "function") &&
      "then" in returned &&
      typeof returned.then === "function"
    ) {
      void Promise.resolve(returned).catch(() => {});
      throw new NativeRuntimeError("configuration");
    }
    if (current.terminal) {
      // Let the current wire batch finish first; a duplicate terminal or failed
      // consumer in the same batch must poison completion before it is exposed.
      queueMicrotask(() => {
        if (!this.failure && this.active === current && current.terminal) {
          current.dispose();
          current.resolve(current.terminal);
          this.active = undefined;
        }
      });
    }
  }

  private poison(error: unknown): NativeRuntimeError {
    const safe = error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol");
    this.client.stop(safe);
    return safe;
  }

  private failed(error: NativeRuntimeError): void {
    this.failure = error;
    this.active?.dispose();
    this.active?.reject(error);
    this.active = undefined;
  }
}
