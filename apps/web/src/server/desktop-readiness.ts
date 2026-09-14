import type { Server } from "node:http";
import type { Readable, Writable } from "node:stream";

const START_PREFIX = "MYTHX_DESKTOP_START_V1 ";
const READY_PREFIX = "MYTHX_DESKTOP_READY_V1 ";
const MAX_BOOTSTRAP_BYTES = 128;
const BOOTSTRAP_TIMEOUT_MS = 10_000;

/** Private launcher pipe only. This is identity proof, not native authorization. */
export async function readDesktopBootstrap(
  mode: string | undefined,
  input: Readable,
  timeoutMs = BOOTSTRAP_TIMEOUT_MS
): Promise<string | undefined> {
  if (mode === undefined) return undefined;
  if (mode !== "1") throw new Error("Invalid desktop startup mode");
  return new Promise((resolve, reject) => {
    let buffered = Buffer.alloc(0);
    const timer = setTimeout(() => fail(), timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      input.off("data", onData);
      input.off("end", fail);
      input.off("error", fail);
      input.pause();
    }
    function fail() {
      cleanup();
      reject(new Error("Desktop startup proof unavailable"));
    }
    function onData(chunk: Buffer | string) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (buffered.length + bytes.length > MAX_BOOTSTRAP_BYTES || bytes.some((byte) => byte > 127))
        return fail();
      buffered = Buffer.concat([buffered, bytes]);
      const newline = buffered.indexOf(10);
      if (newline < 0) return;
      const record = buffered.toString("ascii");
      if (
        newline !== buffered.length - 1 ||
        !record.startsWith(START_PREFIX) ||
        !/^[a-f0-9]{64}\n$/.test(record.slice(START_PREFIX.length)) ||
        !Buffer.from(record, "ascii").equals(buffered)
      ) {
        return fail();
      }
      const nonce = record.slice(START_PREFIX.length, -1);
      cleanup();
      resolve(nonce);
    }
    input.on("data", onData);
    input.once("end", fail);
    input.once("error", fail);
  });
}

/** Call only from this server's successful listen callback; no public endpoint. */
export function publishDesktopReadiness(
  nonce: string | undefined,
  server: Server,
  output: Writable,
  pid: number
): void {
  if (nonce === undefined) return;
  const address = server.address();
  if (
    !/^[a-f0-9]{64}$/.test(nonce) ||
    !Number.isSafeInteger(pid) ||
    pid <= 0 ||
    !server.listening ||
    !address ||
    typeof address === "string" ||
    address.address !== "127.0.0.1"
  ) {
    throw new Error("Desktop server identity unavailable");
  }
  output.write(`${READY_PREFIX}${nonce} ${pid} ${address.port}\n`);
}
