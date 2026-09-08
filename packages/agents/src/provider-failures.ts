/** Pure diagnostics only: no configuration, I/O, logging, retry or fallback policy. */
import { z } from "zod";

const kinds = {
  "auth-required": "auth",
  "model-unavailable": "model",
  "version-unsupported": "version",
  "capability-unavailable": "capability",
  "quota-confirmed": "confirmed-quota",
  "invalid-protocol": "protocol",
  "incomplete-response": "protocol",
  "network-failure": "network",
  cancelled: "cancel",
  "ambiguous-rate-limit": "unknown",
  "native-configuration": "unknown",
  "native-timeout": "unknown",
  "native-output-limit": "unknown",
  "native-process": "unknown",
  "native-provider": "unknown",
  "unclassified-failure": "unknown",
} as const;
export type ProviderFailureDiagnostic = keyof typeof kinds;
export type ProviderFailure = {
  [D in ProviderFailureDiagnostic]: { kind: (typeof kinds)[D]; diagnostic: D };
}[ProviderFailureDiagnostic];

export const ProviderFailureSchema = z
  .object({
    kind: z.enum([
      "auth",
      "model",
      "version",
      "capability",
      "protocol",
      "confirmed-quota",
      "network",
      "cancel",
      "unknown",
    ]),
    diagnostic: z.enum([
      "auth-required",
      "model-unavailable",
      "version-unsupported",
      "capability-unavailable",
      "quota-confirmed",
      "invalid-protocol",
      "incomplete-response",
      "network-failure",
      "cancelled",
      "ambiguous-rate-limit",
      "native-configuration",
      "native-timeout",
      "native-output-limit",
      "native-process",
      "native-provider",
      "unclassified-failure",
    ]),
  })
  .strict()
  .refine((value) => kinds[value.diagnostic] === value.kind, "Diagnostic and kind must agree");

const HostDiagnosticSchema = z.enum([
  "auth-required",
  "model-unavailable",
  "version-unsupported",
  "capability-unavailable",
  "quota-confirmed",
]);

/**
 * Host adapters use this only after a validated probe/response establishes the
 * fact. Never construct from browser input, arbitrary prose or an HTTP status
 * guess. Generic native configuration errors do not establish these facts.
 */
export class HostProviderFailure extends Error {
  readonly diagnostic: z.infer<typeof HostDiagnosticSchema>;
  constructor(diagnostic: z.infer<typeof HostDiagnosticSchema>) {
    super("Provider check failed");
    this.name = "HostProviderFailure";
    const parsed = HostDiagnosticSchema.safeParse(diagnostic);
    if (!parsed.success) throw new Error("Invalid host provider diagnostic");
    this.diagnostic = parsed.data;
  }
}

function diagnostic<D extends ProviderFailureDiagnostic>(
  code: D
): { kind: (typeof kinds)[D]; diagnostic: D } {
  return { kind: kinds[code], diagnostic: code };
}

/** Data properties only: never invoke arbitrary getters, toJSON or toString. */
function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  } catch {
    return undefined;
  }
}

function errorName(value: unknown): unknown {
  // Built-in DOMException names are accessor-backed. Call the built-in getter
  // directly, without evaluating an overridden getter on the thrown object.
  try {
    const getName = Object.getOwnPropertyDescriptor(DOMException.prototype, "name")?.get;
    if (getName) {
      const name: unknown = getName.call(value);
      if (name === "AbortError") return name;
    }
  } catch {
    /* Not a branded DOMException (or unavailable in this runtime). */
  }
  let current = value;
  for (let depth = 0; depth < 4 && typeof current === "object" && current !== null; depth++) {
    const name = field(current, "name");
    if (typeof name === "string") return name;
    try {
      current = Object.getPrototypeOf(current);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const networkCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

function providerError(value: unknown): unknown {
  const data = field(value, "data");
  const parsedError = field(data, "error");
  if (typeof parsedError === "object" && parsedError !== null) return parsedError;
  const body = field(value, "responseBody");
  if (typeof body !== "string" || body.length > 65_536) return undefined;
  try {
    return field(JSON.parse(body) as unknown, "error");
  } catch {
    return undefined;
  }
}

function exhaustedLimit(value: unknown): boolean {
  // AI SDK response headers are normalized to lowercase by Headers.forEach.
  // A retry-after hint alone does not distinguish quota from compatibility.
  const headers = field(value, "responseHeaders");
  for (const resource of ["requests", "tokens"]) {
    const remaining = field(headers, `anthropic-ratelimit-${resource}-remaining`);
    const reset = field(headers, `anthropic-ratelimit-${resource}-reset`);
    if (
      remaining === "0" &&
      typeof reset === "string" &&
      reset.length <= 64 &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(reset) &&
      Number.isFinite(Date.parse(reset)) &&
      // Date.parse normalizes impossible dates (for example February 30)
      // and 24:00 into another day. Only exact calendar evidence qualifies.
      new Date(reset).toISOString().slice(0, 19) === reset.slice(0, 19)
    ) {
      return true;
    }
  }
  return false;
}

function apiFailure(value: unknown): ProviderFailure | undefined {
  const status = field(value, "statusCode");
  const details = providerError(value);
  const code = field(details, "code");
  const type = field(details, "type");
  // Status and validated structured diagnostics, not message substrings.
  if (status === 401 || code === "invalid_api_key" || type === "authentication_error")
    return diagnostic("auth-required");
  if (code === "model_not_found") return diagnostic("model-unavailable");
  if (status === 429) {
    if (code === "insufficient_quota" || type === "insufficient_quota" || exhaustedLimit(value))
      return diagnostic("quota-confirmed");
    return diagnostic("ambiguous-rate-limit");
  }
  // Generic 400/403/404, server errors, retryability and prose do not identify a
  // model, capability, version, quota or network failure. A received HTTP error
  // takes precedence over an unrelated/stale cause.
  if (typeof status === "number") return diagnostic("unclassified-failure");
  return undefined;
}

/**
 * Classify a caught host error, never an authorization decision. Traversal is
 * bounded to 16 nodes and follows only the final retry attempt or cause; earlier
 * attempts cannot turn a final ambiguous 429 into a confirmed diagnosis.
 * Output contains only fixed allowlisted values. No raw message/body/header,
 * request ID, reset time, stack, URL, prompt, token or error object is returned.
 */
export function classifyProviderFailure(error: unknown): ProviderFailure {
  const seen = new Set<unknown>();
  let current = error;
  for (let depth = 0; depth < 16 && current !== undefined && current !== null; depth++) {
    if (seen.has(current)) break;
    seen.add(current);
    const name = errorName(current);
    if (name === "AI_RetryError") {
      if (field(current, "reason") === "abort") return diagnostic("cancelled");
      let last = field(current, "lastError");
      if (last === undefined) {
        const errors = field(current, "errors");
        const length = field(errors, "length");
        if (typeof length === "number" && Number.isSafeInteger(length) && length > 0)
          last = field(errors, String(length - 1));
      }
      current = last;
      continue;
    }
    if (name === "AbortError") return diagnostic("cancelled");
    if (name === "AI_LoadAPIKeyError") return diagnostic("auth-required");
    if (name === "AI_NoSuchModelError") return diagnostic("model-unavailable");
    if (name === "AI_UnsupportedModelVersionError") return diagnostic("version-unsupported");
    if (name === "AI_UnsupportedFunctionalityError") return diagnostic("capability-unavailable");
    if (
      name === "AI_JSONParseError" ||
      name === "AI_InvalidResponseDataError" ||
      name === "AI_TypeValidationError"
    )
      return diagnostic("invalid-protocol");
    if (name === "HostProviderFailure") {
      const supplied = field(current, "diagnostic");
      if (typeof supplied !== "string") return diagnostic("unclassified-failure");
      const parsed = HostDiagnosticSchema.safeParse(supplied);
      if (parsed.success) {
        switch (parsed.data) {
          case "auth-required":
            return diagnostic("auth-required");
          case "model-unavailable":
            return diagnostic("model-unavailable");
          case "version-unsupported":
            return diagnostic("version-unsupported");
          case "capability-unavailable":
            return diagnostic("capability-unavailable");
          case "quota-confirmed":
            return diagnostic("quota-confirmed");
        }
      }
      return diagnostic("unclassified-failure");
    }
    if (name === "NativeRuntimeError") {
      switch (field(current, "code")) {
        case "aborted":
          return diagnostic("cancelled");
        case "protocol":
          return diagnostic("invalid-protocol");
        case "incomplete":
          return diagnostic("incomplete-response");
        case "configuration":
          return diagnostic("native-configuration");
        case "timeout":
          return diagnostic("native-timeout");
        case "output_limit":
          return diagnostic("native-output-limit");
        case "process":
          return diagnostic("native-process");
        case "provider":
          return diagnostic("native-provider");
        default:
          return diagnostic("unclassified-failure");
      }
    }
    if (name === "AI_APICallError") {
      const classified = apiFailure(current);
      if (classified) return classified;
    }
    const code = field(current, "code");
    if (typeof code === "string" && networkCodes.has(code)) return diagnostic("network-failure");
    current = field(current, "cause");
  }
  return diagnostic("unclassified-failure");
}
