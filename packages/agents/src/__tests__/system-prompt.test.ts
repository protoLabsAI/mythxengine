/**
 * Tests for system-prompt assembly.
 *
 * The full prompt depends on @mythxengine/prompts loading templates via
 * Langfuse fallback to local files; those tests live elsewhere. Here we
 * exercise the inline-rendered sections that have no template dep:
 * the priorActs "Previously" block and detectGamePhase.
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

describe("buildSystemPrompt — priorActs Previously block", () => {
  const baseOptions = {
    sessionId: "test-session",
    worldPackId: "test-pack",
    phase: "gameplay" as const,
  };

  it("omits the Previously section when priorActs is empty", async () => {
    const prompt = await buildSystemPrompt({ ...baseOptions, priorActs: [] });
    expect(prompt).not.toContain("## Previously");
  });

  it("omits the Previously section when priorActs is undefined", async () => {
    const prompt = await buildSystemPrompt(baseOptions);
    expect(prompt).not.toContain("## Previously");
  });

  it("omits acts whose summaryStatus is not complete", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      priorActs: [
        { actNumber: 1, title: "Pending", summary: "should not appear", summaryStatus: "pending" },
        { actNumber: 2, title: "Failed", summary: "should not appear", summaryStatus: "failed" },
        { actNumber: 3, title: "None", summary: "should not appear", summaryStatus: "none" },
      ],
    });
    expect(prompt).not.toContain("## Previously");
    expect(prompt).not.toContain("should not appear");
  });

  it("renders complete acts with title, summary, and key events", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      priorActs: [
        {
          actNumber: 1,
          title: "The Tavern Brawl",
          summary: "The party intervened in a dispute at the Salt-Knot tavern.",
          keyEvents: [
            "Marco took 4 damage from a thrown bottle",
            "Roz earned a debt from the dockworkers",
          ],
          summaryStatus: "complete",
        },
      ],
    });
    expect(prompt).toContain("## Previously");
    expect(prompt).toContain("**Act 1: The Tavern Brawl**");
    expect(prompt).toContain("The party intervened in a dispute at the Salt-Knot tavern.");
    expect(prompt).toContain("- Marco took 4 damage from a thrown bottle");
    expect(prompt).toContain("- Roz earned a debt from the dockworkers");
  });

  it("falls back to numbered heading when title is missing", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      priorActs: [
        {
          actNumber: 2,
          summary: "Untitled act content.",
          summaryStatus: "complete",
        },
      ],
    });
    expect(prompt).toContain("**Act 2**");
    expect(prompt).not.toContain("**Act 2:");
  });

  it("renders multiple acts in order", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      priorActs: [
        { actNumber: 1, title: "Opening", summary: "Act one prose.", summaryStatus: "complete" },
        { actNumber: 2, title: "Rising", summary: "Act two prose.", summaryStatus: "complete" },
        { actNumber: 3, title: "Climax", summary: "Act three prose.", summaryStatus: "complete" },
      ],
    });
    const idx1 = prompt.indexOf("**Act 1: Opening**");
    const idx2 = prompt.indexOf("**Act 2: Rising**");
    const idx3 = prompt.indexOf("**Act 3: Climax**");
    expect(idx1).toBeGreaterThan(0);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
  });

  it("skips acts with neither summary nor title", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      priorActs: [
        { actNumber: 1, summaryStatus: "complete" },
        { actNumber: 2, title: "Has Title", summary: "Has summary.", summaryStatus: "complete" },
      ],
    });
    expect(prompt).toContain("**Act 2: Has Title**");
    expect(prompt).not.toContain("**Act 1**");
  });
});
