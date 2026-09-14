import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createStandaloneImageGenSessionId,
  isStandaloneImageGenSessionId,
} from "../imagegen-session";

afterEach(() => vi.restoreAllMocks());

describe("standalone image generation session IDs", () => {
  it("creates a constrained unguessable virtual session ID", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000042");
    const sessionId = createStandaloneImageGenSessionId();
    expect(sessionId).toBe("imagegen-00000000-0000-4000-8000-000000000042");
    expect(isStandaloneImageGenSessionId(sessionId)).toBe(true);
  });

  it.each([
    "imagegen-1726272000000",
    "imagegen-not-a-uuid",
    "00000000-0000-4000-8000-000000000042",
    "imagegen-00000000-0000-1000-8000-000000000042",
  ])("rejects unsafe or legacy virtual ID %s", (sessionId) => {
    expect(isStandaloneImageGenSessionId(sessionId)).toBe(false);
  });
});
