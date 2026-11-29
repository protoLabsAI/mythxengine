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
import type { WorldContentPack } from "@mythxengine/worlds";

const getActiveAct = vi.fn();
const listCompleteForSession = vi.fn();

vi.mock("../../../lib/sqlite-tool-context", () => ({
  getActManager: () => ({ getActiveAct }),
  getStoryPageManager: () => ({ listCompleteForSession }),
}));

const {
  buildGMTurnPromptInputs,
  describeCompanionBehavior,
  formatTurnFacts,
  ACTOR_SHEET_ITEM_LIMIT,
  STORY_PAGE_PROMPT_LIMIT,
} = await import("../prompt-inputs");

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

// ── #1291 S2: actor sheet + current location facts ─────────────────────

const rook = {
  id: "char:rook",
  name: "Jack Rourke",
  archetypeId: "arch:dockhand",
  abilities: { STR: 2, DEX: 1, WIL: 0 },
  hp: { current: 5, max: 7 },
  skills: [{ id: "sk:brawl", name: "Brawl", ability: "STR", bonus: 2, description: "" }],
  specialAbilities: [
    {
      id: "sa:grit",
      name: "Grit",
      description: "",
      usage: "per_scene",
      usesRemaining: 1,
      effect: { type: "narrative", description: "" },
    },
  ],
  equipment: { weapons: ["Boathook (d6)"], armor: "Oilskin coat", gear: ["Lantern", "Rope"] },
  conditions: [{ id: "cond:soaked", name: "Soaked", description: "Wet through" }],
  flags: [],
  personality: [],
  background: "Grew up on the wharf",
  psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
  stress: { current: 3, max: 9 },
  trauma: [{ id: "t1", name: "Haunted", description: "" }],
};

const kezChar = { ...rook, id: "char:kez", name: "Kez" };

const sessionWithActor = {
  characters: { "char:rook": rook, "char:kez": kezChar },
  players: {
    p1: { id: "p1", name: "KJ", controlType: "human", characterId: "char:rook" },
    p2: { id: "p2", name: "Kez", controlType: "ai", characterId: "char:kez" },
  },
  currentLocationId: "loc:wharf",
  flags: ["tide-out"],
  discoveredLeads: [{ leadId: "lead:found" }],
};

function lead(id: string, sourceId: string, prominence: string, extra: object = {}) {
  return {
    id,
    information: `info ${id}`,
    targetSituationId: "sit:customs",
    discovery: { method: "location", sourceId, description: `how ${id}` },
    prominence,
    ...extra,
  };
}

const pack = {
  locations: {
    "loc:wharf": {
      id: "loc:wharf",
      name: "Blackwater Wharf",
      description: "Rotting piers over black water.",
      type: "landmark",
      atmosphere: "Fog and gull cries",
      features: ["Crane", "Fish market"],
      connections: [
        { to: "loc:tavern", travel: "A short walk uphill", risk: "Pickpockets" },
        "loc:customs",
      ],
      encounters: [],
      npcs: ["npc:harbormaster"],
    },
    "loc:tavern": { id: "loc:tavern", name: "The Drowned Rat" },
  },
  npcs: {
    "npc:harbormaster": { id: "npc:harbormaster", name: "Mara Vell", narrativeRole: "quest_giver" },
    "npc:fence": {
      id: "npc:fence",
      name: "Old Tobin",
      narrativeRole: "merchant",
      locations: ["loc:wharf"],
    },
    "npc:elsewhere": { id: "npc:elsewhere", name: "Nobody", narrativeRole: "background" },
  },
  situations: {
    "sit:smuggling": {
      outgoingLeads: [
        lead("lead:crates", "loc:wharf", "obvious"),
        lead("lead:hidden", "loc:wharf", "hidden"),
        lead("lead:found", "loc:wharf", "obvious"),
        lead("lead:gated", "loc:wharf", "available", {
          prerequisites: { blockedByFlags: ["tide-out"] },
        }),
        lead("lead:elsewhere", "loc:tavern", "obvious"),
      ],
    },
  },
} as unknown as WorldContentPack;

describe("buildGMTurnPromptInputs — actor sheet and scene facts (#1291 S2)", () => {
  it("builds the human player's sheet with the fields get_character returns", async () => {
    const out = await buildGMTurnPromptInputs("s1", sessionWithActor, { worldPack: pack });

    expect(out.actorSheet).toEqual({
      characterId: "char:rook",
      name: "Jack Rourke",
      archetypeId: "arch:dockhand",
      hp: { current: 5, max: 7 },
      stress: { current: 3, max: 9 },
      trauma: ["Haunted"],
      abilities: { STR: 2, DEX: 1, WIL: 0 },
      skills: [{ name: "Brawl", ability: "STR", bonus: 2 }],
      specialAbilities: [{ name: "Grit", usage: "per_scene", usesRemaining: 1 }],
      conditions: ["Soaked"],
      inventory: ["Boathook (d6)", "Oilskin coat (worn)", "Lantern", "Rope"],
      moreItems: 0,
    });
  });

  it("builds the current location's facts: NPCs present, exits and visible leads", async () => {
    const out = await buildGMTurnPromptInputs("s1", sessionWithActor, { worldPack: pack });

    expect(out.sceneFacts).toEqual({
      locationId: "loc:wharf",
      name: "Blackwater Wharf",
      type: "landmark",
      description: "Rotting piers over black water.",
      atmosphere: "Fog and gull cries",
      features: ["Crane", "Fish market"],
      npcsPresent: [
        { id: "npc:harbormaster", name: "Mara Vell", role: "quest_giver" },
        { id: "npc:fence", name: "Old Tobin", role: "merchant" },
      ],
      exits: [
        {
          id: "loc:tavern",
          name: "The Drowned Rat",
          travel: "A short walk uphill",
          risk: "Pickpockets",
        },
        { id: "loc:customs", name: "loc:customs" },
      ],
      // Hidden, already-discovered, flag-blocked and other-location leads
      // are all left out.
      visibleLeads: [
        { id: "lead:crates", information: "info lead:crates", discovery: "how lead:crates" },
      ],
    });
  });

  it("lists itemized inventory equipped-first, with gold, capped at the item limit", async () => {
    const items = Array.from({ length: ACTOR_SHEET_ITEM_LIMIT + 2 }, (_, i) => ({
      id: `item:${i}`,
      name: `Item ${i}`,
      quantity: i === 0 ? 3 : 1,
    }));
    const out = await buildGMTurnPromptInputs("s1", {
      ...sessionWithActor,
      characters: {
        "char:rook": {
          ...rook,
          inventory: { mode: "itemized", items, equipped: { mainHand: "item:5" }, gold: 42 },
        },
      },
    });

    expect(out.actorSheet?.inventory[0]).toBe("Item 5 (equipped)");
    expect(out.actorSheet?.inventory).toContain("Item 0 x3");
    expect(out.actorSheet?.inventory).toHaveLength(ACTOR_SHEET_ITEM_LIMIT);
    expect(out.actorSheet?.moreItems).toBe(2);
    expect(out.actorSheet?.gold).toBe(42);
  });

  it("omits the facts when there is no actor, no pack, or no known location", async () => {
    const noPlayers = await buildGMTurnPromptInputs("s1", {
      characters: { "char:rook": rook, "char:kez": kezChar },
    });
    expect(noPlayers.actorSheet).toBeUndefined();
    expect(noPlayers.sceneFacts).toBeUndefined();

    const unknownLoc = await buildGMTurnPromptInputs(
      "s1",
      { ...sessionWithActor, currentLocationId: "loc:nowhere" },
      { worldPack: pack }
    );
    expect(unknownLoc.sceneFacts).toBeUndefined();
    expect(unknownLoc.actorSheet?.name).toBe("Jack Rourke");
  });

  it("falls back to the lone non-companion character when no human holds one", async () => {
    const out = await buildGMTurnPromptInputs("s1", {
      characters: { "char:rook": rook, "char:kez": kezChar },
      players: { p2: { id: "p2", controlType: "ai", characterId: "char:kez" } },
    });
    expect(out.actorSheet?.characterId).toBe("char:rook");
  });
});

describe("formatTurnFacts", () => {
  it("dates the facts to the start of the turn and lets this turn's tool results supersede them (#1304)", async () => {
    const out = await buildGMTurnPromptInputs("s1", sessionWithActor, { worldPack: pack });
    const text = formatTurnFacts(out);

    expect(text).toContain("as of the START of this turn, before this turn's tool calls");
    expect(text).toContain("The results of this turn's tool calls supersede them");
  });

  it("renders the sheet and location, and tells the GM no lookup is needed", async () => {
    const out = await buildGMTurnPromptInputs("s1", sessionWithActor, { worldPack: pack });
    const text = formatTurnFacts(out);

    expect(text).toContain("## CURRENT TURN FACTS");
    expect(text).toContain("no `get_character` or `quick_research` lookup is needed for them");
    expect(text).not.toContain("current as of this turn");
    expect(text).toContain("### Acting character: Jack Rourke (id: char:rook, arch:dockhand)");
    expect(text).toContain("- HP 5/7 | Stress 3/9");
    expect(text).toContain("- Skills: Brawl (STR) +2");
    expect(text).toContain("- Conditions: Soaked");
    expect(text).toContain("### Current location: Blackwater Wharf (id: loc:wharf, landmark)");
    expect(text).toContain("Mara Vell (id: npc:harbormaster, quest_giver)");
    expect(text).toContain(
      "  - The Drowned Rat (id: loc:tavern) — A short walk uphill (risk: Pickpockets)"
    );
    expect(text).toContain("info lead:crates (id: lead:crates; how lead:crates)");
    expect(text).not.toContain("lead:hidden");
  });

  it("is empty when neither fact is known, so the per-turn block gains nothing", () => {
    expect(formatTurnFacts({})).toBe("");
  });
});
