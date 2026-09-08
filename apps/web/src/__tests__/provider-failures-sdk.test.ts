import { describe, expect, it } from "vitest";
import { APICallError, RetryError } from "ai";
import { classifyProviderFailure } from "@mythxengine/agents/provider-failures";

const api = (statusCode: number, data?: unknown) =>
  new APICallError({
    message: "FAKE_SECRET",
    url: "https://invalid.example/FAKE_SECRET",
    requestBodyValues: { prompt: "FAKE_SECRET" },
    statusCode,
    data,
  });

describe("installed AI SDK error instances through the isolated package export", () => {
  it("preserves an ambiguous final 429 even though the SDK marks it retryable", () => {
    const error = api(429, {
      type: "error",
      error: { type: "rate_limit_error", message: "Error" },
    });
    expect(error.isRetryable).toBe(true);
    const retry = new RetryError({
      message: "FAKE_SECRET",
      reason: "maxRetriesExceeded",
      errors: [api(401), error],
    });
    expect(
      classifyProviderFailure(
        new RetryError({ message: "FAKE_SECRET", reason: "maxRetriesExceeded", errors: [retry] })
      )
    ).toEqual({ kind: "unknown", diagnostic: "ambiguous-rate-limit" });
  });
  it("recognizes structured quota, auth and abort evidence without SDK object leakage", () => {
    expect(classifyProviderFailure(api(429, { error: { code: "insufficient_quota" } })).kind).toBe(
      "confirmed-quota"
    );
    expect(classifyProviderFailure(api(401)).kind).toBe("auth");
    expect(
      classifyProviderFailure(
        new RetryError({ message: "FAKE_SECRET", reason: "abort", errors: [api(401)] })
      ).kind
    ).toBe("cancel");
  });
});
