import { describe, expect, it } from "vitest";
import { isFrameNarrationDeltaPayload } from "../stream-events";

describe("isFrameNarrationDeltaPayload", () => {
  it("accepts a delta correlated by requestId and turnToken", () => {
    expect(
      isFrameNarrationDeltaPayload({ requestId: "req-1", turnToken: "tok-1", delta: "The" })
    ).toBe(true);
  });

  it("rejects a payload missing requestId", () => {
    expect(isFrameNarrationDeltaPayload({ turnToken: "tok-1", delta: "The" })).toBe(false);
  });

  it("rejects a non-string requestId", () => {
    expect(isFrameNarrationDeltaPayload({ requestId: 7, turnToken: "tok-1", delta: "The" })).toBe(
      false
    );
  });
});
