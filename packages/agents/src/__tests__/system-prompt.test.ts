/**
 * Tests for system-prompt assembly.
 *
 * The full prompt depends on @mythxengine/prompts loading templates via
 * Langfuse fallback to local files; those tests live elsewhere. Here we
 * exercise the inline-rendered sections that have no template dep:
 * the storyPages "Story so far" block and detectGamePhase.
 */

import { describe, it, expect } from "vitest";
import { buildSystemPrompt, detectGamePhase } from "../system-prompt.js";

describe("detectGamePhase", () => {
  it("returns session-selection for null session", () => {
    expect(detectGamePhase(null)).toBe("session-selection");
    expect(detectGamePhase(null, "world-pack-1")).toBe("session-selection");
  });

  it("returns world-creation when session exists but no world pack", () => {
    expect(detectGamePhase({ characters: {} })).toBe("world-creation");
    expect(detectGamePhase({ characters: { c1: {} } })).toBe("world-creation");
  });

  it("returns gameplay when session and world pack both exist", () => {
    expect(detectGamePhase({ characters: {} }, "world-pack-1")).toBe("gameplay");
    expect(detectGamePhase({ characters: { c1: {} } }, "world-pack-1")).toBe("gameplay");
  });
});

describe("buildSystemPrompt — storyPages Story so far block", () => {
  const baseOptions = {
    sessionId: "test-session",
    worldPackId: "test-pack",
    phase: "gameplay" as const,
  };

  it("omits the Story so far section when storyPages is empty", async () => {
    const prompt = await buildSystemPrompt({ ...baseOptions, storyPages: [] });
    expect(prompt).not.toContain("## Story so far");
  });

  it("omits the Story so far section when storyPages is undefined", async () => {
    const prompt = await buildSystemPrompt(baseOptions);
    expect(prompt).not.toContain("## Story so far");
  });

  it("renders pages with title, text, and key events", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      storyPages: [
        {
          pageNumber: 1,
          actNumber: 1,
          title: "The Tavern Brawl",
          text: "The party intervened in a dispute at the Salt-Knot tavern.",
          keyEvents: [
            "Marco took 4 damage from a thrown bottle",
            "Roz earned a debt from the dockworkers",
          ],
        },
      ],
    });
    expect(prompt).toContain("## Story so far");
    expect(prompt).toContain("**Page 1 — The Tavern Brawl** (Act 1)");
    expect(prompt).toContain("The party intervened in a dispute at the Salt-Knot tavern.");
    expect(prompt).toContain("- Marco took 4 damage from a thrown bottle");
    expect(prompt).toContain("- Roz earned a debt from the dockworkers");
  });

  it("falls back to numbered heading when title is missing", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      storyPages: [
        {
          pageNumber: 2,
          actNumber: 1,
          text: "Untitled page content.",
        },
      ],
    });
    expect(prompt).toContain("**Page 2** (Act 1)");
    expect(prompt).not.toContain("**Page 2 —");
  });

  it("renders multiple pages in order", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      storyPages: [
        { pageNumber: 1, actNumber: 1, title: "Opening", text: "Page one prose." },
        { pageNumber: 2, actNumber: 1, title: "Rising", text: "Page two prose." },
        { pageNumber: 3, actNumber: 2, title: "Climax", text: "Page three prose." },
      ],
    });
    const idx1 = prompt.indexOf("**Page 1 — Opening** (Act 1)");
    const idx2 = prompt.indexOf("**Page 2 — Rising** (Act 1)");
    const idx3 = prompt.indexOf("**Page 3 — Climax** (Act 2)");
    expect(idx1).toBeGreaterThan(0);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
  });
});
