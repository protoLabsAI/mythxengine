import { ChildProcess, spawn } from "node:child_process";
import { PassThrough, Writable, type Readable } from "node:stream";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  devNativeEnvironment,
  startDevNativeLauncher,
  type DevNativeLaunch,
} from "../dev-launcher";

const launches: DevNativeLaunch[] = [];
afterEach(async () => {
  for (const launch of launches.splice(0)) {
    launch.stop();
    await launch.closed.catch(() => {});
  }
});
function terminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { isTTY: true });
  let printed = "";
  output.on("data", (chunk: Buffer) => {
    printed += chunk.toString();
  });
  return { input, output, printed: () => printed };
}
function setup(
  options: {
    startupTimeoutMs?: number;
    ignoreTerm?: boolean;
    output?: Writable & { isTTY?: boolean };
    signal?: AbortSignal;
  } = {}
) {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const child = Object.assign(new ChildProcess(), {
    pid: 4242,
    stdin,
    stdout,
    stderr,
    stdio: [stdin, stdout, stderr, null, null] as [Writable, Readable, Readable, null, null],
  });
  let initial = "";
  child.stdin.on("data", (chunk: Buffer) => {
    initial += chunk.toString();
  });
  const tty = terminal();
  let closed = false;
  const kill = vi.fn((_child: ChildProcess, signal: NodeJS.Signals) => {
    if (closed || (options.ignoreTerm && signal === "SIGTERM")) return;
    queueMicrotask(() => {
      if (closed) return;
      closed = true;
      child.emit("exit", null, signal);
      child.emit("close", null, signal);
    });
  });
  const launch = startDevNativeLauncher({
    spawnChild: () => child,
    input: tty.input,
    output: options.output ?? tty.output,
    killOwnedGroup: kill,
    startupTimeoutMs: options.startupTimeoutMs,
    signal: options.signal,
  });
  launches.push(launch);
  const payload = JSON.parse(initial.slice("MYTHX_NATIVE_START_V2 ".length)) as {
    mode: string;
    nonce: string;
    capability: string;
    launchId: string;
    pairingCode: string;
  };
  const proof = `MYTHX_NATIVE_READY_V2 ${payload.nonce} 4242 3001\n`;
  return { child, tty, launch, payload, proof, initial, kill };
}

describe("foreground dev native owner", () => {
  it("requires both TTYs and pre-abort before spawning", () => {
    for (const field of ["input", "output"] as const) {
      const tty = terminal();
      tty[field].isTTY = false;
      const spawnChild = vi.fn();
      expect(() => startDevNativeLauncher({ ...tty, spawnChild })).toThrow("terminal-required");
      expect(spawnChild).not.toHaveBeenCalled();
    }
    const spawnChild = vi.fn();
    expect(() =>
      startDevNativeLauncher({ ...terminal(), spawnChild, signal: AbortSignal.abort() })
    ).toThrow("cancelled");
    expect(spawnChild).not.toHaveBeenCalled();
  });
  it("contains spawn errors and rejects invalid deadlines before starting", () => {
    expect(() =>
      startDevNativeLauncher({
        ...terminal(),
        spawnChild: () => {
          throw Error("FAKE_SECRET");
        },
      })
    ).toThrow("spawn-failed");
    for (const startupTimeoutMs of [0, -1, 60_001, 1.5, Infinity]) {
      const spawnChild = vi.fn();
      expect(() => startDevNativeLauncher({ ...terminal(), spawnChild, startupTimeoutMs })).toThrow(
        "invalid-options"
      );
      expect(spawnChild).not.toHaveBeenCalled();
    }
  });
  it("sends only the bounded strict V2 line and never prints before the owned proof", async () => {
    const { child, tty, launch, payload, proof, initial } = setup();
    expect(initial.startsWith("MYTHX_NATIVE_START_V2 ")).toBe(true);
    expect(Buffer.byteLength(initial)).toBeLessThanOrEqual(512);
    expect(Object.keys(payload)).toEqual([
      "mode",
      "nonce",
      "capability",
      "launchId",
      "pairingCode",
    ]);
    expect(payload.mode).toBe("dev");
    expect(payload.nonce).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.capability).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(payload.launchId).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(payload.pairingCode).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(payload.capability).not.toBe(payload.pairingCode);
    child.stdout.write("framework FAKE_SECRET\n");
    child.stderr.write("framework FAKE_SECRET");
    expect(tty.printed()).toBe("");
    child.stdout.write(proof.slice(0, 20));
    child.stdout.write(proof.slice(20));
    await launch.ready;
    expect(tty.printed()).toContain(payload.pairingCode);
    expect(tty.printed()).toContain("http://127.0.0.1:3001/native-setup");
    for (const secret of ["FAKE_SECRET", payload.capability, payload.nonce, payload.launchId])
      expect(tty.printed()).not.toContain(secret);
    expect(child.stdin.writableEnded).toBe(false);
    tty.input.end();
    await launch.closed;
    expect(child.stdin.destroyed).toBe(true);
    expect(tty.input.listenerCount("end")).toBe(0);
    expect(tty.output.listenerCount("error")).toBe(0);
  });
  it.each(["nonce", "pid", "port", "version", "crlf", "trailing", "duplicate"])(
    "rejects %s proof before revealing code",
    async (mode) => {
      const { child, tty, launch, proof } = setup();
      const invalid =
        mode === "nonce"
          ? proof.replace(/ [a-f0-9]{64} /, ` ${"0".repeat(64)} `)
          : mode === "pid"
            ? proof.replace("4242", "4243")
            : mode === "port"
              ? proof.replace("3001", "3000")
              : mode === "version"
                ? proof.replace("V2", "V1")
                : mode === "crlf"
                  ? proof.replace("\n", "\r\n")
                  : mode === "trailing"
                    ? proof.replace("\n", " trailing\n")
                    : proof + proof;
      child.stdout.write(invalid);
      await expect(launch.ready).rejects.toThrow("invalid-readiness");
      await expect(launch.closed).rejects.toThrow("invalid-readiness");
      expect(tty.printed()).toBe("");
    }
  );
  it("revokes the owned launch on duplicate proof after readiness", async () => {
    const { child, launch, proof, kill } = setup();
    child.stdout.write(proof);
    await launch.ready;
    child.stdout.write(proof);
    await expect(launch.closed).rejects.toThrow("invalid-readiness");
    expect(kill).toHaveBeenCalledWith(child, "SIGTERM");
  });
  it("aborts an active owner and waits for its child to close", async () => {
    const controller = new AbortController();
    const { child, launch, proof, kill } = setup({ signal: controller.signal });
    child.stdout.write(proof);
    await launch.ready;
    controller.abort();
    await launch.closed;
    expect(kill).toHaveBeenCalledWith(child, "SIGTERM");
    expect(child.listenerCount("close")).toBe(0);
  });
  it("does not reveal a code after either terminal loses TTY identity", async () => {
    const { child, tty, launch, proof } = setup();
    tty.output.isTTY = false;
    child.stdout.write(proof);
    await expect(launch.closed).rejects.toThrow("terminal-required");
    expect(tty.printed()).toBe("");
  });
  it.each(["line", "bytes", "lines"])("bounds discarded output (%s)", async (mode) => {
    const { child, tty, launch } = setup();
    if (mode === "line") child.stdout.write(Buffer.alloc(8193));
    if (mode === "bytes") child.stderr.write(Buffer.alloc(8 * 1024 * 1024 + 1));
    if (mode === "lines") child.stdout.write("x\n".repeat(32_769));
    await expect(launch.closed).rejects.toThrow("output-limit");
    expect(tty.printed()).toBe("");
  });
  it.each(["stdout", "stderr", "stdin"] as const)(
    "stops on %s disconnection without raw errors",
    async (stream) => {
      const { child, tty, launch } = setup();
      child[stream].emit("error", Error("FAKE_SECRET"));
      await expect(launch.closed).rejects.toThrow("child-disconnected");
      expect(tty.printed()).toBe("");
    }
  );
  it("bounds readiness and escalates a child ignoring TERM", async () => {
    const { child, launch, kill } = setup({ startupTimeoutMs: 10, ignoreTerm: true });
    await expect(launch.closed).rejects.toThrow("startup-timeout");
    expect(kill).toHaveBeenCalledWith(child, "SIGTERM");
    expect(kill).toHaveBeenCalledWith(child, "SIGKILL");
  });
  it("contains failed operator writes and reaps the child", async () => {
    const output = Object.assign(
      new Writable({
        write(_chunk, _encoding, callback) {
          callback(Error("FAKE_SECRET"));
        },
      }),
      { isTTY: true }
    );
    const { child, launch, proof } = setup({ output });
    child.stdout.write(proof);
    await expect(launch.closed).rejects.toThrow("terminal-failed");
  });
  it("keeps the startup deadline active while the operator write is pending", async () => {
    const output = Object.assign(new Writable({ write() {} }), { isTTY: true });
    const { child, launch, proof } = setup({ output, startupTimeoutMs: 10 });
    child.stdout.write(proof);
    await expect(launch.closed).rejects.toThrow("startup-timeout");
  });
  it("discards non-newline-terminated readiness and times out", async () => {
    const { child, tty, launch, proof } = setup({ startupTimeoutMs: 10 });
    child.stdout.write(proof.trimEnd());
    await expect(launch.closed).rejects.toThrow("startup-timeout");
    expect(tty.printed()).toBe("");
  });
  it("strips inherited bootstrap state and pins the dedicated origin", () => {
    expect(
      devNativeEnvironment({
        MYTHX_DESKTOP_MODE: "1",
        MYTHX_NATIVE_CAPABILITY: "FAKE_SECRET",
        MYTHX_NATIVE_MODE: "other",
        HOSTNAME: "0.0.0.0",
        PORT: "3000",
        NODE_ENV: "production",
        PATH: "/fixture/bin",
        absent: undefined,
      })
    ).toEqual({
      PATH: "/fixture/bin",
      MYTHX_NATIVE_MODE: "dev",
      HOSTNAME: "127.0.0.1",
      PORT: "3001",
      NODE_ENV: "development",
    });
  });
  it("keeps the executable entry fixed, foreground, and TTY-gated", () => {
    const source = readFileSync("scripts/dev-native.ts", "utf8");
    expect(source).toContain("!process.stdin.isTTY || !process.stderr.isTTY");
    expect(source).toContain("spawn(process.execPath");
    expect(source).toContain('"--import=tsx"');
    expect(source).toContain("detached: true");
    expect(source).not.toContain("ensure-built");
  });
});

describe.skipIf(process.platform === "win32")("synthetic owned subprocess (never Next)", () => {
  it("executes the real entry without a TTY and refuses before app launch", async () => {
    const child = spawn(process.execPath, ["--import=tsx", "scripts/dev-native.ts"], {
      cwd: process.cwd(),
      // NODE_NO_WARNINGS keeps the child's stderr to the entry's explicit guard
      // message: on newer Node (24+), `--import=tsx` emits a DEP0205 deprecation
      // warning to stderr that is absent on Node 22. The guard message is a
      // direct process.stderr.write and is unaffected.
      env: { NODE_ENV: "test", NODE_NO_WARNINGS: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const exit = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", resolve);
    });
    // The child inherits the runner's Node (process.execPath), and the entry
    // checks the Node major before the TTY guard. Mirror that order so the
    // subprocess test asserts the message the runner's Node actually produces.
    const expectedStderr =
      process.versions.node.split(".")[0] === "22"
        ? "Native dev requires an interactive stdin and stderr terminal.\n"
        : "Native dev requires Node 22 on macOS or Linux.\n";
    expect(exit).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toBe(expectedStderr);
  });
  it.each(["normal", "duplicate", "wrong-pid", "exit", "hang"])(
    "owns %s child until close",
    async (mode) => {
      const tty = terminal();
      const launch = startDevNativeLauncher({
        ...tty,
        startupTimeoutMs: mode === "hang" ? 100 : 3000,
        spawnChild: () =>
          spawn(
            process.execPath,
            [fileURLToPath(new URL("./dev-launcher-fixture.mjs", import.meta.url)), mode],
            {
              env: { NODE_ENV: "test" },
              cwd: process.cwd(),
              detached: true,
              stdio: ["pipe", "pipe", "pipe"],
            }
          ),
      });
      launches.push(launch);
      if (mode === "normal") {
        await launch.ready;
        tty.input.end();
        await launch.closed;
      } else {
        await expect(launch.closed).rejects.toBeInstanceOf(Error);
        expect(tty.printed()).toBe("");
      }
    }
  );
});
