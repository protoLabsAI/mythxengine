import { randomBytes } from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { Readable, Writable } from "node:stream";

export const DEV_NATIVE_PORT = 3001;
export const DEV_NATIVE_URL = `http://127.0.0.1:${DEV_NATIVE_PORT}`;
export const DEV_NATIVE_SETUP_URL = `${DEV_NATIVE_URL}/native-setup`;

/** No generated capability or pairing code is ever added to this environment. */
export function devNativeEnvironment(
  inherited: Readonly<Record<string, string | undefined>>
): Record<string, string> & { NODE_ENV: "development" } {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(inherited)) {
    if (value !== undefined && !key.startsWith("MYTHX_NATIVE_") && key !== "MYTHX_DESKTOP_MODE") {
      result[key] = value;
    }
  }
  return {
    ...result,
    MYTHX_NATIVE_MODE: "dev",
    HOSTNAME: "127.0.0.1",
    PORT: String(DEV_NATIVE_PORT),
    NODE_ENV: "development",
  };
}

type LauncherFailure =
  | "terminal-required"
  | "invalid-options"
  | "spawn-failed"
  | "startup-timeout"
  | "invalid-readiness"
  | "output-limit"
  | "child-disconnected"
  | "child-exited"
  | "terminal-failed"
  | "cancelled";

export class DevNativeLauncherError extends Error {
  constructor(readonly code: LauncherFailure) {
    super(`Native dev launcher: ${code}`);
    this.name = "DevNativeLauncherError";
  }
}

export interface DevNativeLauncherOptions {
  /** Trusted factory: spawn one detached POSIX process with piped stdio, no shell. */
  spawnChild: () => ChildProcessWithoutNullStreams;
  input: Readable & { isTTY?: boolean };
  output: Writable & { isTTY?: boolean };
  signal?: AbortSignal;
  startupTimeoutMs?: number;
  /** Test seam; production kills only the process group owned by spawnChild. */
  killOwnedGroup?: (child: ChildProcessWithoutNullStreams, signal: NodeJS.Signals) => void;
}

export interface DevNativeLaunch {
  /** Resolves after matching private readiness and writing to the operator TTY. */
  ready: Promise<void>;
  /** Settles only after the owned child's close event, not a kill acknowledgment. */
  closed: Promise<void>;
  stop(): void;
}

/** Import-safe foreground owner. No app, provider, profile or credential discovery. */
export function startDevNativeLauncher(options: DevNativeLauncherOptions): DevNativeLaunch {
  if (options.input.isTTY !== true || options.output.isTTY !== true) {
    throw new DevNativeLauncherError("terminal-required");
  }
  const startupTimeoutMs = options.startupTimeoutMs ?? 60_000;
  if (!Number.isInteger(startupTimeoutMs) || startupTimeoutMs < 1 || startupTimeoutMs > 60_000) {
    throw new DevNativeLauncherError("invalid-options");
  }
  if (options.signal?.aborted) throw new DevNativeLauncherError("cancelled");
  const bootstrap = {
    mode: "dev",
    nonce: randomBytes(32).toString("hex"),
    capability: randomBytes(32).toString("base64url"),
    launchId: randomBytes(24).toString("base64url"),
    pairingCode: randomBytes(32).toString("base64url"),
  };
  const line = `MYTHX_NATIVE_START_V2 ${JSON.stringify(bootstrap)}\n`;
  if (Buffer.byteLength(line) > 512) throw new DevNativeLauncherError("invalid-options");
  let child: ChildProcessWithoutNullStreams;
  try {
    child = options.spawnChild();
  } catch {
    throw new DevNativeLauncherError("spawn-failed");
  }
  let resolveReady!: () => void;
  let rejectReady!: (error: DevNativeLauncherError) => void;
  let resolveClosed!: () => void;
  let rejectClosed!: (error: DevNativeLauncherError) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const closed = new Promise<void>((resolve, reject) => {
    resolveClosed = resolve;
    rejectClosed = reject;
  });
  // The caller may only await closed; readiness failure must still be observed.
  void ready.catch(() => {});
  void closed.catch(() => {});
  let failure: DevNativeLauncherError | undefined;
  let stopping = false;
  let childClosed = false;
  let proofSeen = false;
  let bootstrapWritten = false;
  let announced = false;
  let bytes = 0;
  let lines = 0;
  let pending = Buffer.alloc(0);
  let escalation: ReturnType<typeof setTimeout> | undefined;
  const kill = (signal: NodeJS.Signals) => {
    try {
      if (options.killOwnedGroup) options.killOwnedGroup(child, signal);
      else if (child.pid) process.kill(-child.pid, signal);
    } catch {
      // A reaped process group is already gone. Child close remains authoritative.
    }
  };
  const stop = (error?: DevNativeLauncherError) => {
    if (childClosed || stopping) return;
    stopping = true;
    failure = error;
    clearTimeout(startup);
    rejectReady(error ?? new DevNativeLauncherError("cancelled"));
    // EOF revokes child-side authority; terminate only our process group.
    escalation = setTimeout(() => {
      kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
    }, 200);
    child.stdin.destroy();
    kill("SIGTERM");
  };
  const fail = (code: LauncherFailure) => stop(new DevNativeLauncherError(code));
  const abort = () => stop();
  const terminalEnded = () => stop();
  const terminalFailed = () => fail("terminal-failed");
  const disconnected = () => fail("child-disconnected");
  const startup = setTimeout(() => fail("startup-timeout"), startupTimeoutMs);

  const announce = () => {
    // Finish processing the whole stdout batch before revealing a pairing code.
    queueMicrotask(() => {
      if (stopping || childClosed || announced || !proofSeen || !bootstrapWritten) return;
      if (options.input.isTTY !== true || options.output.isTTY !== true) {
        fail("terminal-required");
        return;
      }
      announced = true;
      try {
        options.output.write(
          `Native setup: ${DEV_NATIVE_SETUP_URL}\nPairing code: ${bootstrap.pairingCode}\nKeep this terminal open. Ctrl-C stops this owned server.\n`,
          (error) => {
            if (error) fail("terminal-failed");
            else if (!stopping && !childClosed) {
              clearTimeout(startup);
              resolveReady();
            }
          }
        );
      } catch {
        fail("terminal-failed");
      }
    });
  };
  const count = (chunk: Buffer): boolean => {
    if (stopping || childClosed) return false;
    bytes += chunk.length;
    if (bytes > 8 * 1024 * 1024) fail("output-limit");
    return !stopping;
  };
  const stdout = (chunk: Buffer) => {
    if (!count(chunk)) return;
    // At most an 8 KiB pending log line; all framework output is discarded.
    let start = 0;
    for (let index = 0; index <= chunk.length && !stopping; index++) {
      if (index !== chunk.length && chunk[index] !== 10) continue;
      const fragment = chunk.subarray(start, index);
      if (pending.length + fragment.length > 8192) return fail("output-limit");
      pending = Buffer.concat([pending, fragment]);
      if (index === chunk.length) break;
      if (++lines > 32_768) return fail("output-limit");
      const record = pending.toString("utf8");
      pending = Buffer.alloc(0);
      start = index + 1;
      if (record.startsWith("MYTHX_NATIVE_READY")) {
        if (
          proofSeen ||
          !child.pid ||
          record !== `MYTHX_NATIVE_READY_V2 ${bootstrap.nonce} ${child.pid} ${DEV_NATIVE_PORT}`
        )
          return fail("invalid-readiness");
        proofSeen = true;
        announce();
      }
    }
  };
  const stderr = (chunk: Buffer) => {
    count(chunk);
  };
  const exited = () => {
    // Kill descendants retaining stdout/stderr before waiting for close.
    if (!stopping) fail("child-exited");
    kill("SIGKILL");
  };
  const cleanup = () => {
    clearTimeout(startup);
    clearTimeout(escalation);
    options.signal?.removeEventListener("abort", abort);
    options.input
      .off("end", terminalEnded)
      .off("close", terminalEnded)
      .off("error", terminalFailed);
    options.output.off("error", terminalFailed);
    options.input.pause();
    child.stdout.off("data", stdout).off("end", disconnected).off("error", disconnected);
    child.stderr.off("data", stderr).off("end", disconnected).off("error", disconnected);
    child.stdin.off("error", disconnected);
    child.off("error", disconnected).off("exit", exited);
    pending = Buffer.alloc(0);
  };
  child.once("close", () => {
    if (!stopping) failure = new DevNativeLauncherError("child-exited");
    childClosed = true;
    cleanup();
    rejectReady(failure ?? new DevNativeLauncherError("cancelled"));
    if (failure) rejectClosed(failure);
    else resolveClosed();
  });
  child.on("error", disconnected).on("exit", exited);
  child.stdout.on("data", stdout).on("end", disconnected).on("error", disconnected);
  child.stderr.on("data", stderr).on("end", disconnected).on("error", disconnected);
  child.stdin.on("error", disconnected);
  options.input.once("end", terminalEnded).once("close", terminalEnded).on("error", terminalFailed);
  options.output.on("error", terminalFailed);
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.input.destroyed || options.input.readableEnded || options.output.destroyed) stop();
  if (options.signal?.aborted) stop();
  if (!stopping) {
    try {
      child.stdin.write(line, (error) => {
        if (error) disconnected();
        else {
          bootstrapWritten = true;
          announce();
        }
      });
      options.input.resume();
    } catch {
      disconnected();
    }
  }
  return { ready, closed, stop: () => stop() };
}
