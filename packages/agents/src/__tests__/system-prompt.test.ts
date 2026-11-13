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

  it("names the frame turns a frame-play page summarizes", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      storyPages: [
        {
          pageNumber: 4,
          actNumber: 2,
          title: "The Bell Tower",
          text: "Page prose.",
          frameTurns: { first: 17, last: 24 },
        },
        { pageNumber: 5, actNumber: 2, text: "One beat.", frameTurns: { first: 25, last: 25 } },
      ],
    });
    expect(prompt).toContain("**Page 4 — The Bell Tower** (Act 2, turns 17–24)");
    expect(prompt).toContain("**Page 5** (Act 2, turn 25)");
  });

  it("tells the GM the session snapshot outranks a page", async () => {
    const prompt = await buildSystemPrompt({
      ...baseOptions,
      storyPages: [{ pageNumber: 1, actNumber: 1, text: "Marco is badly hurt." }],
    });
    const history = prompt.slice(prompt.indexOf("## Story so far"));
    expect(history).toContain("narrative recall, not game state");
    expect(history).toContain("the snapshot is authoritative");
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

describe("buildSystemPrompt — Frame GM base", () => {
  const base = { sessionId: "s1", worldPackId: "pack", phase: "gameplay" as const };

  it("builds the gameplay slab on the purpose-built Frame GM prompt", async () => {
    const prompt = await buildSystemPrompt(base);

    // The frame loop is the only play surface, so the slab always runs
    // on frame/gm.md (#863 §3.5 / §10.5): the GM narrates the beat
    // itself, directly.
    expect(prompt).toContain("# RPG Frame Game Master");
    expect(prompt).toContain("2–5 sentences of second-person, present-tense prose");

    // Template variables compiled, not left raw.
    expect(prompt).not.toContain("{{SESSION_ID}}");
    expect(prompt).not.toContain("{{WORLD_PACK_ID}}");
    expect(prompt).toContain("Current session: s1");
    expect(prompt).toContain("World pack: pack");
  });

  it("carries no chat-era orchestration doctrine", async () => {
    const prompt = await buildSystemPrompt(base);

    // system.md's orchestration mode, phase-gameplay.md's pure-split
    // rules, the persona picker, and the countermanding override that
    // used to paper over them are all deleted — the slab never mentions
    // a dispatch tool the executor doesn't surface
    // (docs/frame-loop-audit.md §3 traced blank turns to exactly that
    // contradiction).
    expect(prompt).not.toContain("# RPG Game Master System Prompt");
    expect(prompt).not.toContain("# Phase: Active Gameplay");
    expect(prompt).not.toContain("dispatch_subagent");
    expect(prompt).not.toContain("You emit tool calls only");
    expect(prompt).not.toContain("No direct prose.");
    expect(prompt).not.toContain("Picking a persona");
    expect(prompt).not.toContain("Narration mode: DIRECT");
  });

  it("keeps the shared gameplay sections around the Frame GM base", async () => {
    const prompt = await buildSystemPrompt({
      ...base,
      tone: "dark",
      humanPlayers: [{ playerId: "p1", name: "KJ", characterName: "Roz", characterId: "c1" }],
    });

    // Tone guidance, the load_skill index, and the party roster are
    // transport-agnostic and still ride along with the frame base.
    expect(prompt).toContain("# Tone Guidance: dark");
    expect(prompt).toContain("## Available skills (load on demand)");
    expect(prompt).toContain("## Party Roster");
    expect(prompt).toContain("Roz");
  });

  it("still layers the session-selection phase prompt", async () => {
    const prompt = await buildSystemPrompt({
      sessionId: "s1",
      phase: "session-selection",
    });

    expect(prompt).toContain("# Phase: Session Selection");
    // The gameplay-only skills index stays out of non-gameplay phases.
    expect(prompt).not.toContain("## Available skills (load on demand)");
  });
});
