/**
 * Every route into play goes through sessionPlayHref. Three link sites once
 * hardcoded a different surface, which was invisible until someone played.
 */

import { describe, expect, it } from "vitest";
import { sessionPlayHref } from "../flags";

describe("sessionPlayHref", () => {
  it("routes into the frame loop", () => {
    expect(sessionPlayHref("abc-123")).toBe("/frame/abc-123");
  });
});
