/**
 * The attack tool applies broken armor (#787): in a world with
 * `damage.armorBreaks`, a hit that destroys the defender's armor zeroes the
 * armor value combat reads and marks worn armor as destroyed.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  Character,
  Enemy,
  IEventBus,
  IWorldPackManager,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { attackTool, AttackInputSchema } from "../combat/attack.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

const breaking = () => createRulesContext({ mechanics: { damage: { armorBreaks: true } } });

function gunner(): Enemy {
  return {
    id: "gunner",
    name: "Gunner",
    description: "",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 10, max: 10 },
    conditions: [],
    // Always 20 damage
    attacks: [{ name: "Rifle", damage: "d1+19", ability: "STR" }],
    armor: 0,
    threat: "standard",
  };
}

function pc(equipment: Partial<Character["equipment"]> = {}, armor?: number): Character {
  return {
    id: "pc",
    name: "Vasquez",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 50, max: 50 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    archetypeId: "test",
    equipment: { weapons: [], armor: "Vaccsuit", armorValue: 3, gear: [], ...equipment },
    ...(armor === undefined ? {} : { armor }),
  };
}

function thing(): Enemy {
  return { ...gunner(), id: "thing", name: "The Thing", hp: { current: 50, max: 50 }, armor: 3 };
}

function setup(rules: RulesContext, seed: number, character: Character = pc(), damage = 20) {
  const session = {
    metadata: { id: "s1", name: "s1", createdAt: "", updatedAt: "" },
    rng: { seed, cursor: 0 },
    seq: 0,
    characters: { pc: character },
    npcs: {},
    enemies: {
      gunner: {
        ...gunner(),
        attacks: [{ name: "Rifle", damage: `d1+${damage - 1}`, ability: "STR" }],
      },
      thing: thing(),
    },
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;
  const sessions = new Map<string, SessionState>([["s1", session]]);
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
  const publish = vi.fn();
  const eventBus: IEventBus = {
    publish,
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: createSessionManagerDouble(sessions),
    worldPacks,
    getRules: vi.fn(async () => rules),
    eventBus,
  };
  return { ctx, publish, saved: () => sessions.get("s1")! };
}

const shoot = (defenderId: string) =>
  AttackInputSchema.parse({ sessionId: "s1", attackerId: "gunner", defenderId });

/** A session seed whose first attack is a plain full hit. */
async function hittingSeed(defenderId: string): Promise<number> {
  for (let seed = 1; seed <= 100; seed++) {
    const { ctx } = setup(getDefaultRulesContext(), seed);
    if ((await attackTool.handler(shoot(defenderId), ctx)).outcome === "success") return seed;
  }
  throw new Error("no hitting seed in range");
}

describe("attack with breaking armor", () => {
  it("breaks an enemy's armor", async () => {
    const { ctx, saved } = setup(breaking(), await hittingSeed("thing"));
    const envelope = await attackTool.handler(shoot("thing"), ctx);

    expect(envelope.result.armorDestroyed).toBe(true);
    expect(envelope.state_delta.armor_destroyed).toBe(true);
    expect(envelope.result.damage).toBe(17);
    expect(saved().enemies.thing.armor).toBe(0);
  });

  it("breaks a character's worn armor and says so on the sheet", async () => {
    const { ctx, saved } = setup(breaking(), await hittingSeed("pc"));
    const envelope = await attackTool.handler(shoot("pc"), ctx);

    expect(envelope.state_delta.armor_destroyed).toBe(true);
    const { equipment, armor } = saved().characters.pc;
    expect(equipment.armorValue).toBe(0);
    expect(equipment.armor).toBe("Vaccsuit (destroyed)");
    // The equipment is what combat read, so no explicit armor field appears
    expect(armor).toBeUndefined();
  });

  it("breaks armor that came only from the name's +N", async () => {
    const seed = await hittingSeed("pc");
    const { ctx, saved } = setup(
      breaking(),
      seed,
      pc({ armor: "Vaccsuit +3", armorValue: undefined })
    );
    const envelope = await attackTool.handler(shoot("pc"), ctx);

    expect(envelope.result.damage).toBe(17);
    const { equipment } = saved().characters.pc;
    expect(equipment.armorValue).toBe(0);
    expect(equipment.armor).toBe("Vaccsuit +3 (destroyed)");
  });

  it("zeroes an explicit armor value and a stale equipment one together", async () => {
    const seed = await hittingSeed("pc");
    const { ctx, saved } = setup(breaking(), seed, pc({ armorValue: 4 }, 3));
    await attackTool.handler(shoot("pc"), ctx);

    const character = saved().characters.pc;
    expect(character.armor).toBe(0);
    expect(character.equipment.armorValue).toBe(0);
  });

  it("reports a break that does no damage", async () => {
    const seed = await hittingSeed("pc");
    // 3 damage against armor 3: the armor breaks and nothing gets through
    const { ctx, publish, saved } = setup(breaking(), seed, pc(), 3);
    const envelope = await attackTool.handler(shoot("pc"), ctx);

    expect(envelope.result.damage).toBe(0);
    expect(envelope.state_delta.armor_destroyed).toBe(true);
    expect(envelope.summary).toMatch(/\(armor destroyed\)$/);
    expect(saved().characters.pc.equipment.armorValue).toBe(0);
    const updates = publish.mock.calls
      .map(([, event]) => event)
      .filter((event) => event.type === "CHARACTER_UPDATED");
    expect(updates).toHaveLength(1);
    expect(JSON.stringify(updates[0].payload)).toContain("armorDestroyed");
  });

  it("leaves armor alone in the default world", async () => {
    const { ctx, saved } = setup(getDefaultRulesContext(), await hittingSeed("thing"));
    const envelope = await attackTool.handler(shoot("thing"), ctx);

    expect(envelope.result.armorDestroyed).toBeUndefined();
    expect(envelope.state_delta.armor_destroyed).toBeUndefined();
    expect(envelope.result.damage).toBe(17);
    expect(saved().enemies.thing.armor).toBe(3);
  });
});
