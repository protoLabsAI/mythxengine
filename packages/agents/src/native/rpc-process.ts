import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { isAbsolute } from "node:path";
import { NativeRuntimeError } from "./errors.js";
import { JsonlDecoder } from "./jsonl.js";

export interface RpcProcessOptions {
  /** Trusted host configuration only. No discovery, shell, or inherited environment. */
  executable: string;
  args: readonly string[];
  cwd: string;
  env: Readonly<Record<string, string>>;
  lifetimeMs?: number;
  maxOutputBytes?: number;
  maxMessageBytes?: number;
  maxQueuedBytes?: number;
  maxRecords?: number;
}

export function rpcLimit(value: number | undefined, fallback: number, maximum: number): number {
  const limit = value ?? fallback;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > maximum) {
    throw new NativeRuntimeError("configuration");
  }
  return limit;
}

interface Write {
  line: string;
  bytes: number;
  resolve: () => void;
  reject: (error: NativeRuntimeError) => void;
}

/** Persistent POSIX JSONL transport. A process group is cleanup, not a sandbox. */
export class JsonlRpcProcess {
  readonly closed: Promise<void>;
  private resolveClosed!: () => void;
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly decoder: JsonlDecoder;
  private readonly maxMessageBytes: number;
  private readonly maxQueuedBytes: number;
  private readonly maxOutputBytes: number;
  private readonly maxRecords: number;
  private readonly writes: Write[] = [];
  private currentWrite?: Write;
  private queuedBytes = 0;
  private outputBytes = 0;
  private records = 0;
  private failure?: NativeRuntimeError;
  private timer: ReturnType<typeof setTimeout>;
  private killTimer?: ReturnType<typeof setTimeout>;

  constructor(
    options: RpcProcessOptions,
    private readonly onRecord: (record: unknown) => void,
    private readonly onFailure: (error: NativeRuntimeError) => void
  ) {
    if (
      process.platform === "win32" ||
      !isAbsolute(options.executable) ||
      !isAbsolute(options.cwd)
    ) {
      throw new NativeRuntimeError("configuration");
    }
    const lifetime = rpcLimit(options.lifetimeMs, 600_000, 3_600_000);
    this.maxMessageBytes = rpcLimit(options.maxMessageBytes, 1024 * 1024, 4 * 1024 * 1024);
    this.maxQueuedBytes = rpcLimit(options.maxQueuedBytes, 4 * 1024 * 1024, 16 * 1024 * 1024);
    this.maxOutputBytes = rpcLimit(options.maxOutputBytes, 16 * 1024 * 1024, 64 * 1024 * 1024);
    this.maxRecords = rpcLimit(options.maxRecords, 16_384, 65_536);
    this.decoder = new JsonlDecoder(this.maxMessageBytes);
    this.closed = new Promise((resolve) => {
      this.resolveClosed = resolve;
    });
    try {
      this.child = spawn(options.executable, [...options.args], {
        cwd: options.cwd,
        env: { ...options.env },
        shell: false,
        detached: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch {
      throw new NativeRuntimeError("process");
    }
    this.timer = setTimeout(() => this.stop(new NativeRuntimeError("timeout")), lifetime);
    this.child.stdout.on("data", (chunk: Buffer) => {
      if (!this.count(chunk)) return;
      try {
        for (const record of this.decoder.push(chunk)) {
          if (this.failure) break;
          if (++this.records > this.maxRecords) throw new NativeRuntimeError("output_limit");
          const returned: unknown = this.onRecord(record);
          if (
            returned !== null &&
            (typeof returned === "object" || typeof returned === "function") &&
            "then" in returned &&
            typeof returned.then === "function"
          ) {
            void Promise.resolve(returned).catch(() => {});
            throw new NativeRuntimeError("configuration");
          }
        }
      } catch (error) {
        this.stop(error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol"));
      }
    });
    this.child.stderr.on("data", (chunk: Buffer) => this.count(chunk));
    for (const stream of [this.child, this.child.stdin, this.child.stdout, this.child.stderr]) {
      stream.on("error", () => this.stop(new NativeRuntimeError("process")));
    }
    // Kill inherited-pipe descendants before waiting for stdio close.
    this.child.on("exit", () => this.killGroup("SIGKILL"));
    this.child.on("close", () => {
      if (!this.failure) {
        try {
          this.decoder.end();
        } catch (error) {
          this.stop(
            error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol")
          );
        }
        this.stop(new NativeRuntimeError("process"));
      }
      clearTimeout(this.timer);
      clearTimeout(this.killTimer);
      this.resolveClosed();
    });
  }

  /** Writes serially through the stream callback; queued + in-flight bytes are bounded. */
  send(value: unknown): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    let line: string;
    try {
      const json = JSON.stringify(value);
      if (json === undefined) throw new Error();
      line = `${json}\n`;
    } catch {
      return Promise.reject(new NativeRuntimeError("configuration"));
    }
    const bytes = Buffer.byteLength(line);
    if (bytes > this.maxMessageBytes || this.queuedBytes + bytes > this.maxQueuedBytes) {
      const error = new NativeRuntimeError("output_limit");
      this.stop(error);
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      this.queuedBytes += bytes;
      this.writes.push({ line, bytes, resolve, reject });
      this.flush();
    });
  }

  /** Idempotent. Await closed before releasing a runtime/profile permit. */
  stop(error = new NativeRuntimeError("aborted")): void {
    if (this.failure) return;
    this.failure = error;
    for (const write of this.writes.splice(0)) write.reject(error);
    this.currentWrite?.reject(error);
    this.currentWrite = undefined;
    this.queuedBytes = 0;
    this.child.stdin.destroy();
    this.killGroup("SIGTERM");
    this.killTimer = setTimeout(() => {
      this.killGroup("SIGKILL");
      this.child.stdout.destroy();
      this.child.stderr.destroy();
    }, 200);
    try {
      void Promise.resolve(this.onFailure(error)).catch(() => {});
    } catch {
      // Best-effort observation must not make subprocess cleanup throw.
    }
  }

  private flush(): void {
    if (this.failure || this.currentWrite) return;
    const write = this.writes.shift();
    if (!write) return;
    this.currentWrite = write;
    this.child.stdin.write(write.line, (error) => {
      if (this.failure) return;
      if (error) {
        this.stop(new NativeRuntimeError("process"));
        return;
      }
      this.currentWrite = undefined;
      this.queuedBytes -= write.bytes;
      write.resolve();
      this.flush();
    });
  }

  private count(chunk: Buffer): boolean {
    if (this.failure) return false;
    this.outputBytes += chunk.length;
    if (this.outputBytes > this.maxOutputBytes) this.stop(new NativeRuntimeError("output_limit"));
    return !this.failure;
  }

  private killGroup(signal: NodeJS.Signals): void {
    if (!this.child.pid) return;
    try {
      process.kill(-this.child.pid, signal);
    } catch {
      /* Already exited, or the OS denied cleanup; exit/close/deadline still govern. */
    }
  }
}
