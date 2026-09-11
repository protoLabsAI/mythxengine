/**
 * Tests for the shared GM-turn prompt inputs.
 *
 * These derivations lived inline in /api/chat and were untestable there —
 * reaching them meant standing up a whole request. Extracting them so both
 * play paths share one copy is what makes them testable at all, and the
 * behaviour they encode (who counts as a player, what loyalty means,
 * whether a missing act system is fatal) is exactly what silently drifted
 * between the two transports.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const getActiveAct = vi.fn();
const listCompleteForSession = vi.fn();

vi.mock("../../../lib/sqlite-tool-context", () => ({
  getActManager: () => ({ getActiveAct }),
  getStoryPageManager: () => ({ listCompleteForSession }),
}));

const { buildGMTurnPromptInputs, describeCompanionBehavior, STORY_PAGE_PROMPT_LIMIT } =
  await import("../prompt-inputs");

beforeEach(() => {
  getActiveAct.mockReset().mockResolvedValue(undefined);
  listCompleteForSession.mockReset().mockResolvedValue([]);
});

describe("describeCompanionBehavior", () => {
  it("maps loyalty onto the four behaviour bands", () => {
    expect(describeCompanionBehavior(90, "neutral")).toContain("act loyally");
    expect(describeCompanionBehavior(60, "neutral")).toContain("voice concerns");
    expect(describeCompanionBehavior(30, "neutral")).toContain("self-interest");
    expect(describeCompanionBehavior(10, "neutral")).toContain("uncooperative");
  });

  it("reads the band boundaries inclusively", () => {
    expect(describeCompanionBehavior(75, "neutral")).toContain("act loyally");
    expect(describeCompanionBehavior(74, "neutral")).toContain("voice concerns");
    expect(describeCompanionBehavior(25, "neutral")).toContain("self-interest");
    expect(describeCompanionBehavior(24, "neutral")).toContain("uncooperative");
  });

  it("layers mood on top of loyalty rather than replacing it", () => {
    const angry = describeCompanionBehavior(90, "angry");
    expect(angry).toContain("act loyally");
    expect(angry).toContain("may snap or refuse");

    expect(describeCompanionBehavior(90, "frightened")).toContain("may hesitate or flee");
    expect(describeCompanionBehavior(90, "cheerful")).not.toContain("—");
  });
});

describe("buildGMTurnPromptInputs — roster", () => {
  const snapshot = {
    characters: {
      "char:pc": { name: "Marlowe Kane" },
      "char:kez": { name: "Kez" },
    },
    players: {
      p1: { id: "p1", name: "KJ", controlType: "human", characterId: "char:pc" },
      p2: {
        id: "p2",
        name: "Kez",
        controlType: "ai",
        characterId: "char:kez",
        aiPersona: { playstyle: "reckless" },
      },
      p3: { id: "p3", name: "Watcher", controlType: "human", role: "spectator" },
    },
  };

  it("splits humans from AI companions and resolves character names", async () => {
    const out = await buildGMTurnPromptInputs("s1", snapshot);

    expect(out.humanPlayers).toEqual([
      { playerId: "p1", name: "KJ", characterName: "Marlowe Kane", characterId: "char:pc" },
    ]);
    expect(out.aiCompanions).toEqual([
      { playerId: "p2", name: "Kez", characterName: "Kez", playstyle: "reckless" },
    ]);
  });

  it("excludes spectators, and anyone without a character", async () => {
    const out = await buildGMTurnPromptInputs("s1", snapshot);
    // p3 is a spectator AND characterless — must not reach the roster.
    expect(out.humanPlayers?.map((p) => p.playerId)).not.toContain("p3");
  });

  it("returns no roster when the session has no players", async () => {
    const out = await buildGMTurnPromptInputs("s1", { characters: {} });
    expect(out.humanPlayers).toBeUndefined();
    expect(out.aiCompanions).toBeUndefined();
    expect(out.companionStates).toBeUndefined();
  });
});

describe("buildGMTurnPromptInputs — companion state", () => {
  it("summarises only companions that have tracked state", async () => {
    const out = await buildGMTurnPromptInputs("s1", {
      characters: { "char:kez": { name: "Kez" }, "char:bram": { name: "Bram" } },
      players: {
        p1: {
          id: "p1",
          controlType: "ai",
          characterId: "char:kez",
          aiPersona: { playstyle: "reckless" },
          companionState: {
            loyalty: { toParty: 20 },
            opinions: { currentMood: "angry", grievances: ["left behind"] },
          },
        },
        // No companionState — present in the roster, absent from states.
        p2: { id: "p2", controlType: "ai", characterId: "char:bram" },
      },
    });

    expect(out.aiCompanions).toHaveLength(2);
    expect(out.companionStates).toHaveLength(1);

    const kez = out.companionStates![0];
    expect(kez).toMatchObject({
      characterName: "Kez",
      playstyle: "reckless",
      loyalty: 20,
      mood: "angry",
      grievances: ["left behind"],
    });
    expect(kez.behaviorHint).toContain("uncooperative");
    expect(kez.behaviorHint).toContain("may snap or refuse");
  });

  it("defaults loyalty to neutral-50 and mood to neutral when unset", async () => {
    const out = await buildGMTurnPromptInputs("s1", {
      characters: { "char:x": { name: "X" } },
      players: {
        p1: { id: "p1", controlType: "ai", characterId: "char:x", companionState: {} },
      },
    });

    expect(out.companionStates![0]).toMatchObject({ loyalty: 50, mood: "neutral" });
    expect(out.companionStates![0].behaviorHint).toContain("voice concerns");
  });
});

describe("buildGMTurnPromptInputs — acts, pages and pacing", () => {
  it("carries act count, story pages and pacing through", async () => {
    getActiveAct.mockResolvedValue({ messageCount: 12, actNumber: 3 });
    listCompleteForSession.mockResolvedValue([
      { pageNumber: 1, actNumber: 1, title: "The Dead Drop", text: "…", keyEvents: ["ledger"] },
    ]);

    const out = await buildGMTurnPromptInputs("s1", {
      pacingState: {
        currentPhase: "rising",
        tensionLevel: 4,
        perPlayerSpotlight: {},
        sceneBeatCount: 6,
      },
    });

    expect(out.actMessageCount).toBe(12);
    expect(out.activeActNumber).toBe(3);
    expect(out.storyPages).toHaveLength(1);
    expect(out.storyPages[0].title).toBe("The Dead Drop");
    expect(out.pacingState?.currentPhase).toBe("rising");
  });

  it("carries a frame page's turn range and bounds the pages to the newest", async () => {
    listCompleteForSession.mockResolvedValue(
      Array.from({ length: STORY_PAGE_PROMPT_LIMIT + 3 }, (_, i) => ({
        pageNumber: i + 1,
        actNumber: 1,
        text: `Page ${i + 1}`,
        ...(i % 2 === 0 ? { frameTurns: { first: i * 8 + 1, last: i * 8 + 8 } } : {}),
      }))
    );

    const out = await buildGMTurnPromptInputs("s1", {});

    // Growth is bounded: the oldest pages leave the prompt, order is kept.
    expect(out.storyPages).toHaveLength(STORY_PAGE_PROMPT_LIMIT);
    expect(out.storyPages[0].pageNumber).toBe(4);
    expect(out.storyPages.at(-1)?.pageNumber).toBe(STORY_PAGE_PROMPT_LIMIT + 3);
    expect(out.storyPages[0].frameTurns).toBeUndefined();
    expect(out.storyPages[1].frameTurns).toEqual({ first: 33, last: 40 });
  });

  it("survives a session with neither act nor page system", async () => {
    // Both are optional per session. A GM turn must still run — losing
    // them costs the nudge and the history slab, not the turn.
    getActiveAct.mockRejectedValue(new Error("no act table"));
    listCompleteForSession.mockRejectedValue(new Error("no page table"));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const out = await buildGMTurnPromptInputs("s1", {});

    expect(out.actMessageCount).toBeUndefined();
    expect(out.storyPages).toEqual([]);
    expect(out.pacingState).toBeNull();
  });

  it("tolerates a null session snapshot entirely", async () => {
    const out = await buildGMTurnPromptInputs("s1", null);
    expect(out).toMatchObject({ storyPages: [], pacingState: null });
  });
});
