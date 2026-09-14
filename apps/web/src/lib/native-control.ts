import { z } from "zod";

const OpaqueId = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const NativeControlStatusSchema = z
  .object({
    launchId: OpaqueId,
    nativeExecution: z.literal("disabled"),
    runtimes: z
      .array(
        z
          .object({
            runtimeId: OpaqueId,
            profileId: OpaqueId,
            provider: z.enum(["claude-cli", "codex"]),
            availability: z.literal("unsupported"),
          })
          .strict()
      )
      .max(32),
  })
  .strict();
export type NativeControlStatus = z.infer<typeof NativeControlStatusSchema>;

export const NativeBootstrapSchema = z
  .object({
    launchId: OpaqueId,
    capability: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  })
  .strict();

/** A per-page closure, never persisted or exposed as a generic authenticated fetch. */
export function createNativeControlClient(fetcher: typeof fetch = fetch, timeoutMs = 5_000) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 5_000)
    throw new Error("Invalid native request timeout");
  let authority: z.infer<typeof NativeBootstrapSchema> | undefined;
  let revision = 0;
  const pending = new Set<AbortController>();
  const clear = () => {
    authority = undefined;
    revision++;
    for (const controller of pending) controller.abort();
  };
  const failure = () => new Error("Native control unavailable; pair again.");

  async function readBootstrap(invoke: (command: string) => Promise<unknown>): Promise<unknown> {
    const controller = new AbortController();
    pending.add(controller);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(failure());
      controller.signal.addEventListener("abort", rejectAbort, { once: true });
    });
    try {
      return await Promise.race([
        Promise.resolve().then(() => {
          if (controller.signal.aborted) throw failure();
          return invoke("native_control_bootstrap");
        }),
        aborted,
      ]);
    } finally {
      clearTimeout(timer);
      pending.delete(controller);
      controller.signal.removeEventListener("abort", rejectAbort);
    }
  }

  async function readJson(
    path: "/api/native/status" | "/api/native/pair",
    init: RequestInit
  ): Promise<unknown> {
    const controller = new AbortController();
    pending.add(controller);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let rejectAbort!: () => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAbort = () => reject(failure());
      controller.signal.addEventListener("abort", rejectAbort, { once: true });
    });
    const task = (async () => {
      const response = await fetcher(path, { ...init, signal: controller.signal });
      if (!response.ok || !response.body || controller.signal.aborted) {
        void response.body?.cancel().catch(() => {});
        throw failure();
      }
      const reader = response.body.getReader();
      const cancel = () => {
        void reader.cancel().catch(() => {});
      };
      controller.signal.addEventListener("abort", cancel, { once: true });
      try {
        const chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
          const { value, done } = await reader.read();
          if (controller.signal.aborted) throw failure();
          if (done) break;
          size += value.length;
          if (size > 16 * 1024) {
            cancel();
            throw failure();
          }
          chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.length;
        }
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
      } finally {
        controller.signal.removeEventListener("abort", cancel);
        reader.releaseLock();
      }
    })();
    try {
      return await Promise.race([task, aborted]);
    } finally {
      clearTimeout(timer);
      pending.delete(controller);
      controller.signal.removeEventListener("abort", rejectAbort);
    }
  }

  async function adopt(raw: unknown, expected: number): Promise<NativeControlStatus> {
    if (revision !== expected) throw failure();
    const parsed = NativeBootstrapSchema.safeParse(raw);
    if (!parsed.success) throw failure();
    authority = parsed.data;
    return status();
  }

  async function status(): Promise<NativeControlStatus> {
    const current = authority;
    const expected = revision;
    if (!current) throw failure();
    try {
      const raw = await readJson("/api/native/status", {
        method: "POST",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "x-mythx-native-capability": current.capability,
        },
        body: "{}",
      });
      const parsed = NativeControlStatusSchema.safeParse(raw);
      if (revision !== expected || !parsed.success || parsed.data.launchId !== current.launchId)
        throw failure();
      return parsed.data;
    } catch {
      if (revision === expected) clear();
      throw failure();
    }
  }

  return {
    clear,
    status,
    async desktop(invoke: (command: string) => Promise<unknown>) {
      clear();
      const expected = revision;
      try {
        return await adopt(await readBootstrap(invoke), expected);
      } catch {
        if (revision === expected) clear();
        throw failure();
      }
    },
    async pair(code: string) {
      clear();
      const expected = revision;
      try {
        if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw failure();
        const raw = await readJson("/api/native/pair", {
          method: "POST",
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });
        return await adopt(raw, expected);
      } catch {
        if (revision === expected) clear();
        throw failure();
      }
    },
  };
}
