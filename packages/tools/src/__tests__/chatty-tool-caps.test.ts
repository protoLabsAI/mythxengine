/**
 * Chatty-tool result caps (#907 L5)
 *
 * A frame turn re-sends every tool result on every later step, so the
 * three chattiest results — get_available_leads, quick_research and
 * list_characters — are bounded to compact, fixed-shape summaries with a
 * count of what was omitted. Every cut part stays recoverable through a
 * tool the frame's active set actually exposes during play — a read path,
 * never one with side effects:
 *   - get_available_leads  → paged by offset; one lead's full text by leadId
 *   - list_characters      → get_character (CORE)
 *   - quick_research        → paged by offset (self-continuation)
 *
 * Each case feeds a fixture whose uncapped result would blow past the
 * stated cap, then asserts the serialized result stays under it and
 * reports how much was omitted. A final pair of cases asserts no marker
 * ever names a mutating or unreachable tool, and that caller-supplied
 * entity ids can't reach Object.prototype members.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  IWorldPackManager,
  IEventBus,
  SessionState,
  Character,
} from "@mythxengine/types";
import type { WorldContentPack } from "@mythxengine/worlds";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";
import { createWorldPackManagerDouble } from "./helpers/worldpack-manager-double.js";
import {
  getAvailableLeadsTool,
  GetAvailableLeadsInputSchema,
  MAX_AVAILABLE_LEADS,
  LEAD_HOOK_CHARS,
} from "../leads/get-available-leads.js";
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
import { resolveEntityLookup } from "../lookup/entity-resolver.js";
import { capTextWindow } from "../shared/result-caps.js";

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
  const TEST_LEAD_ID = "lead:thread-01";
  const TEST_SPEC = { ability: "WIT", difficulty: 2, skill: "investigation" };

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
        // Lead 1 requires a skill test to discover.
        ...(i === 1 ? { test: { ...TEST_SPEC } } : {}),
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

  it("pages the list, reports omissions, keeps discovery, and stays under the size cap", async () => {
    const session = makeSession("leads", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const result = await getAvailableLeadsTool.handler(
      GetAvailableLeadsInputSchema.parse({ sessionId: "leads" }),
      ctx
    );

    expect(result.leads).toHaveLength(MAX_AVAILABLE_LEADS);
    expect(result.availableCount).toBe(TOTAL_LEADS);
    expect(result.offset).toBe(0);
    expect(result.limit).toBe(MAX_AVAILABLE_LEADS);
    expect(result.omittedCount).toBe(TOTAL_LEADS - MAX_AVAILABLE_LEADS);
    expect(result.nextOffset).toBe(MAX_AVAILABLE_LEADS);
    expect(result.message).toContain(`${result.omittedCount} more`);

    // Hooks are one line and bounded; the long lead is truncated.
    for (const lead of result.leads) {
      expect(lead.hook.length).toBeLessThanOrEqual(LEAD_HOOK_CHARS + 1); // +1 for the ellipsis
      expect(lead.hook).not.toContain("\n");
      // The mechanics the GM needs to run the discovery survive the cap.
      expect(lead.discovery.method).toBe("location");
      expect(lead.discovery.description.length).toBeGreaterThan(0);
    }
    expect(result.leads[0].hook.endsWith("…")).toBe(true);

    const serialized = JSON.stringify(result).length;
    expect(serialized).toBeLessThan(LEADS_RESULT_CAP);
    // The uncapped result would have been far larger.
    expect(serialized).toBeLessThan(TOTAL_LEADS * 300);
  });

  it("keeps a lead's full discovery test spec (ability, difficulty, skill)", async () => {
    const session = makeSession("leads-test", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const result = await getAvailableLeadsTool.handler(
      GetAvailableLeadsInputSchema.parse({ sessionId: "leads-test" }),
      ctx
    );

    const withTest = result.leads.find((l) => l.id === TEST_LEAD_ID);
    expect(withTest).toBeDefined();
    expect(withTest?.discovery.test).toEqual(TEST_SPEC);
  });

  it("walks every lead exactly once via offset/nextOffset paging", async () => {
    const session = makeSession("leads-page", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const seen: string[] = [];
    let offset = 0;
    for (let guard = 0; guard < TOTAL_LEADS + 5; guard++) {
      const page = await getAvailableLeadsTool.handler(
        GetAvailableLeadsInputSchema.parse({ sessionId: "leads-page", offset }),
        ctx
      );
      expect(page.offset).toBe(offset);
      for (const lead of page.leads) seen.push(lead.id);
      if (page.nextOffset === undefined) {
        expect(page.omittedCount).toBe(0);
        break;
      }
      expect(page.nextOffset).toBeGreaterThan(offset);
      offset = page.nextOffset;
    }

    expect(seen).toHaveLength(TOTAL_LEADS);
    expect(new Set(seen).size).toBe(TOTAL_LEADS);
    for (let i = 0; i < TOTAL_LEADS; i++) {
      expect(seen).toContain(`lead:thread-${i.toString().padStart(2, "0")}`);
    }
  });

  it("reads one lead's full information by leadId without any session side effects", async () => {
    const session = makeSession("leads-read", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeLeadsPack());

    const result = await getAvailableLeadsTool.handler(
      GetAvailableLeadsInputSchema.parse({ sessionId: "leads-read", leadId: "lead:thread-00" }),
      ctx
    );

    // Full, untruncated information and discovery come back.
    expect(result.lead?.id).toBe("lead:thread-00");
    expect(result.lead?.information).toBe(LONG_INFO);
    expect(result.lead?.information.length).toBeGreaterThan(LEAD_HOOK_CHARS);
    expect(result.lead?.discovery.description.length).toBeGreaterThan(0);
    expect(result.lead?.targetSituation.name).toBe("The Unravelling");

    // Read-only: no session write, no LEAD_REVEALED emission, nothing discovered.
    expect(ctx.sessions.save).not.toHaveBeenCalled();
    expect(ctx.eventBus.publish).not.toHaveBeenCalled();
    expect(session.discoveredLeads).toBeUndefined();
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
  const DESC_SENTINEL = "ZZZ_UNIQUE_DOSSIER_TAIL_SENTINEL_ZZZ";
  // ~9.6k chars of body, then a unique sentinel only reachable past the
  // first window — so a continuation must page beyond it to see it.
  const BIG_DESCRIPTION =
    "This NPC has an enormous dossier spanning years of records. ".repeat(160) + DESC_SENTINEL;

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

  it("truncates overlong markdown under the cap and points to a quick_research continuation", async () => {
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
    expect(result.nextOffset).toBeGreaterThan(0);

    // The marker names a self-continuation: quick_research by exact id + type + offset.
    expect(result.markdown).toContain('quick_research with query="npc:the-archivist"');
    expect(result.markdown).toContain('entityType="npc"');
    expect(result.markdown).toContain("offset=");
    // It never points at an unreachable typed getter.
    expect(result.markdown).not.toContain("get_npc");
    expect(result.markdown).not.toContain("get_<type>");
    // The first window stops before the tail sentinel.
    expect(result.markdown).not.toContain(DESC_SENTINEL);
  });

  it("reassembles the full record by following the offset continuation", async () => {
    const session = makeSession("research2", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeResearchPack());

    const MARKER_HEAD = "\n\n_[";
    let assembled = "";
    let offset = 0;
    let windows = 0;
    for (let guard = 0; guard < 20; guard++) {
      const r = await quickResearchTool.handler(
        QuickResearchInputSchema.parse({
          worldPackId: PACK_ID,
          query: "npc:the-archivist",
          entityType: "npc",
          offset,
        }),
        ctx
      );
      expect(r.found).toBe(true);
      windows++;
      if (r.truncated) {
        const idx = r.markdown.lastIndexOf(MARKER_HEAD);
        assembled += r.markdown.slice(0, idx);
        expect(r.nextOffset).toBeGreaterThan(offset);
        offset = r.nextOffset as number;
      } else {
        assembled += r.markdown;
        break;
      }
    }

    // Multiple windows were needed, and concatenating them is lossless.
    expect(windows).toBeGreaterThan(1);
    expect(assembled).toContain(DESC_SENTINEL);
    expect(assembled).toContain(BIG_DESCRIPTION);
  });

  // A call made with includeSecrets=false renders a shorter, player-level
  // record (GM-only sections stripped). The continuation marker must carry
  // includeSecrets=false so the next page resolves that same shorter render
  // — otherwise the offset lands in the longer GM render and the page can
  // surface GM secrets the caller excluded.
  const SECRET_SENTINEL = "ZZZ_GM_ONLY_SECRET_SENTINEL_ZZZ";
  const WITNESS_ID = "npc:the-sealed-witness";

  function makeSecretPack() {
    return {
      id: PACK_ID,
      npcs: {
        [WITNESS_ID]: {
          id: WITNESS_ID,
          name: "The Sealed Witness",
          narrativeRole: "reluctant informant",
          attitude: "wary",
          // ~6k chars of player-visible body — forces a first-window cut
          // while leaving the tail reachable in a single continuation.
          description: "The witness recalls the night in fragments. ".repeat(140),
          personality: "guarded",
          // GM-only: stripped at player access, so it never appears in the
          // includeSecrets=false render at any offset.
          secrets: [`The witness lied about the ledger — ${SECRET_SENTINEL}.`],
        },
      },
    };
  }

  const MARKER_HEAD = "\n\n_[";

  async function reassemble(ctx: ToolContext, includeSecrets: boolean): Promise<string> {
    let assembled = "";
    let offset = 0;
    for (let guard = 0; guard < 20; guard++) {
      const r = await quickResearchTool.handler(
        QuickResearchInputSchema.parse({
          worldPackId: PACK_ID,
          query: WITNESS_ID,
          entityType: "npc",
          includeSecrets,
          offset,
        }),
        ctx
      );
      if (r.truncated) {
        assembled += r.markdown.slice(0, r.markdown.lastIndexOf(MARKER_HEAD));
        offset = r.nextOffset as number;
      } else {
        assembled += r.markdown;
        break;
      }
    }
    return assembled;
  }

  it("page 2 of an includeSecrets=false call follows the flagged marker to the player render, not the GM render", async () => {
    const session = makeSession("research-secret", { worldPackId: PACK_ID } as Partial<SessionState>);
    const { ctx } = makeCtx(session, makeSecretPack());

    // The two renders genuinely differ: the GM render carries the secret,
    // the player render never does.
    const playerFull = await reassemble(ctx, false);
    const gmFull = await reassemble(ctx, true);
    expect(gmFull).toContain(SECRET_SENTINEL);
    expect(playerFull).not.toContain(SECRET_SENTINEL);
    expect(gmFull).not.toBe(playerFull);

    const page1 = await quickResearchTool.handler(
      QuickResearchInputSchema.parse({
        worldPackId: PACK_ID,
        query: WITNESS_ID,
        entityType: "npc",
        includeSecrets: false,
      }),
      ctx
    );
    expect(page1.truncated).toBe(true);
    // The marker carries the non-default flag verbatim.
    expect(page1.markdown).toContain("includeSecrets=false");
    const nextOffset = page1.nextOffset as number;

    // Follow the marker exactly: same flag, the marker's offset.
    const page2 = await quickResearchTool.handler(
      QuickResearchInputSchema.parse({
        worldPackId: PACK_ID,
        query: WITNESS_ID,
        entityType: "npc",
        includeSecrets: false,
        offset: nextOffset,
      }),
      ctx
    );
    const page2Body = page2.truncated
      ? page2.markdown.slice(0, page2.markdown.lastIndexOf(MARKER_HEAD))
      : page2.markdown;

    // Page 2 is exactly the player render's slice at the marker's offset —
    // never the GM render's, and never the excluded secret.
    expect(page2Body).toBe(playerFull.slice(nextOffset, nextOffset + page2Body.length));
    expect(page2Body).not.toContain(SECRET_SENTINEL);
  });
});

describe("cap markers only name reachable, side-effect-free read paths", () => {
  // Mirror of CORE_TOOLS read paths from apps/web/src/lib/active-tools.ts.
  // NOT imported — tools sits below web in the dependency graph. A marker
  // may name the tool that produced the result (a self-continuation is
  // always callable while its result exists) or a CORE lookup tool.
  const ALLOWED_READ_TOOLS = new Set([
    // self-continuations
    "get_available_leads",
    "quick_research",
    "list_characters",
    // CORE_TOOLS read paths
    "get_character",
    "batch_lookup",
  ]);
  const TOOL_TOKEN = /\b(?:get|list|reveal|search|batch|quick)_[a-z]+(?:_[a-z]+)*\b/g;

  async function collectMarkerStrings(): Promise<string[]> {
    const strings: string[] = [];

    // get_available_leads: list page, single-lead read, and empty-pack path.
    const leadsPack = {
      id: PACK_ID,
      situations: {
        "situation:s": {
          id: "situation:s",
          name: "S",
          outgoingLeads: Array.from({ length: 15 }, (_, i) => ({
            id: `lead:${i}`,
            information: `info ${i}`,
            targetSituationId: "situation:s",
            discovery: { method: "location", sourceId: "location:x", description: `desc ${i}` },
            prominence: "available" as const,
          })),
        },
      },
    };
    {
      const session = makeSession("mk-leads", { worldPackId: PACK_ID } as Partial<SessionState>);
      const { ctx } = makeCtx(session, leadsPack);
      const page = await getAvailableLeadsTool.handler(
        GetAvailableLeadsInputSchema.parse({ sessionId: "mk-leads" }),
        ctx
      );
      strings.push(page.message, page.detail);
      const read = await getAvailableLeadsTool.handler(
        GetAvailableLeadsInputSchema.parse({ sessionId: "mk-leads", leadId: "lead:0" }),
        ctx
      );
      strings.push(read.message, read.detail);
    }
    {
      const session = makeSession("mk-empty", {} as Partial<SessionState>);
      const { ctx } = makeCtx(session, { id: PACK_ID });
      const empty = await getAvailableLeadsTool.handler(
        GetAvailableLeadsInputSchema.parse({ sessionId: "mk-empty" }),
        ctx
      );
      strings.push(empty.message, empty.detail);
    }

    // list_characters detail.
    {
      const session = makeSession("mk-chars", {
        characters: {
          "char:a": {
            id: "char:a",
            name: "A",
            hp: { current: 1, max: 1 },
            conditions: [],
          } as unknown as Character,
        },
      } as Partial<SessionState>);
      const { ctx } = makeCtx(session, { id: PACK_ID });
      const list = await listCharactersTool.handler(
        ListCharactersInputSchema.parse({ sessionId: "mk-chars" }),
        ctx
      );
      strings.push(list.detail);
    }

    // quick_research truncation marker (long record forces a marker).
    {
      const pack = {
        id: PACK_ID,
        npcs: {
          "npc:long": {
            id: "npc:long",
            name: "Long One",
            narrativeRole: "r",
            attitude: "wary",
            description: "A very long record. ".repeat(400),
            personality: "x",
          },
        },
      };
      const session = makeSession("mk-research", { worldPackId: PACK_ID } as Partial<SessionState>);
      const { ctx } = makeCtx(session, pack);
      const r = await quickResearchTool.handler(
        QuickResearchInputSchema.parse({ worldPackId: PACK_ID, query: "npc:long", entityType: "npc" }),
        ctx
      );
      strings.push(r.markdown);
    }

    return strings;
  }

  it("every tool a marker names is a self-continuation or a CORE read tool", async () => {
    const strings = await collectMarkerStrings();
    for (const s of strings) {
      for (const token of s.match(TOOL_TOKEN) ?? []) {
        expect(ALLOWED_READ_TOOLS.has(token), `"${token}" not a reachable read path in: ${s}`).toBe(
          true
        );
      }
    }
  });

  it("no marker points at a mutating (reveal_lead) or unreachable (get_situation/get_<type>) path", async () => {
    const strings = await collectMarkerStrings();
    for (const s of strings) {
      expect(s).not.toContain("reveal_lead");
      expect(s).not.toContain("get_situation");
      expect(s).not.toContain("get_npc");
      expect(s).not.toContain("get_<type>");
      expect(s).not.toContain("get_${");
    }
  });
});

describe("entity-resolver id lookup safety", () => {
  const safetyPack = {
    monsters: { goblin: { id: "goblin", name: "Goblin" } },
  } as unknown as WorldContentPack;

  it.each(["__proto__", "constructor", "toString"])(
    "returns found:false for prototype key %s",
    (id) => {
      const result = resolveEntityLookup(safetyPack, { type: "monster", id });
      expect(result.found).toBe(false);
      expect(result.entity).toBeNull();
    }
  );

  it("still resolves a genuine own-key id", () => {
    const result = resolveEntityLookup(safetyPack, { type: "monster", id: "goblin" });
    expect(result.found).toBe(true);
    expect((result.entity as { name: string }).name).toBe("Goblin");
  });
});

describe("capTextWindow never exceeds maxChars", () => {
  const marker = (n: number, r: number) => `\n…[${r} more chars, offset=${n}]`;
  const full = "x".repeat(100);
  const markerLen = marker(full.length, full.length).length;

  it("clamps to maxChars when the marker alone is wider than the cap", () => {
    const w = capTextWindow(full, 0, 10, marker);
    expect(w.text.length).toBeLessThanOrEqual(10);
    expect(w.truncated).toBe(true);
    // No content fit, so paging must resume exactly where it started.
    expect(w.nextOffset).toBe(0);
    expect(w.omittedChars).toBe(100);
  });

  it("holds for every cap, and nextOffset counts only emitted content", () => {
    const caps = [0, 1, 5, markerLen - 1, markerLen, markerLen + 1, markerLen + 20, 99, 100, 500];
    for (const offset of [0, 37]) {
      for (const maxChars of caps) {
        const w = capTextWindow(full, offset, maxChars, marker);
        expect(w.text.length, `maxChars=${maxChars} offset=${offset}`).toBeLessThanOrEqual(
          maxChars
        );
        if (!w.truncated) {
          expect(w.text).toBe(full.slice(offset));
          expect(w.omittedChars).toBe(0);
          expect(w.nextOffset).toBeUndefined();
          continue;
        }
        const next = w.nextOffset ?? -1;
        const emitted = next - offset;
        expect(emitted).toBeGreaterThanOrEqual(0);
        // The emitted content is exactly the prefix of the window up to nextOffset.
        expect(w.text.startsWith(full.slice(offset, next))).toBe(true);
        expect(w.omittedChars).toBe(full.length - next);
        if (maxChars <= markerLen) {
          expect(next).toBe(offset);
        }
      }
    }
  });

  it("leaves normal caps unchanged (content plus full marker)", () => {
    const w = capTextWindow(full, 0, 60, marker);
    const next = w.nextOffset ?? -1;
    expect(next).toBe(60 - markerLen);
    expect(w.text).toBe(full.slice(0, next) + marker(next, 100 - next));
  });
});
