/**
 * The frame loop is the play surface. Two ways it stopped being that:
 *
 *  1. It defaulted OFF and nothing — not CI, not any .env, not the desktop
 *     build — ever set the variable, so every production build shipped the
 *     legacy chat view.
 *  2. Three link sites hardcoded `/solo/`, so Continue from the dashboard
 *     and the lobby handoff went to chat even with the flag on.
 *
 * Both are cheap to reintroduce and invisible until someone plays, which
 * is what these pin.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

async function loadFlags(value?: string) {
  vi.resetModules();
  if (value === undefined) vi.stubEnv("NEXT_PUBLIC_FEATURE_FRAME_LOOP", "");
  else vi.stubEnv("NEXT_PUBLIC_FEATURE_FRAME_LOOP", value);
  return import("../flags");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("frameLoop flag", () => {
  it("is on when nothing sets the variable", async () => {
    const { flags } = await loadFlags();
    expect(flags.frameLoop).toBe(true);
  });

  it("is off only when explicitly disabled", async () => {
    const { flags } = await loadFlags("false");
    expect(flags.frameLoop).toBe(false);
  });

  it("stays on for any other value", async () => {
    const { flags } = await loadFlags("true");
    expect(flags.frameLoop).toBe(true);
  });
});

describe("sessionPlayHref", () => {
  it("routes into the frame loop by default", async () => {
    const { sessionPlayHref } = await loadFlags();
    expect(sessionPlayHref("abc-123")).toBe("/frame/abc-123");
  });

  it("falls back to the legacy chat surface when disabled", async () => {
    const { sessionPlayHref } = await loadFlags("false");
    expect(sessionPlayHref("abc-123")).toBe("/solo/abc-123");
  });
});
