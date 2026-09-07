import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { isAbsolute } from "node:path";
import { NativeRuntimeError } from "./errors.js";
import { JsonlDecoder } from "./jsonl.js";

export interface JsonlCommandOptions {
  /** Operator-controlled absolute executable and working directory; never HTTP input. */
  executable: string;
  args: readonly string[];
  cwd: string;
  /** Explicit environment. The parent environment is NOT inherited. */
  env: Readonly<Record<string, string>>;
  input: string;
  /** Synchronous only. Returning a thenable is rejected, not awaited. */
  onRecord: (record: unknown) => void;
  signal?: AbortSignal;
  timeoutMs?: number;
  maxOutputBytes?: number;
  maxLineBytes?: number;
}

/**
 * Finite print-command transport, not an agent sandbox or a persistent RPC client.
 * Success requires clean JSONL and exit 0; callers must also verify provider completion.
 * Only POSIX is supported until process-tree cleanup has a Windows implementation.
 */
export async function runJsonlCommand(options: JsonlCommandOptions): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const maxOutputBytes = options.maxOutputBytes ?? 4 * 1024 * 1024;
  if (
    process.platform === "win32" ||
    !isAbsolute(options.executable) ||
    !isAbsolute(options.cwd) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 600_000 ||
    !Number.isSafeInteger(maxOutputBytes) ||
    maxOutputBytes < 1 ||
    maxOutputBytes > 16 * 1024 * 1024 ||
    Buffer.byteLength(options.input) > 1024 * 1024
  ) {
    throw new NativeRuntimeError("configuration");
  }
  if (options.signal?.aborted) throw new NativeRuntimeError("aborted");
  const decoder = new JsonlDecoder(options.maxLineBytes);

  return new Promise<void>((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(options.executable, [...options.args], {
        cwd: options.cwd,
        env: { ...options.env },
        shell: false,
        detached: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch {
      reject(new NativeRuntimeError("process"));
      return;
    }
    let failure: NativeRuntimeError | undefined;
    let bytes = 0;
    let closed = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;

    const killGroup = (signal: NodeJS.Signals) => {
      if (!child.pid) return;
      try {
        // This group belongs to the child spawned above, never a caller-supplied PID.
        process.kill(-child.pid, signal);
      } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
          failure ??= new NativeRuntimeError("process");
        }
      }
    };
    const fail = (error: NativeRuntimeError) => {
      if (closed || failure) return;
      failure = error;
      child.stdin.destroy();
      killGroup("SIGTERM");
      killTimer = setTimeout(() => {
        killGroup("SIGKILL");
        // Do not let inherited descriptors hold the transport open indefinitely.
        child.stdout.destroy();
        child.stderr.destroy();
      }, 200);
    };
    const abort = () => fail(new NativeRuntimeError("aborted"));
    const timeout = setTimeout(() => fail(new NativeRuntimeError("timeout")), timeoutMs);
    options.signal?.addEventListener("abort", abort, { once: true });
    // Close the race between the initial signal check and listener registration.
    if (options.signal?.aborted) abort();

    const count = (chunk: Buffer): boolean => {
      if (failure) return false;
      bytes += chunk.length;
      if (bytes > maxOutputBytes) fail(new NativeRuntimeError("output_limit"));
      return !failure;
    };
    child.stdout.on("data", (chunk: Buffer) => {
      if (!count(chunk)) return;
      try {
        for (const record of decoder.push(chunk)) {
          if (failure) break;
          const returned: unknown = options.onRecord(record);
          if (
            returned !== null &&
            (typeof returned === "object" || typeof returned === "function") &&
            "then" in returned &&
            typeof returned.then === "function"
          ) {
            // TypeScript permits async functions where void callbacks are expected.
            // Consume rejection without retaining/leaking its potentially secret cause.
            void Promise.resolve(returned).catch(() => {});
            throw new NativeRuntimeError("configuration");
          }
        }
      } catch (error) {
        fail(error instanceof NativeRuntimeError ? error : new NativeRuntimeError("protocol"));
      }
    });
    // Bound stderr as well, but never retain or expose potentially sensitive diagnostics.
    child.stderr.on("data", count);
    child.on("error", () => fail(new NativeRuntimeError("process")));
    child.stdin.on("error", () => fail(new NativeRuntimeError("process")));
    child.stdout.on("error", () => fail(new NativeRuntimeError("process")));
    child.stderr.on("error", () => fail(new NativeRuntimeError("process")));
    // `close` waits for stdio; an orphan inheriting these pipes can otherwise keep
    // a successful parent open until the deadline. Tear down its group at exit.
    child.on("exit", () => killGroup("SIGKILL"));
    child.on("close", (code, signal) => {
      closed = true;
      clearTimeout(timeout);
      clearTimeout(killTimer);
      options.signal?.removeEventListener("abort", abort);
      try {
        if (failure) throw failure;
        if (code !== 0 || signal) throw new NativeRuntimeError("process");
        decoder.end();
        resolve();
      } catch (error) {
        reject(error);
      }
    });
    if (!failure) child.stdin.end(options.input);
  });
}
