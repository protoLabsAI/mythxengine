import type { Server } from "node:http";
import type { Readable, Writable } from "node:stream";
import { z } from "zod";

export const NATIVE_START_PREFIX = "MYTHX_NATIVE_START_V2 ";
export const NATIVE_READY_PREFIX = "MYTHX_NATIVE_READY_V2 ";
const secret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const fields = {
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  capability: secret,
  launchId: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
};
const BootstrapSchema = z.discriminatedUnion("mode", [
  z.object({ ...fields, mode: z.literal("desktop") }).strict(),
  z.object({ ...fields, mode: z.literal("dev"), pairingCode: secret }).strict(),
]);
export type NativeBootstrap = z.infer<typeof BootstrapSchema> & { signal: AbortSignal };

/** One private frame, followed by an open lifetime pipe. EOF/error or further
 * bytes revoke authority, including when they arrive before the await resumes. */
export async function readNativeBootstrap(
  mode: string | undefined,
  input: Readable,
  timeoutMs = 10_000
): Promise<NativeBootstrap | undefined> {
  if (mode === undefined) return undefined;
  if (
    (mode !== "desktop" && mode !== "dev") ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 10_000
  ) {
    throw new Error("Native bootstrap unavailable");
  }
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    let buffered = Buffer.alloc(0);
    let admitted = false;
    const timer = setTimeout(fail, timeoutMs);
    function fail() {
      clearTimeout(timer);
      buffered.fill(0);
      buffered = Buffer.alloc(0);
      input.off("data", onData);
      input.off("end", fail);
      input.off("close", fail);
      input.pause();
      // Keep the error sink until stream destruction: a second error must not
      // become an unhandled exception after revocation.
      controller.abort();
      reject(new Error("Native bootstrap unavailable"));
    }
    function onData(chunk: Buffer | string) {
      if (admitted) return fail();
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (buffered.length + bytes.length > 512 || bytes.some((byte) => byte > 127)) return fail();
      buffered = Buffer.concat([buffered, bytes]);
      const newline = buffered.indexOf(10);
      if (newline < 0) return;
      if (
        newline !== buffered.length - 1 ||
        !buffered.subarray(0, NATIVE_START_PREFIX.length).equals(Buffer.from(NATIVE_START_PREFIX))
      )
        return fail();
      try {
        const parsed = BootstrapSchema.safeParse(
          JSON.parse(buffered.subarray(NATIVE_START_PREFIX.length, -1).toString("ascii")) as unknown
        );
        if (!parsed.success || parsed.data.mode !== mode) return fail();
        admitted = true;
        clearTimeout(timer);
        buffered.fill(0);
        buffered = Buffer.alloc(0);
        resolve({ ...parsed.data, signal: controller.signal });
      } catch {
        fail();
      }
    }
    input.on("data", onData);
    input.once("end", fail);
    input.once("close", fail);
    input.on("error", fail);
    if (input.destroyed || input.readableEnded) fail();
  });
}

/** Call after the owned socket binds and its native guard has been installed. */
export function publishNativeReadiness(
  bootstrap: NativeBootstrap | undefined,
  server: Server,
  output: Writable,
  pid: number
): void {
  if (!bootstrap) return;
  const address = server.address();
  if (
    bootstrap.signal.aborted ||
    !server.listening ||
    !address ||
    typeof address === "string" ||
    address.address !== "127.0.0.1" ||
    !Number.isSafeInteger(pid) ||
    pid <= 0
  ) {
    throw new Error("Native bootstrap unavailable");
  }
  output.write(`${NATIVE_READY_PREFIX}${bootstrap.nonce} ${pid} ${address.port}\n`);
}
