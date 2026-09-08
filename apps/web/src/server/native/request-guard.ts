import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { z } from "zod";
import { isNativePath } from "../../lib/native-path";

export type ServerBinding = Readonly<{
  hostname: string;
  listenHost: string;
  port: number;
  nativeOrigin: string | null;
}>;

/** An explicit non-loopback bind preserves hosted APIs, never native access. */
export function resolveServerBinding(env: { HOSTNAME?: string; PORT?: string }): ServerBinding {
  const hostname = env.HOSTNAME || "localhost";
  const rawPort = env.PORT || "3000";
  if (!/^[1-9]\d{0,4}$/.test(rawPort) || Number(rawPort) > 65535) {
    throw new Error("Invalid server port");
  }
  const port = Number(rawPort);
  const local = ["localhost", "127.0.0.1", "::1"].includes(hostname);
  const authority = hostname === "::1" ? "[::1]" : hostname;
  return Object.freeze({
    hostname,
    listenHost: hostname === "localhost" ? "127.0.0.1" : hostname,
    port,
    nativeOrigin: local ? new URL(`http://${authority}:${port}`).origin : null,
  });
}

export const NATIVE_CAPABILITY_HEADER = "x-mythx-native-capability";
const PairingInputSchema = z.object({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();
export const NATIVE_NO_STORE = {
  "Cache-Control": "no-store",
  Pragma: "no-cache",
} as const;

// Host-owned only. Never put this value in argv, logs, URLs or persistent storage.
export function createNativeCapability(): string {
  return randomBytes(32).toString("base64url");
}

type FailureCode =
  | "native_unavailable"
  | "native_unauthorized"
  | "native_bad_request"
  | "native_method_not_allowed"
  | "native_unsupported_media"
  | "native_payload_too_large"
  | "native_body_timeout";
const STATUSES: Record<FailureCode, number> = {
  native_unavailable: 503,
  native_unauthorized: 403,
  native_bad_request: 400,
  native_method_not_allowed: 405,
  native_unsupported_media: 415,
  native_payload_too_large: 413,
  native_body_timeout: 408,
};

export class NativeRequestError extends Error {
  readonly status: number;
  constructor(readonly code: FailureCode) {
    super(code);
    this.name = "NativeRequestError";
    this.status = STATUSES[code];
  }
}

function fail(code: FailureCode): never {
  throw new NativeRequestError(code);
}

function singleHeader(req: IncomingMessage, name: string): string | undefined {
  let value: string | undefined;
  for (let index = 0; index < req.rawHeaders.length; index += 2) {
    if (req.rawHeaders[index].toLowerCase() !== name) continue;
    if (value !== undefined) fail("native_bad_request");
    value = req.rawHeaders[index + 1];
  }
  return value;
}

function loopback(address: string | undefined): boolean {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

/** Private shared parser, not a public optional-auth guard. Each exported
 * authority below supplies its own mandatory, revocable admission check. */
function createBoundaryReader(binding: ServerBinding, admit: (req: IncomingMessage) => void) {
  function authorize(req: IncomingMessage): void {
    admit(req);
    if (!binding.nativeOrigin) fail("native_unavailable");
    if (!loopback(req.socket.localAddress) || !loopback(req.socket.remoteAddress)) {
      fail("native_unauthorized");
    }
    const host = singleHeader(req, "host");
    const origin = singleHeader(req, "origin");
    const fetchSite = singleHeader(req, "sec-fetch-site");
    if (
      host !== binding.nativeOrigin.slice("http://".length) ||
      origin !== binding.nativeOrigin ||
      (fetchSite !== undefined && fetchSite !== "same-origin")
    ) {
      fail("native_unauthorized");
    }
    if (req.method !== "POST") fail("native_method_not_allowed");
    // Only canonical origin-form native paths can reach future operations.
    const target = req.url || "";
    if (
      !/^\/api\/native(?:\/[^?#%\\]*)?(?:\?[^#]*)?$/.test(target) ||
      target.split("?")[0].includes("//") ||
      new URL(target, binding.nativeOrigin).pathname !== target.split("?")[0]
    ) {
      fail("native_bad_request");
    }
    const contentType = singleHeader(req, "content-type");
    if (!contentType || !/^application\/json(?:;\s*charset=utf-8)?$/i.test(contentType)) {
      fail("native_unsupported_media");
    }
    const encoding = singleHeader(req, "content-encoding");
    if (encoding !== undefined && encoding !== "identity") fail("native_unsupported_media");
  }

  return {
    authorize,
    async readJson(req: IncomingMessage, limits: { maxBytes?: number; timeoutMs?: number } = {}) {
      authorize(req);
      const maxBytes = limits.maxBytes ?? 64 * 1024;
      const timeoutMs = limits.timeoutMs ?? 5_000;
      if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024) {
        throw new Error("Invalid native body limit");
      }
      if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10_000) {
        throw new Error("Invalid native body timeout");
      }
      const length = singleHeader(req, "content-length");
      if (length !== undefined) {
        if (!/^(0|[1-9]\d*)$/.test(length)) fail("native_bad_request");
        if (Number(length) > maxBytes) fail("native_payload_too_large");
      }
      const bytes = await new Promise<Buffer>((resolve, reject) => {
        let size = 0;
        const chunks: Buffer[] = [];
        const cleanup = () => {
          clearTimeout(timer);
          req.off("data", onData);
          req.off("end", onEnd);
          req.off("error", onError);
          req.off("aborted", onError);
        };
        const stop = (code: FailureCode) => {
          cleanup();
          req.pause();
          reject(new NativeRequestError(code));
        };
        const onError = () => stop("native_bad_request");
        const onData = (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) return stop("native_payload_too_large");
          chunks.push(chunk);
        };
        const onEnd = () => {
          cleanup();
          resolve(Buffer.concat(chunks, size));
        };
        const timer = setTimeout(() => stop("native_body_timeout"), timeoutMs);
        req.on("data", onData);
        req.once("end", onEnd);
        req.once("error", onError);
        req.once("aborted", onError);
        if (req.destroyed || req.readableEnded) onError();
      });
      // Authority may have been revoked while the body was arriving.
      authorize(req);
      try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
      } catch {
        return fail("native_bad_request");
      }
    },
  };
}

/** Host-provisioned per-launch authority. Never environment/cookie/URL auth. */
export function createNativeRequestGuard(binding: ServerBinding, capability?: string) {
  if (capability !== undefined && !/^[A-Za-z0-9_-]{43}$/.test(capability)) {
    throw new Error("Invalid native capability");
  }
  let secret = capability === undefined ? undefined : Buffer.from(capability);
  const reader = createBoundaryReader(binding, (req) => {
    if (!secret || !binding.nativeOrigin) fail("native_unavailable");
    const supplied = singleHeader(req, NATIVE_CAPABILITY_HEADER);
    if (
      !supplied ||
      !/^[A-Za-z0-9_-]{43}$/.test(supplied) ||
      !timingSafeEqual(secret, Buffer.from(supplied))
    ) {
      fail("native_unauthorized");
    }
  });
  return {
    ...reader,
    revoke() {
      secret?.fill(0);
      secret = undefined;
    },
  };
}

/** Separate one-use operator pairing authority; cannot authorize another route.
 * Socket/Host/Origin/method/media and bounded body checks precede code inspection. */
export function createNativePairingGuard(
  binding: ServerBinding,
  code: string,
  now: () => number = () => performance.now()
) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw new Error("Invalid pairing authority");
  let secret: Buffer | undefined = Buffer.from(code);
  let deadline: number | undefined;
  let attempts = 0;
  const revoke = () => {
    secret?.fill(0);
    secret = undefined;
  };
  const reader = createBoundaryReader(binding, (req) => {
    if (!secret || deadline === undefined || now() >= deadline) fail("native_unavailable");
    if (req.url !== "/api/native/pair") fail("native_bad_request");
  });
  return {
    activate() {
      if (!secret || deadline !== undefined) fail("native_unavailable");
      deadline = now() + 5 * 60_000;
    },
    revoke,
    async exchange(req: IncomingMessage): Promise<void> {
      const input = await reader.readJson(req, { maxBytes: 256, timeoutMs: 1_000 });
      // No callback or await between the final check and one-use consumption.
      reader.authorize(req);
      if (!secret) fail("native_unavailable");
      attempts++;
      const parsed = PairingInputSchema.safeParse(input);
      const valid = parsed.success && timingSafeEqual(secret, Buffer.from(parsed.data.code));
      if (valid || attempts >= 5) revoke();
      if (!valid) fail("native_unauthorized");
    },
  };
}

export function sendNativeFailure(res: ServerResponse, error: NativeRequestError): void {
  res.writeHead(error.status, {
    ...NATIVE_NO_STORE,
    "Content-Type": "application/json",
    Connection: "close",
  });
  res.end(JSON.stringify({ error: error.code }));
}

/** This slice reserves the namespace but does not mount native operations. */
export function rejectUnavailableNativeRequest(req: IncomingMessage, res: ServerResponse): boolean {
  if (!isNativePath(req.url || "")) return false;
  sendNativeFailure(res, new NativeRequestError("native_unavailable"));
  return true;
}

export function rejectNativeUpgrade(req: IncomingMessage, socket: Duplex): boolean {
  if (!isNativePath(req.url || "")) return false;
  // No native WebSocket protocol exists. Close immediately; do not depend on
  // Node/Bun upgrade socket HTTP-write compatibility or retain an open socket.
  socket.destroy();
  return true;
}
