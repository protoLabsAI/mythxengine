/**
 * Chatty-tool result caps (#907 L5)
 *
 * A frame turn re-sends every tool result on every later step, so the
 * three chattiest results — get_available_leads, quick_research and
 * list_characters — are bounded to compact, fixed-shape summaries with a
 * count of what was omitted. Each tool keeps a full-detail escape hatch
 * reachable by id through an existing lookup tool:
 *   - get_available_leads  → reveal_lead (lead id) / get_situation
 *   - list_characters      → get_character (character id)
 *   - quick_research       → get_<type> (entity id)
 *
 * Each case feeds a fixture whose uncapped result would blow past the
 * stated cap, then asserts the serialized result stays under it and
 * reports how many items (or characters) were dropped.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  IWorldPackManager,
  IEventBus,
  SessionState,
  Character,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";
import {
  getAvailableLeadsTool,
  GetAvailableLeadsInputSchema,
  MAX_AVAILABLE_LEADS,
  LEAD_HOOK_CHARS,
} from "../leads/get-available-leads.js";
import { revealLeadTool, RevealLeadInputSchema } from "../leads/reveal-lead.js";
import {
  listCharactersTool,
  ListCharactersInputSchema,
  MAX_LISTED_CHARACTERS,
} from "../characters/list-characters.js";
import { getCharacterTool, GetCharacterInputSchema } from "../characters/get-character.js";
import {
  quickResearchTool,
  QuickResearchInputSchema,
  MAX_RESEARCH_MARKDOWN_CHARS,
} from "../lookup/research-tool.js";
import { getNpcTool, GetNpcInputSchema } from "../worldpack/entity-lookup.js";

// Stated serialized-size caps (chars). Comfortably under each tool's
// pre-cap output while leaving headroom for worst-case hooks/ids.
const LEADS_RESULT_CAP = 4500;
const CHARACTERS_RESULT_CAP = 3500;

const PACK_ID = "world:caps-test";

function makeSession(id: string, opts: Partial<SessionState> = {}): SessionState {
  return {
    metadata: {
      id,
      name: `Test ${id}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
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

function makeCtx(session: SessionState, pack: unknown) {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);
  const sessionManager = createSessionManagerDouble(sessions);
  const worldPackManager: IWorldPackManager = createWorldPackManagerDouble(
    new Map([[PACK_ID, pack]])
  );
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  const ctx: ToolContext = {
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
  return { ctx, sessions };
}

describe("get_available_leads result cap", () => {
  const TOTAL_LEADS = 30;
  const LONG_INFO = `A tangled thread of the plot that runs on well past any one line. `.repeat(6);

  function makeLeadsPack() {
    const outgoingLeads = Array.from({ length: TOTAL_LEADS }, (_, i) => ({
      id: `lead:thread-${i.toString().padStart(2, "0")}`,
      // Lead 0 carries an overlong information string to exercise the hook.
      information: i === 0 ? LONG_INFO : `Clue ${i}: a rumor worth chasing down by the waterfront.`,
      targetSituationId: "situation:the-unravelling",
      discovery: {
        method: "location",
        sourceId: "location:blackwater-wharf",
        description: `A long narrative description of how clue ${i} surfaces, dropped from the summary.`,
      },
      prominence: "available" as const,
    }));
    return {
      id: PACK_ID,
      situations: {
        "situation:the-unravelling": {
          id: "situation:the-unravelling",
          name: "The Unravelling",
          outgoingLeads,
        },
      },
    };
  }

  it("caps the list, reports omissions, and stays under the size cap", async () => {
    const session = makeSession("leads", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const result = await getAvailableLeadsTool.handler(
      GetAvailableLeadsInputSchema.parse({ sessionId: "leads" }),
      ctx
    );

    expect(result.leads).toHaveLength(MAX_AVAILABLE_LEADS);
    expect(result.availableCount).toBe(TOTAL_LEADS);
    expect(result.omittedCount).toBe(TOTAL_LEADS - MAX_AVAILABLE_LEADS);
    expect(result.message).toContain(`${result.omittedCount} more`);

    // Hooks are one line and bounded; the long lead is truncated.
    for (const lead of result.leads) {
      expect(lead.hook.length).toBeLessThanOrEqual(LEAD_HOOK_CHARS + 1); // +1 for the ellipsis
      expect(lead.hook).not.toContain("\n");
    }
    expect(result.leads[0].hook.endsWith("…")).toBe(true);

    const serialized = JSON.stringify(result).length;
    expect(serialized).toBeLessThan(LEADS_RESULT_CAP);
    // The uncapped result would have been far larger.
    expect(serialized).toBeLessThan(TOTAL_LEADS * 300);
  });

  it("keeps full lead detail reachable by id via reveal_lead", async () => {
    const session = makeSession("leads2", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const summary = await getAvailableLeadsTool.handler(
      GetAvailableLeadsInputSchema.parse({ sessionId: "leads2" }),
      ctx
    );
    const first = summary.leads[0];

    const full = await revealLeadTool.handler(
      RevealLeadInputSchema.parse({
        sessionId: "leads2",
        leadId: first.id,
        discoveryMethod: "location",
      }),
      ctx
    );

    // The full information is the untruncated text the hook previewed.
    expect(full.lead.id).toBe(first.id);
    expect(full.lead.information).toBe(LONG_INFO);
    expect(full.lead.information.length).toBeGreaterThan(first.hook.length);
    expect(full.lead.targetSituation?.name).toBe("The Unravelling");
  });
});

describe("list_characters result cap", () => {
  const TOTAL_CHARS = 40;

  function makeCharacter(id: string, name: string): Character {
    return {
      id,
      name,
      archetypeId: "archetype:walk-on",
      hp: { current: 7, max: 10 },
      abilities: { STR: 2, AGI: 1, WIT: 0, CON: 1 },
      skills: [],
      specialAbilities: [],
      equipment: { weapons: [], armor: null, gear: [] },
      conditions: [
        { id: "cond:bleeding", name: "bleeding", description: "losing blood" },
        { id: "cond:shaken", name: "shaken", description: "rattled" },
      ],
      flags: [],
      personality: ["gruff"],
      background: `Backstory for ${name} — the long prose the list summary omits.`,
      psychology: { fears: [], goals: [], ambitions: [], bonds: [], flaws: [] },
    } as unknown as Character;
  }

  function makeCharSession(id: string): SessionState {
    const characters: Record<string, Character> = {};
    for (let i = 0; i < TOTAL_CHARS; i++) {
      const charId = `char:walk-on-${i.toString().padStart(2, "0")}`;
      characters[charId] = makeCharacter(charId, `Walk-on Character ${i}`);
    }
    return makeSession(id, { characters } as Partial<SessionState>);
  }

  it("caps the roster, reports omissions, and stays under the size cap", async () => {
    const session = makeCharSession("chars");
    const { ctx } = makeCtx(session, { id: PACK_ID });

    const result = await listCharactersTool.handler(
      ListCharactersInputSchema.parse({ sessionId: "chars" }),
      ctx
    );

    expect(result.characters).toHaveLength(MAX_LISTED_CHARACTERS);
    expect(result.count).toBe(TOTAL_CHARS);
    expect(result.omittedCount).toBe(TOTAL_CHARS - MAX_LISTED_CHARACTERS);

    const serialized = JSON.stringify(result).length;
    expect(serialized).toBeLessThan(CHARACTERS_RESULT_CAP);
  });

  it("keeps full character detail reachable by id via get_character", async () => {
    const session = makeCharSession("chars2");
    const { ctx } = makeCtx(session, { id: PACK_ID });

    const summary = await listCharactersTool.handler(
      ListCharactersInputSchema.parse({ sessionId: "chars2" }),
      ctx
    );
    const first = summary.characters[0];
    // The summary carries no background/abilities.
    expect(first).not.toHaveProperty("background");

    const full = await getCharacterTool.handler(
      GetCharacterInputSchema.parse({ sessionId: "chars2", characterId: first.id }),
      ctx
    );

    expect(full.id).toBe(first.id);
    expect(full.background).toContain("Backstory");
    expect(full.abilities.STR).toBe(2);
  });
});

describe("quick_research result cap", () => {
  const BIG_DESCRIPTION = "This NPC has an enormous dossier. ".repeat(260); // ~8.6k chars

  function makeResearchPack() {
    return {
      id: PACK_ID,
      npcs: {
        "npc:the-archivist": {
          id: "npc:the-archivist",
          name: "The Archivist",
          narrativeRole: "keeper of records",
          attitude: "wary",
          description: BIG_DESCRIPTION,
          personality: "meticulous",
        },
      },
    };
  }

  it("truncates overlong markdown under the cap and points to the typed getter", async () => {
    const session = makeSession("research", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeResearchPack());

    const result = await quickResearchTool.handler(
      QuickResearchInputSchema.parse({ worldPackId: PACK_ID, query: "The Archivist" }),
      ctx
    );

    expect(result.found).toBe(true);
    expect(result.entityId).toBe("npc:the-archivist");
    expect(result.truncated).toBe(true);
    expect(result.markdown.length).toBeLessThanOrEqual(MAX_RESEARCH_MARKDOWN_CHARS);
    expect(result.omittedChars).toBeGreaterThan(0);
    // The marker names the existing lookup that returns the full record.
    expect(result.markdown).toContain("get_npc");
    expect(result.markdown).toContain("npc:the-archivist");
  });

  it("keeps the full record reachable by id via get_npc", async () => {
    const session = makeSession("research2", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeResearchPack());

    const summary = await quickResearchTool.handler(
      QuickResearchInputSchema.parse({ worldPackId: PACK_ID, query: "The Archivist" }),
      ctx
    );

    const full = (await getNpcTool.handler(
      GetNpcInputSchema.parse({ packId: PACK_ID, npcId: summary.entityId! }),
      ctx
    )) as { npc: { description: string } };

    expect(full.npc.description).toBe(BIG_DESCRIPTION);
    expect(full.npc.description.length).toBeGreaterThan(summary.markdown.length);
  });
});
