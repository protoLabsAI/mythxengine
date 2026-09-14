/** Web boundary helpers for the durable frame request ledger (#665). */
import { createHash } from "node:crypto";
import type { FrameTurnRequestManager } from "@mythxengine/storage";
import type { HostGMTurnToolExecutor } from "../gm-turn/host-turn";

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, nested]) => `${JSON.stringify(key)}:${canonical(nested)}`)
    .join(",")}}`;
}

export function operationHash(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function createLedgerToolExecutor(
  ledger: FrameTurnRequestManager,
  requestId: string,
  ownerToken: string
): HostGMTurnToolExecutor {
  return (call) =>
    ledger.runTool({
      requestId,
      ownerToken,
      toolCallId: call.toolCallId,
      toolName: call.tool.name,
      inputHash: operationHash(call.input),
      run: call.execute,
    });
}

export function waitForQueue(signal: AbortSignal, delayMs = 100): Promise<void> {
  if (signal.aborted)
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, delayMs);
    function done(): void {
      signal.removeEventListener("abort", aborted);
      resolve();
    }
    function aborted(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", aborted);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    }
    signal.addEventListener("abort", aborted, { once: true });
  });
}
