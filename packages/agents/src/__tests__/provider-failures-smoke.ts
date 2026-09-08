// Direct Node22/tsx or Bun fixture; no model calls or SDK test runner needed.
import assert from "node:assert/strict";
import { classifyProviderFailure, HostProviderFailure } from "../provider-failures.js";
import { NativeRuntimeError } from "../native/errors.js";
const ambiguous = {
  name: "AI_APICallError",
  statusCode: 429,
  message: "FAKE_SECRET",
  data: { error: { type: "rate_limit_error", message: "Error" } },
};
assert.deepEqual(classifyProviderFailure({ name: "AI_RetryError", lastError: ambiguous }), {
  kind: "unknown",
  diagnostic: "ambiguous-rate-limit",
});
assert.equal(classifyProviderFailure(new NativeRuntimeError("configuration")).kind, "unknown");
assert.equal(
  classifyProviderFailure(new HostProviderFailure("version-unsupported")).kind,
  "version"
);
assert.equal(classifyProviderFailure(new DOMException("FAKE_SECRET", "AbortError")).kind, "cancel");
const cyclic: { cause?: unknown } = {};
cyclic.cause = cyclic;
assert.equal(classifyProviderFailure(cyclic).kind, "unknown");
assert.equal(
  classifyProviderFailure(
    Object.defineProperty({}, "cause", {
      get: () => {
        throw new Error("FAKE_SECRET");
      },
    })
  ).kind,
  "unknown"
);
assert.equal(JSON.stringify(classifyProviderFailure(ambiguous)).includes("FAKE_SECRET"), false);
console.log(
  "Provider failure smoke passed: ambiguous429, native evidence, cancellation, cycles, hostile getter, fixed diagnostics"
);
