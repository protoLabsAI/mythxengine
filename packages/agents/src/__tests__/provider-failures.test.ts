import { describe, expect, it, vi } from "vitest";
import {
  classifyProviderFailure,
  HostProviderFailure,
  ProviderFailureSchema,
} from "../provider-failures.js";
import { NativeRuntimeError } from "../native/errors.js";

const secret = "FAKE_TOKEN=/private/profile?prompt=PRIVATE_STORY";
const api = (statusCode?: number, fields: Record<string, unknown> = {}) => ({
  name: "AI_APICallError",
  statusCode,
  message: secret,
  url: secret,
  requestBodyValues: { prompt: secret },
  ...fields,
});
const retry = (lastError: unknown, errors: unknown[] = [lastError]) => ({
  name: "AI_RetryError",
  reason: "maxRetriesExceeded",
  message: secret,
  lastError,
  errors,
});

describe("provider evidence classification", () => {
  it.each([undefined, "Error", "rate_limit_error", "too many requests", secret])(
    "keeps ambiguous 429 unknown regardless of message (case %#)",
    (message) => {
      const input = api(429, {
        message,
        isRetryable: true,
        responseHeaders: { "retry-after": "30", "request-id": secret },
        data: { type: "error", error: { type: "rate_limit_error", message } },
      });
      expect(classifyProviderFailure(retry(retry(input)))).toEqual({
        kind: "unknown",
        diagnostic: "ambiguous-rate-limit",
      });
    }
  );
  it("uses the final attempt rather than an earlier auth/quota error", () => {
    const final = api(429);
    expect(
      classifyProviderFailure(
        retry(final, [
          api(401),
          api(429, { data: { error: { code: "insufficient_quota" } } }),
          final,
        ])
      )
    ).toEqual({ kind: "unknown", diagnostic: "ambiguous-rate-limit" });
  });
  it("uses the last errors[] entry when lastError is absent, without scanning earlier attempts", () => {
    const errors = [api(401), api(429)];
    Object.defineProperty(errors, "0", {
      get: () => {
        throw new Error(secret);
      },
    });
    expect(classifyProviderFailure({ name: "AI_RetryError", errors })).toEqual({
      kind: "unknown",
      diagnostic: "ambiguous-rate-limit",
    });
  });
  it("recognizes retry cancellation and ignores an older provider error", () => {
    expect(classifyProviderFailure({ ...retry(api(401)), reason: "abort" })).toEqual({
      kind: "cancel",
      diagnostic: "cancelled",
    });
  });
  it.each([
    [api(401), "auth", "auth-required"],
    [api(400, { data: { error: { code: "invalid_api_key" } } }), "auth", "auth-required"],
    [api(400, { data: { error: { type: "authentication_error" } } }), "auth", "auth-required"],
    [api(404, { data: { error: { code: "model_not_found" } } }), "model", "model-unavailable"],
    [
      api(429, { data: { error: { code: "insufficient_quota" } } }),
      "confirmed-quota",
      "quota-confirmed",
    ],
    [
      api(429, {
        responseBody: JSON.stringify({ error: { type: "insufficient_quota", message: secret } }),
      }),
      "confirmed-quota",
      "quota-confirmed",
    ],
    [
      api(429, {
        responseHeaders: {
          "anthropic-ratelimit-requests-remaining": "0",
          "anthropic-ratelimit-requests-reset": "2026-09-08T12:34:56Z",
        },
      }),
      "confirmed-quota",
      "quota-confirmed",
    ],
    [
      api(429, {
        responseHeaders: {
          "anthropic-ratelimit-tokens-remaining": "0",
          "anthropic-ratelimit-tokens-reset": "2026-09-08T12:34:56.789Z",
        },
      }),
      "confirmed-quota",
      "quota-confirmed",
    ],
  ])("recognizes explicit provider evidence (case %#)", (input, kind, diagnostic) => {
    expect(classifyProviderFailure(input)).toEqual({ kind, diagnostic });
  });
  it.each([
    { "retry-after": "30" },
    { "anthropic-ratelimit-requests-remaining": "0" },
    { "anthropic-ratelimit-requests-remaining": "0", "anthropic-ratelimit-requests-reset": secret },
    {
      "anthropic-ratelimit-requests-remaining": "1",
      "anthropic-ratelimit-requests-reset": "2026-09-08T12:34:56Z",
    },
    {
      "anthropic-ratelimit-requests-remaining": "0",
      "anthropic-ratelimit-requests-reset": "2026-99-99T12:34:56Z",
    },
  ])("does not infer quota from incomplete/malformed metadata (case %#)", (responseHeaders) => {
    expect(classifyProviderFailure(api(429, { responseHeaders })).kind).toBe("unknown");
  });
  it.each(["2026-02-30T12:34:56Z", "2026-02-29T12:34:56Z", "2026-09-08T24:00:00Z"])(
    "rejects normalized impossible reset timestamp %s",
    (reset) => {
      expect(
        classifyProviderFailure(
          api(429, {
            responseHeaders: {
              "anthropic-ratelimit-requests-remaining": "0",
              "anthropic-ratelimit-requests-reset": reset,
            },
          })
        )
      ).toEqual({ kind: "unknown", diagnostic: "ambiguous-rate-limit" });
    }
  );
  it.each([400, 403, 404, 408, 409, 500, 503])(
    "does not infer a cause from generic HTTP %s",
    (status) => {
      expect(
        classifyProviderFailure(
          api(status, {
            message: "model not found; authentication; unsupported version",
            cause: { code: "ENOTFOUND" },
          })
        )
      ).toEqual({ kind: "unknown", diagnostic: "unclassified-failure" });
    }
  );
  it.each([
    ["AI_LoadAPIKeyError", "auth"],
    ["AI_NoSuchModelError", "model"],
    ["AI_UnsupportedModelVersionError", "version"],
    ["AI_UnsupportedFunctionalityError", "capability"],
    ["AI_JSONParseError", "protocol"],
    ["AI_InvalidResponseDataError", "protocol"],
    ["AI_TypeValidationError", "protocol"],
  ])("recognizes SDK class %s without echoing diagnostics", (name, kind) => {
    expect(classifyProviderFailure({ name, message: secret }).kind).toBe(kind);
  });
  it.each([
    ["configuration", "unknown", "native-configuration"],
    ["aborted", "cancel", "cancelled"],
    ["timeout", "unknown", "native-timeout"],
    ["output_limit", "unknown", "native-output-limit"],
    ["protocol", "protocol", "invalid-protocol"],
    ["process", "unknown", "native-process"],
    ["provider", "unknown", "native-provider"],
    ["incomplete", "protocol", "incomplete-response"],
  ] as const)("maps native %s without inventing provider evidence", (code, kind, diagnostic) => {
    const error = new NativeRuntimeError(code);
    error.message = secret;
    expect(classifyProviderFailure(new Error(secret, { cause: error }))).toEqual({
      kind,
      diagnostic,
    });
  });
  it.each([
    "auth-required",
    "model-unavailable",
    "version-unsupported",
    "capability-unavailable",
    "quota-confirmed",
  ] as const)("accepts explicit host evidence %s", (diagnostic) => {
    expect(classifyProviderFailure(new HostProviderFailure(diagnostic)).diagnostic).toBe(
      diagnostic
    );
  });
  it.each([
    "ECONNREFUSED",
    "ECONNRESET",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ETIMEDOUT",
    "UND_ERR_CONNECT_TIMEOUT",
  ])("recognizes transport cause %s", (code) => {
    const error = new TypeError(secret, { cause: Object.assign(new Error(secret), { code }) });
    expect(classifyProviderFailure(retry(api(undefined, { cause: error })))).toEqual({
      kind: "network",
      diagnostic: "network-failure",
    });
  });
  it("does not classify a generic fetch-failed message as network evidence", () => {
    expect(classifyProviderFailure(new TypeError("fetch failed")).kind).toBe("unknown");
  });
  it("recognizes actual AbortError DOMExceptions without reading overridden getters", () => {
    const error = new DOMException(secret, "AbortError");
    Object.defineProperty(error, "name", {
      get: () => {
        throw new Error(secret);
      },
    });
    expect(classifyProviderFailure(error)).toEqual({ kind: "cancel", diagnostic: "cancelled" });
  });
});

describe("safe bounded diagnostics", () => {
  it.each([undefined, null, "Error", secret, 429, false, {}, new Error(secret)])(
    "handles arbitrary thrown values (case %#)",
    (input) => {
      expect(classifyProviderFailure(input)).toEqual({
        kind: "unknown",
        diagnostic: "unclassified-failure",
      });
    }
  );
  it("stops cyclic and excessive cause/retry chains", () => {
    const cycle: { cause?: unknown } = {};
    cycle.cause = cycle;
    expect(classifyProviderFailure(cycle).kind).toBe("unknown");
    const repeated = retry(undefined);
    repeated.lastError = repeated;
    expect(classifyProviderFailure(repeated).kind).toBe("unknown");
    let deep: unknown = api(401);
    for (let index = 0; index < 20; index++) deep = { cause: deep };
    expect(classifyProviderFailure(deep).kind).toBe("unknown");
  });
  it("never invokes arbitrary getters or toJSON/toString", () => {
    const touched = vi.fn(() => {
      throw new Error(secret);
    });
    const input = { toJSON: touched, toString: touched };
    for (const key of ["name", "cause", "code", "lastError", "responseBody"])
      Object.defineProperty(input, key, { get: touched });
    expect(classifyProviderFailure(input).kind).toBe("unknown");
    expect(touched).not.toHaveBeenCalled();
    const payload = api(429, {
      data: { error: Object.defineProperty({}, "code", { get: touched }) },
    });
    expect(classifyProviderFailure(payload).kind).toBe("unknown");
    expect(touched).not.toHaveBeenCalled();
  });
  it("contains throwing and revoked proxy inspection", () => {
    const throwing = new Proxy(
      {},
      {
        getOwnPropertyDescriptor: () => {
          throw new Error(secret);
        },
        getPrototypeOf: () => {
          throw new Error(secret);
        },
      }
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    for (const value of [throwing, revoked.proxy])
      expect(classifyProviderFailure(value).kind).toBe("unknown");
    expect(
      classifyProviderFailure({ name: "HostProviderFailure", diagnostic: revoked.proxy }).kind
    ).toBe("unknown");
  });
  it("ignores malformed or oversized body fallback and prototype fields", () => {
    for (const responseBody of [
      "not JSON",
      " ".repeat(65_537) + JSON.stringify({ error: { code: "insufficient_quota" } }),
      secret,
    ])
      expect(classifyProviderFailure(api(429, { responseBody })).kind).toBe("unknown");
    const inherited = Object.create({ error: { code: "insufficient_quota" } }) as object;
    expect(classifyProviderFailure(api(429, { data: inherited })).kind).toBe("unknown");
  });
  it("returns fresh fixed fields only; no raw request/header/body/cause or retry instruction can escape", () => {
    const input = retry(
      api(429, {
        responseBody: secret,
        responseHeaders: { authorization: secret, "retry-after": secret },
        cause: { secret },
        stack: secret,
        token: secret,
      })
    );
    const output = classifyProviderFailure(input);
    expect(JSON.stringify(output)).toBe('{"kind":"unknown","diagnostic":"ambiguous-rate-limit"}');
    expect(Object.keys(output)).toEqual(["kind", "diagnostic"]);
    expect(ProviderFailureSchema.safeParse(output).success).toBe(true);
    expect(classifyProviderFailure(input)).not.toBe(output);
    expect(ProviderFailureSchema.safeParse({ ...output, message: secret }).success).toBe(false);
    expect(
      ProviderFailureSchema.safeParse({
        kind: "confirmed-quota",
        diagnostic: "ambiguous-rate-limit",
      }).success
    ).toBe(false);
  });
});
