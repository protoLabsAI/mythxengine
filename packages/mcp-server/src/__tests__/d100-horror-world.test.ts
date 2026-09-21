/**
 * A d100 horror world, played end to end (#790).
 *
 * M0–M10 each landed one axis of the extensible-rules work, each with its
 * own unit tests, and each proved against otherwise-default rules. Nothing
 * ran them together, and nothing ran them the way a world reaches them in
 * play: stored in a pack, resolved through `getRules`, out the far side of
 * the tools an agent actually calls.
 *
 * So these tests take the long way round on purpose. The rules live in a
 * world pack in a real SQLite database; the tools are the shipped ones;
 * the ruleset is the engine's own d100-horror fixture, so both layers
 * play one world. If a change breaks the combination —
 * roll-under against criticals, stress against panic, wounds against armor
 * — it breaks here, in the shape a player would feel it.
 *
 * The world's content is placeholder and original (see the fixture in
 * @mythxengine/engine).
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Character, SessionState, ToolContext } from "@mythxengine/types";
import {
  createEmptySession,
  equippedArmorValue,
  resolveRules,
  validateRulesConfig,
} from "@mythxengine/types";
import { WorldRulesConfigSchema } from "@mythxengine/worlds";
import {
  createDatabase,
  initializeSchema,
  SqliteSessionManager,
  SqliteWorldPackManager,
  type Database,
} from "@mythxengine/storage";
import {
  attackTool,
  AttackInputSchema,
  createCharacterTool,
  CreateCharacterInputSchema,
  createWorldRulesResolver,
  damageCharacterTool,
  DamageCharacterInputSchema,
  rollCustomTestTool,
  rollTestTool,
  RollTestInputSchema,
  startCombatTool,
  StartCombatInputSchema,
} from "@mythxengine/tools";
import { D100_HORROR_FULL_RULES, d100HorrorScores } from "@mythxengine/engine/test-fixtures";

/**
 * The world as a pack, which is how a session reaches its rules: the
 * ruleset itself is the engine's shared fixture, so the end-to-end tests
 * and the engine's own play the same world rather than two that drift.
 */
const PACK_ID = "d100-horror-reference";
const PACK = {
  meta: {
    id: PACK_ID,
    name: "Reference d100 Horror",
    description: "A test fixture: placeholder content over the full non-default ruleset",
  },
  rules: D100_HORROR_FULL_RULES,
};

/** A character sheet in the world's own abilities, wearing armor. */
function survivor(overrides: Partial<Character> = {}): Character {
  return {
    id: "pc",
    name: "Vasquez",
    archetypeId: "custom",
    abilities: d100HorrorScores(),
    hp: { current: 10, max: 10 },
    wounds: { current: 0, max: 2 },
    stress: { current: 2, minimum: 2, max: 20 },
    skills: [],
    specialAbilities: [],
    conditions: [],
    flags: [],
    background: "",
    personality: [],
    psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: {
      mode: "itemized",
      items: [
        {
          id: "vest",
          name: "Hard suit",
          description: "",
          type: "armor",
          quantity: 1,
          armorValue: 1,
        },
      ],
      equipped: {
        mainHand: null,
        offHand: null,
        head: null,
        body: "vest",
        hands: null,
        feet: null,
        accessory1: null,
        accessory2: null,
      },
      maxSlots: 10,
      gold: 0,
      weight: { current: 0, max: 100 },
    },
    ...overrides,
  } as unknown as Character;
}

/**
 * Something to be attacked by. Declared the way an agent declares one —
 * an attack string the world's own equipment parser reads, and a full set
 * of the world's abilities, which `start_combat` insists on.
 */
const THING = {
  id: "thing",
  name: "The thing in the vent",
  hp: 30,
  maxHp: 30,
  // "Claw (d6)" is parsed by the world's own equipment parser, which
  // reads the ability set's `usage` flags: a melee weapon swings on STR
  attacks: ["Claw (d6)"],
  abilities: d100HorrorScores({ STR: 70, CMB: 70 }),
};

describe("a d100 roll-under horror world, end to end", () => {
  let dir: string;
  let db: Database;
  let ctx: ToolContext;
  let sessions: SqliteSessionManager;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "d100-horror-"));
    db = createDatabase(join(dir, "mythx.db"));
    initializeSchema(db);
    const worldPacks = new SqliteWorldPackManager(db);
    // The rules travel the way a world's do: stored in the pack, read back
    // by the resolver the tools use
    await worldPacks.save(PACK_ID, PACK);
    sessions = new SqliteSessionManager(db);
    ctx = {
      sessions,
      worldPacks,
      getRules: createWorldRulesResolver(worldPacks),
      eventBus: { publish: () => {}, subscribe: () => () => {}, psubscribe: () => () => {} },
      loadedSkills: new Set(["combat-runner"]),
    } as unknown as ToolContext;
  });

  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /**
   * A fresh session on `seed`, so every roll below is reproducible. The id
   * is unique per call, not per seed: two runs over the same seeds are a
   * normal thing for a test here to want.
   */
  let played = 0;
  async function play(seed: number, character?: Character): Promise<string> {
    const id = `s${seed}-${played++}`;
    const state: SessionState = createEmptySession(id, id);
    state.rng = { seed, cursor: 0 };
    state.worldPackId = PACK_ID;
    if (character) state.characters = { pc: character };
    await sessions.create(state);
    return id;
  }

  const test = (sessionId: string, ability = "CMB") =>
    rollTestTool.handler(RollTestInputSchema.parse({ sessionId, characterId: "pc", ability }), ctx);

  /** A session with combat already open against the thing in the vent. */
  async function inCombat(seed: number): Promise<string> {
    const sessionId = await play(seed, survivor());
    await startCombatTool.handler(
      StartCombatInputSchema.parse({
        sessionId,
        characterIds: ["pc"],
        enemies: [THING],
      }),
      ctx
    );
    return sessionId;
  }

  /** The thing claws the survivor. */
  const claw = (sessionId: string) =>
    attackTool.handler(
      AttackInputSchema.parse({ sessionId, attackerId: "thing", defenderId: "pc" }),
      ctx
    );

  describe("the world itself", () => {
    it("is a ruleset a pack could ship", () => {
      // The fixture is only worth what it proves, and it proves nothing if
      // the rules it states aren't ones a world author could write
      expect(() => WorldRulesConfigSchema.parse(D100_HORROR_FULL_RULES)).not.toThrow();
      expect(validateRulesConfig(D100_HORROR_FULL_RULES)).toEqual([]);
    });

    it("picks a weapon's ability from the ability set's own usage flags", () => {
      // Replacing the ability set doesn't strand the equipment parser on
      // the default world's STR/AGI: the roles follow whichever ability
      // claims them, and the keyword map is rebuilt from this world's own
      // ids and names.
      const parsing = resolveRules(D100_HORROR_FULL_RULES).mechanics.equipmentParsing;
      expect(parsing.defaultMeleeAbility).toBe("STR");
      expect(parsing.defaultRangedAbility).toBe("CMB");
      expect(parsing.abilityKeywords).toMatchObject({ combat: "CMB", speed: "SPD" });
      expect(Object.values(parsing.abilityKeywords)).not.toContain("AGI");

      // The quiet part: strip the flags and every role collapses onto one
      // fallback ability, so a gun would be fired with the same stat as a
      // crowbar. Nothing warns about it — which is why the fixture's
      // abilities carry the flags.
      const flagless = {
        ...D100_HORROR_FULL_RULES,
        abilities: {
          replace: D100_HORROR_FULL_RULES.abilities!.replace!.map(({ ...a }) => {
            delete a.usage;
            return a;
          }),
        },
      };
      const fallback = resolveRules(flagless).mechanics.equipmentParsing;
      expect(fallback.defaultRangedAbility).not.toBe("CMB");
      expect(fallback.defaultRangedAbility).toBe(fallback.defaultMeleeAbility);
    });

    it("reaches a character sheet through create_character", async () => {
      const sessionId = await play(1);
      const created = await createCharacterTool.handler(
        CreateCharacterInputSchema.parse({ sessionId, name: "Vasquez" }),
        ctx
      );

      // The world's abilities, not the default STR/AGI/WIT/CON
      expect(Object.keys(created.character.abilities).sort()).toEqual([
        "BODY",
        "CMB",
        "FEAR",
        "INT",
        "SAN",
        "SPD",
        "STR",
      ]);

      const sheet = (await sessions.get(sessionId))!.characters[created.character.id];
      // Stress is a penalty here, so it tracks from the start without asking
      expect(sheet.stress).toMatchObject({ current: 2, minimum: 2, max: 20 });
      // And Health has Wounds behind it
      expect(sheet.wounds).toMatchObject({ current: 0, max: 2 });
    });
  });

  describe("a test on the world's own die", () => {
    it("rolls a d100 under the ability, and succeeds when it comes in under", async () => {
      let successes = 0;
      let failures = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const envelope = await test(await play(seed, survivor()));
        const { natural } = envelope.result.roll;

        // Roll-under: the number to beat is the ability itself, and the
        // die is read 00–99
        expect(envelope.result.difficulty).toBe(30);
        expect(natural).toBeGreaterThanOrEqual(0);
        expect(natural).toBeLessThanOrEqual(99);

        // 90–99 always fails, whatever the margin says
        const alwaysFails = natural >= 90;
        const succeeded = envelope.outcome.includes("success");
        expect(succeeded).toBe(natural <= 30 && !alwaysFails);
        // The partial band is closed: every roll is one or the other
        expect(envelope.outcome).not.toBe("partial");
        if (succeeded) successes++;
        else failures++;
      }
      expect(successes).toBeGreaterThan(0);
      expect(failures).toBeGreaterThan(0);
    });

    it("succeeds more often for a better character", async () => {
      const wins = async (combat: number) => {
        let n = 0;
        for (let seed = 1; seed <= 30; seed++) {
          const sheet = survivor();
          sheet.abilities.CMB = combat;
          const envelope = await test(await play(seed, sheet));
          if (envelope.outcome.includes("success")) n++;
        }
        return n;
      };
      expect(await wins(80)).toBeGreaterThan(await wins(15));
    });

    it("fails the top of the die however good the character is", async () => {
      // The always-fail band only shows on a character good enough to have
      // rolled under it: at CMB 30 a 94 fails on the margin anyway, and
      // a test that never looks above 35 can't see the band at all.
      let underTargetAndStillFailed = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const ace = survivor();
        ace.abilities.CMB = 95;
        const envelope = await test(await play(seed, ace));
        const { natural } = envelope.result.roll;
        if (natural < 90) continue;

        expect(envelope.outcome).toMatch(/failure/);
        // 99 is doubles as well: the band makes it a failure, and doubles
        // make that failure critical
        if (natural === 99) expect(envelope.outcome).toBe("critical_failure");
        // 90–95 are under a CMB of 95 — the margin says success and the
        // band overrules it, which is the whole point of the band
        if (natural <= 95) {
          expect(envelope.result.margin).toBeGreaterThanOrEqual(0);
          underTargetAndStillFailed++;
        }
      }
      expect(underTargetAndStillFailed).toBeGreaterThan(0);
    });

    it("turns doubles into a critical of whichever kind the roll already was", async () => {
      const criticals: Record<string, number> = {};
      for (let seed = 1; seed <= 120; seed++) {
        const envelope = await test(await play(seed, survivor()));
        const { natural } = envelope.result.roll;
        const isDoubles = Math.floor(natural / 10) === natural % 10;
        if (!isDoubles) {
          // Nothing but doubles is critical in this world — in particular
          // not a natural 20, the d20 default this world had to switch off
          expect(envelope.result.critical).toBe(false);
          continue;
        }
        expect(envelope.result.critical).toBe(true);
        // Under the target it's a critical success, over it a critical
        // failure — and 90–99 always fails, 99 included
        const expected = natural <= 30 && natural < 90 ? "critical_success" : "critical_failure";
        expect(envelope.outcome).toBe(expected);
        criticals[envelope.outcome] = (criticals[envelope.outcome] ?? 0) + 1;
      }
      // Both kinds actually happened in the range above
      expect(criticals.critical_success).toBeGreaterThan(0);
      expect(criticals.critical_failure).toBeGreaterThan(0);
    });
  });

  describe("stress, and what a bad roll sets off", () => {
    it("climbs on a failure and stays put on a success", async () => {
      let sawFailure = false;
      let sawSuccess = false;
      for (let seed = 1; seed <= 30 && !(sawFailure && sawSuccess); seed++) {
        const sessionId = await play(seed, survivor());
        const envelope = await test(sessionId);
        const sheet = (await sessions.get(sessionId))!.characters.pc;

        if (envelope.outcome.includes("success")) {
          expect(envelope.state_delta.stress_gained).toBeUndefined();
          expect(sheet.stress?.current).toBe(2);
          sawSuccess = true;
        } else {
          expect(envelope.state_delta.stress_gained).toMatchObject({ previous: 2, current: 3 });
          expect(sheet.stress?.current).toBe(3);
          sawFailure = true;
        }
      }
      expect(sawFailure && sawSuccess).toBe(true);
    });

    it("fires a panic check on a critical failure, after the stress it added", async () => {
      for (let seed = 1; seed <= 120; seed++) {
        const sessionId = await play(seed, survivor());
        const envelope = await test(sessionId);
        if (envelope.outcome !== "critical_failure") {
          // Nothing else sets the panic check off on its own
          expect(envelope.state_delta.triggered_tests ?? []).toEqual([]);
          continue;
        }

        const [panic] = envelope.state_delta.triggered_tests!;
        expect(panic).toMatchObject({ testId: "panic", testName: "Panic Check" });
        if ("error" in panic) throw new Error(`panic check failed to run: ${panic.error}`);

        // The check is read against the stress the failure just added —
        // 2 to start, 3 after, so the d20 has to beat 4
        expect(panic.target).toBe(4);
        expect(panic.roll.dice).toBe("d20");
        expect(panic.success).toBe(panic.roll.total >= 4);

        const sheet = (await sessions.get(sessionId))!.characters.pc;
        if (panic.success) {
          expect(panic.tableRoll).toBeUndefined();
          expect(sheet.stress?.current).toBe(3);
        } else {
          // A panic reads its row off its own d20, and the row lands on
          // the sheet rather than being described and forgotten
          expect(panic.tableRoll!.roll).toBe(panic.roll.natural);
          expect(panic.applied.length).toBeGreaterThan(0);
        }
        return;
      }
      throw new Error("no critical failure in range");
    });

    it("rolls the panic check on demand too", async () => {
      const sessionId = await play(7, survivor());
      const panic = await rollCustomTestTool.handler(
        { sessionId, characterId: "pc", testId: "panic" },
        ctx
      );
      expect(panic).toMatchObject({ testId: "panic", target: 3 });
      expect(panic.roll.dice).toBe("d20");
    });
  });

  describe("damage, wounds and armor", () => {
    it("deals a Wound off the world's own table when Health runs out", async () => {
      const sessionId = await play(3, survivor());
      const harm = await damageCharacterTool.handler(
        DamageCharacterInputSchema.parse({
          sessionId,
          characterId: "pc",
          amount: 12,
          damageType: "bleeding",
        }),
        ctx
      );

      // Health and Wounds, not a hit-point pool: damage that reaches 0
      // Health costs a Wound, Health comes back up, and the excess carries
      // on into it — 12 against 10 Health is a Wound and 2 damage, not a
      // corpse
      expect(harm.hp).toMatchObject({ previous: 10, current: 8, max: 10 });
      expect(harm.wounds).toMatchObject({ previous: 0, current: 1, max: 2 });
      expect(harm.defeated).toBe(false);

      // The row came off the bleeding table, not the world's default one
      const [wound] = harm.woundsTaken!;
      expect(wound.damageType).toBe("bleeding");
      expect(wound.result).toMatch(/Opened|Torn|Arterial/);
      expect(wound.roll).toBeGreaterThanOrEqual(1);
      expect(wound.roll).toBeLessThanOrEqual(10);

      const sheet = (await sessions.get(sessionId))!.characters.pc;
      expect(sheet.wounds?.current).toBe(1);
    });

    it("asks for a death save at the last Wound, and the save is the world's own", async () => {
      const sessionId = await play(3, survivor());
      const harm = await damageCharacterTool.handler(
        DamageCharacterInputSchema.parse({ sessionId, characterId: "pc", amount: 4, wounds: 2 }),
        ctx
      );

      expect(harm.wounds).toMatchObject({ current: 2, max: 2 });
      expect(harm.deathSaveRequired).toBe(true);
      expect(harm.deathSaveTestId).toBe("death-save");

      // And it rolls: a d100 under BODY, the other direction from panic
      const save = await rollCustomTestTool.handler(
        { sessionId, characterId: "pc", testId: "death-save" },
        ctx
      );
      expect(save).toMatchObject({ testId: "death-save", target: 28 });
      expect(save.success).toBe(save.roll.natural <= 28);
    });

    it("breaks the armor a hit meets, and the hit reads the armor the character wears", async () => {
      for (let seed = 1; seed <= 40; seed++) {
        const sessionId = await inCombat(seed);
        const envelope = await claw(sessionId);
        if (!envelope.result.armorDestroyed) continue;

        const sheet = (await sessions.get(sessionId))!.characters.pc;
        const vest = sheet.inventory!.items[0] as { armorValue: number; broken?: boolean };
        // Marked broken, not zeroed: it keeps what it was worth, so it can
        // be repaired rather than re-bought
        expect(vest.broken).toBe(true);
        expect(vest.armorValue).toBe(1);
        expect(equippedArmorValue(sheet.inventory)).toBe(0);
        return;
      }
      throw new Error("no armor-breaking hit in range");
    });

    it("keeps damage to the weapon, so a d100 ability isn't added to it", async () => {
      // The trap this world states explicitly: `damage.addAbility` is on by
      // default, and a STR of 70 added to a d6 claw one-shots anyone.
      // Every hit below is the claw alone, doubled at most by a critical.
      let hits = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const { result } = await claw(await inCombat(seed));
        if (!result.hit) continue;
        hits++;
        expect(result.damage).toBeLessThanOrEqual(result.critical === "hit" ? 12 : 6);
      }
      expect(hits).toBeGreaterThan(0);
    });
  });
});
