/**
 * Narrative-mode next-step hint for modify_gold / use_item (#929 follow-up).
 *
 * A character without an itemized inventory can't gain gold or consume an
 * item. The error must give a working next step on BOTH transports: the MCP
 * client sees the full registry and can call `upgrade_inventory`; the frame
 * GM never offers it and must narrate instead. One sentence serves both.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  IWorldPackManager,
  IEventBus,
  SessionState,
  Character,
  BusEvent,
} from "@mythxengine/types";
import { hasItemizedInventory } from "@mythxengine/types";
import { modifyGoldTool } from "../inventory/modify-gold.js";
import { useItemTool } from "../inventory/use-item.js";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";

function createNarrativeCharacter(id: string, name: string): Character {
  // No `inventory` field → narrative inventory mode.
  return {
    id,
    name,
    archetypeId: "test-archetype",
    hp: { current: 10, max: 10 },
    abilities: { STR: 2, AGI: 1, WIT: 0, CON: 1 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    conditions: [],
    flags: [],
    personality: [],
    background: "A test hero",
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    stress: { current: 0, max: 9 },
  };
}

function createMockSession(id: string): SessionState {
  return {
    metadata: {
      id,
      name: `Test ${id}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 12345, cursor: 0 },
    seq: 0,
    characters: { hero: createNarrativeCharacter("hero", "Hero") },
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    players: {
      p1: { id: "p1", name: "Tester", controlType: "human", characterId: "hero" },
    } as unknown as SessionState["players"],
  };
}

function createMockContext(session: SessionState): ToolContext {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const worldPackManager: IWorldPackManager = createWorldPackManagerDouble();
  const eventBus: IEventBus = {
    publish: vi.fn((_channel: string, _event: BusEvent) => {}),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  return {
    sessions: createSessionManagerDouble(sessions),
    worldPacks: worldPackManager,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
}

describe("narrative-mode inventory hint names both next steps", () => {
  it("the fixture character really is in narrative mode", () => {
    const session = createMockSession("s1");
    expect(hasItemizedInventory(session.characters.hero)).toBe(false);
  });

  it("modify_gold points MCP at upgrade_inventory and the frame GM at narration", async () => {
    const session = createMockSession("s1");
    const ctx = createMockContext(session);

    await expect(
      modifyGoldTool.handler({ sessionId: "s1", characterId: "hero", amount: 5 }, ctx)
    ).rejects.toThrow(/upgrade_inventory.*narrate|narrate.*upgrade_inventory/i);
  });

  it("use_item points MCP at upgrade_inventory and the frame GM at narration", async () => {
    const session = createMockSession("s1");
    const ctx = createMockContext(session);

    await expect(
      useItemTool.handler({ sessionId: "s1", characterId: "hero", itemId: "potion" }, ctx)
    ).rejects.toThrow(/upgrade_inventory.*narrate|narrate.*upgrade_inventory/i);
  });
});
