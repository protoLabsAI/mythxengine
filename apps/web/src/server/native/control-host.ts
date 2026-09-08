import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { isNativePath } from "../../lib/native-path";
import type { NativeBootstrap } from "./bootstrap";
import { createNativeRuntimeRegistry } from "./runtime-registry";
import {
  createNativePairingGuard,
  createNativeRequestGuard,
  NativeRequestError,
  NATIVE_NO_STORE,
  sendNativeFailure,
  type ServerBinding,
} from "./request-guard";

const StatusInput = z.object({}).strict();

/** Wrapper-owned control surface only: status and explicit dev pairing. No
 * discovery, runtime registration route, provider call or execution endpoint. */
export function createNativeControlHost(binding: ServerBinding, bootstrap?: NativeBootstrap) {
  const guard = createNativeRequestGuard(binding, bootstrap?.capability);
  const pairing =
    bootstrap?.mode === "dev"
      ? createNativePairingGuard(binding, bootstrap.pairingCode)
      : undefined;
  const registry = bootstrap ? createNativeRuntimeRegistry(bootstrap.launchId) : undefined;
  let active = false;
  let revoked = false;
  function revoke() {
    active = false;
    revoked = true;
    guard.revoke();
    pairing?.revoke();
    registry?.revoke();
  }
  bootstrap?.signal.addEventListener("abort", revoke, { once: true });
  if (bootstrap?.signal.aborted) revoke();
  const assertActive = () => {
    if (!bootstrap || !active || revoked || bootstrap.signal.aborted)
      throw new NativeRequestError("native_unavailable");
  };
  return {
    activate() {
      if (!bootstrap) return;
      if (active || revoked || bootstrap.signal.aborted || !binding.nativeOrigin)
        throw new NativeRequestError("native_unavailable");
      pairing?.activate();
      active = true;
    },
    revoke,
    async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
      if (!isNativePath(req.url ?? "")) return false;
      try {
        assertActive();
        let result: unknown;
        if (req.url === "/api/native/pair" && pairing) {
          await pairing.exchange(req);
          assertActive();
          result = { launchId: bootstrap!.launchId, capability: bootstrap!.capability };
        } else {
          const input = await guard.readJson(req);
          assertActive();
          if (req.url !== "/api/native/status") throw new NativeRequestError("native_unavailable");
          if (!StatusInput.safeParse(input).success)
            throw new NativeRequestError("native_bad_request");
          result = registry!.status();
        }
        res.writeHead(200, { ...NATIVE_NO_STORE, "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
      } catch (error) {
        sendNativeFailure(
          res,
          error instanceof NativeRequestError ? error : new NativeRequestError("native_unavailable")
        );
      }
      return true;
    },
  };
}
