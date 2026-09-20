/**
 * Engine issue #581 — two small, isolated tool fixes:
 *   - suggest_clue_delivery consults a free-text `sceneContext` for matching
 *     (previously only structured ids matched; a rich narration string always
 *     came back matchesContext: false).
 *   - set_time returns a `message` like every sibling tool.
 */

import { describe, it, expect, vi } from "vitest";
import type { IEventBus, ToolContext, SessionState } from "@mythxengine/types";
import { suggestClueDeliveryTool } from "../portable-clues/suggest-clue-delivery.js";
import { setTimeTool } from "../time/set-time.js";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

function mockSession(id: string, opts: Partial<SessionState> = {}): SessionState {
  return {
    metadata: { id, name: id, createdAt: "", updatedAt: "" },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: {},
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    ...opts,
  } as SessionState;
}

function mockCtx(session: SessionState): ToolContext {
  const sessions = new Map([[session.metadata.id, session]]);
  const sessionManager = createSessionManagerDouble(sessions);
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  return {
    sessions: sessionManager,
    worldPacks: {
      get: vi.fn(async () => null),
      save: vi.fn(),
      create: vi.fn(),
      replaceIfUnchanged: vi.fn(),
      delete: vi.fn(),
      list: vi.fn(async () => []),
    },
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  } as ToolContext;
}

describe("suggest_clue_delivery sceneContext matching (#581)", () => {
  const session = mockSession("s1", {
    worldState: {
      portableClues: [
        {
          id: "clue-ledger",
          information: "The ledger names the harbormaster.",
          revealed: false,
          suggestedSources: [
            {
              type: "location",
              id: "harrow-house",
              description: "Hidden in the Harrow house study",
            },
            { type: "npc", id: "npc-ferryman", description: "The ferryman lets it slip" },
          ],
        },
      ],
    } as SessionState["worldState"],
  });

  it("a rich scene string matches sources by id/description words", async () => {
    const out = await suggestClueDeliveryTool.handler(
      {
        sessionId: "s1",
        clueId: "clue-ledger",
        sceneContext: "Rain hammers the shutters of the Harrow house; the study smells of ink.",
      },
      mockCtx(session)
    );
    const byMethod = Object.fromEntries(
      out.suggestions.map((s) => [s.description, s.matchesContext])
    );
    expect(byMethod["Hidden in the Harrow house study"]).toBe(true); // scene words hit
    expect(byMethod["The ferryman lets it slip"]).toBe(false); // absent from the scene
  });

  it("without sceneContext the old structured matching stands unchanged", async () => {
    const out = await suggestClueDeliveryTool.handler(
      { sessionId: "s1", clueId: "clue-ledger", presentNpcIds: ["npc-ferryman"] },
      mockCtx(session)
    );
    const byMethod = Object.fromEntries(
      out.suggestions.map((s) => [s.description, s.matchesContext])
    );
    expect(byMethod["The ferryman lets it slip"]).toBe(true);
    expect(byMethod["Hidden in the Harrow house study"]).toBe(false);
  });
});

describe("set_time message (#581)", () => {
  it("returns a headline naming the new (and old) time", async () => {
    const session = mockSession("s2");
    const out = await setTimeTool.handler(
      { sessionId: "s2", day: 3, hour: 21, minute: 15 },
      mockCtx(session)
    );
    expect(out.message).toContain("Time set to");
    expect(out.message).toContain(out.current.formatted);
    expect(out.message).toContain(out.previous.formatted);
  });
});
