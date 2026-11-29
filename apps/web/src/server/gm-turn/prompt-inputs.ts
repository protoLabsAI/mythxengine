/**
 * Shared GM-turn prompt inputs — the context assembly both play paths need.
 *
 * `docs/frame-loop-audit.md` §1 opened with this: "the frame loop reuses
 * the chat loop's model/tool plumbing but skips almost all of its context
 * assembly." Wave-1 (#558) closed the session snapshot and world summary.
 * This module closes the rest — the derivations that live between the
 * session row and `buildSystemPromptParts`:
 *
 *   - party roster (human players + AI companions)
 *   - companion state summaries with behaviour hints
 *   - active act message count (drives the scene-transition nudge)
 *   - complete story pages (the narrative memory that survives act breaks
 *     and, in frame play, the replay window — see docs/dev/frame-memory.md)
 *   - pacing state
 *   - the acting character's sheet and the current location's facts
 *     (#1291 S2) — per-turn, rendered by `formatTurnFacts`
 *
 * Both `/api/chat` and the frame turn executor call this, so the GM sees
 * the same world on both transports and the two cannot drift apart again
 * without the drift being visible in one place.
 *
 * Deliberately NOT here: anything transport-specific — message history,
 * client tools, streaming, `loadedSkills` (chat replays it from message
 * history; frames have no equivalent record), or the tool context itself.
 */

import type { Character, SessionState } from "@mythxengine/types";
import { connectionId, type WorldContentPack } from "@mythxengine/worlds";
import { getActManager, getStoryPageManager } from "../../lib/sqlite-tool-context";

/**
 * Most story pages one GM prompt carries — the newest, oldest-first.
 *
 * Pages are the only history slab that grows with the session: one per
 * ~8 turns on either play path. Sixteen covers ~128 turns of play at a
 * few thousand tokens; older pages stay in `story_pages` but leave the
 * prompt. Folding them into act-level summaries is the follow-up that
 * would keep that memory without the growth.
 */
export const STORY_PAGE_PROMPT_LIMIT = 16;

/** A companion's loyalty trigger, as persisted on the player snapshot. */
export interface LoyaltyTrigger {
  id: string;
  condition: string;
  effect: "increase" | "decrease" | "betray" | "sacrifice";
  magnitude: number;
  fired: boolean;
}

/** The slice of a persisted player this module reads. */
interface PlayerSnapshot {
  id?: string;
  name?: string;
  controlType?: string;
  characterId?: string;
  role?: string;
  aiPersona?: { playstyle?: string };
  companionState?: {
    loyalty?: {
      toParty?: number;
      hiddenAgenda?: string | null;
      triggers?: LoyaltyTrigger[];
    };
    opinions?: { currentMood?: string; grievances?: string[]; disagreements?: string[] };
  };
}

export interface GMTurnPromptInputs {
  humanPlayers?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    characterId: string;
  }>;
  aiCompanions?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    playstyle: string;
  }>;
  companionStates?: Array<{
    characterId: string;
    characterName: string;
    playstyle: string;
    loyalty: number;
    mood: string;
    grievances: string[];
    disagreements: string[];
    behaviorHint: string;
    loyaltyTriggers?: LoyaltyTrigger[];
  }>;
  actMessageCount?: number;
  activeActNumber?: number;
  storyPages: Array<{
    pageNumber: number;
    actNumber: number;
    title?: string;
    text: string;
    keyEvents?: string[];
    /** Frame-play pages: the committed frame turns summarized. */
    frameTurns?: { first: number; last: number };
  }>;
  /**
   * The acting character's sheet — the fields `get_character` returns,
   * compacted (#1291 S2). Turn-varying, so it renders into the per-turn
   * system block, never the one cached across turns.
   */
  actorSheet?: ActorSheet;
  /**
   * The party's current location — what `quick_research` returns for it,
   * plus the leads visible there (#1291 S2). Per-turn, like `actorSheet`.
   */
  sceneFacts?: SceneFacts;
  pacingState: {
    currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
    tensionLevel: number;
    perPlayerSpotlight: Record<string, { lastSpotlightAt: string; totalBeats: number }>;
    sceneBeatCount: number;
  } | null;
}

/** Most inventory items the actor sheet lists; the rest are counted. */
export const ACTOR_SHEET_ITEM_LIMIT = 12;

/** The acting character's sheet, as the GM needs it to resolve an action. */
export interface ActorSheet {
  characterId: string;
  name: string;
  archetypeId: string;
  hp: { current: number; max: number };
  wounds?: { current: number; max: number };
  stress?: { current: number; max: number };
  trauma: string[];
  armor?: number;
  abilities: Record<string, number>;
  skills: Array<{ name: string; ability: string; bonus: number }>;
  specialAbilities: Array<{ name: string; usage: string; usesRemaining?: number }>;
  conditions: string[];
  /** Key inventory: weapons, armor and gear, equipped items marked. */
  inventory: string[];
  /** Items beyond {@link ACTOR_SHEET_ITEM_LIMIT}, not listed. */
  moreItems: number;
  gold?: number;
}

/** The party's current location, as the GM needs it to frame a scene. */
export interface SceneFacts {
  locationId: string;
  name: string;
  type: string;
  description: string;
  atmosphere: string;
  features: string[];
  npcsPresent: Array<{ id: string; name: string; role: string }>;
  exits: Array<{ id: string; name: string; travel?: string; risk?: string }>;
  /** Obvious/available leads found at this location, not yet discovered. */
  visibleLeads: Array<{ id: string; information: string; discovery: string }>;
}

/**
 * Who acts this turn: the first human player's character, else the only
 * character not held by an AI companion. Frame play is solo, so this is the
 * player's character; with no clear answer there is no sheet.
 */
function actingCharacter(session: Partial<SessionState>): Character | undefined {
  const characters = session.characters ?? {};
  const players = Object.values(session.players ?? {});
  for (const p of players) {
    if (p.controlType !== "human" || !p.characterId) continue;
    const c = characters[p.characterId];
    if (c) return c;
  }
  const aiHeld = new Set(
    players.filter((p) => p.controlType === "ai" && p.characterId).map((p) => p.characterId)
  );
  const candidates = Object.values(characters).filter((c) => !aiHeld.has(c.id));
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** The actor's carried items, equipped ones first. */
function inventoryLines(c: Character): { items: string[]; gold?: number } {
  const inv = c.inventory;
  if (inv?.mode === "itemized") {
    const equipped = new Set(Object.values(inv.equipped ?? {}).filter(Boolean));
    const items = [...inv.items]
      .sort((a, b) => Number(equipped.has(b.id)) - Number(equipped.has(a.id)))
      .map(
        (i) =>
          `${i.name}${i.quantity > 1 ? ` x${i.quantity}` : ""}${equipped.has(i.id) ? " (equipped)" : ""}`
      );
    return { items, gold: inv.gold };
  }
  const eq = inv?.narrative ?? c.equipment;
  const items = [
    ...(eq?.weapons ?? []),
    ...(eq?.armor ? [`${eq.armor} (worn)`] : []),
    ...(eq?.gear ?? []),
  ];
  return { items, ...(inv ? { gold: inv.gold } : {}) };
}

/** Build the acting character's sheet from the session snapshot. */
export function buildActorSheet(session: Partial<SessionState>): ActorSheet | undefined {
  const c = actingCharacter(session);
  if (!c) return undefined;
  const { items, gold } = inventoryLines(c);
  return {
    characterId: c.id,
    name: c.name,
    archetypeId: c.archetypeId,
    hp: c.hp,
    ...(c.wounds ? { wounds: c.wounds } : {}),
    ...(c.stress ? { stress: { current: c.stress.current, max: c.stress.max } } : {}),
    trauma: (c.trauma ?? []).map((t) => t.name),
    ...(typeof c.armor === "number" ? { armor: c.armor } : {}),
    abilities: { ...(c.abilities ?? {}) },
    skills: (c.skills ?? []).map((s) => ({ name: s.name, ability: s.ability, bonus: s.bonus })),
    specialAbilities: (c.specialAbilities ?? []).map((a) => ({
      name: a.name,
      usage: a.usage,
      ...(typeof a.usesRemaining === "number" ? { usesRemaining: a.usesRemaining } : {}),
    })),
    conditions: (c.conditions ?? []).map((cond) => cond.name),
    inventory: items.slice(0, ACTOR_SHEET_ITEM_LIMIT),
    moreItems: Math.max(0, items.length - ACTOR_SHEET_ITEM_LIMIT),
    ...(typeof gold === "number" ? { gold } : {}),
  };
}

/**
 * Build the current location's facts from the session and its world pack.
 * No location set, or one the pack doesn't hold, means no facts.
 */
export function buildSceneFacts(
  session: Partial<SessionState>,
  pack: WorldContentPack | null | undefined
): SceneFacts | undefined {
  const locationId = session.currentLocationId;
  if (!locationId || !pack) return undefined;
  const loc = pack.locations?.[locationId];
  if (!loc) return undefined;

  const npcIds = new Set(loc.npcs ?? []);
  for (const npc of Object.values(pack.npcs ?? {})) {
    if (npc.locations?.includes(locationId)) npcIds.add(npc.id);
  }
  const npcsPresent = [...npcIds].map((id) => {
    const npc = pack.npcs?.[id];
    return { id, name: npc?.name ?? id, role: npc?.narrativeRole ?? "unknown" };
  });

  const exits = (loc.connections ?? []).map((conn) => {
    const id = connectionId(conn);
    const travel = typeof conn === "string" ? undefined : conn.travel || undefined;
    const risk = typeof conn === "string" ? undefined : conn.risk;
    return {
      id,
      name: pack.locations?.[id]?.name ?? id,
      ...(travel ? { travel } : {}),
      ...(risk ? { risk } : {}),
    };
  });

  const flags = new Set(session.flags ?? []);
  const discovered = new Set((session.discoveredLeads ?? []).map((l) => l.leadId));
  const visibleLeads: SceneFacts["visibleLeads"] = [];
  for (const situation of Object.values(pack.situations ?? {})) {
    for (const lead of situation.outgoingLeads ?? []) {
      if (lead.discovery.method !== "location" || lead.discovery.sourceId !== locationId) continue;
      if (lead.prominence !== "obvious" && lead.prominence !== "available") continue;
      if (discovered.has(lead.id)) continue;
      const pre = lead.prerequisites;
      if (pre?.requiredFlags?.some((f) => !flags.has(f))) continue;
      if (pre?.blockedByFlags?.some((f) => flags.has(f))) continue;
      visibleLeads.push({
        id: lead.id,
        information: lead.information,
        discovery: lead.discovery.description,
      });
    }
  }

  return {
    locationId,
    name: loc.name,
    type: loc.type,
    description: loc.description,
    atmosphere: loc.atmosphere,
    features: loc.features ?? [],
    npcsPresent,
    exits,
    visibleLeads,
  };
}

/**
 * Render the actor sheet and scene facts as the per-turn prompt block, with
 * the note that they hold as of the start of the turn — so RESOLVE stops spending whole model
 * steps on `get_character` / `quick_research` for facts the host already
 * sent (#1291 S2). NARRATE and BOOKKEEP reuse the same block after RESOLVE's
 * tool calls, so it says this turn's tool results supersede it (#1304).
 * Empty when neither is known. Turn-varying: it must ride
 * in the per-turn system block, never the cached stable one.
 */
export function formatTurnFacts(
  inputs: Pick<GMTurnPromptInputs, "actorSheet" | "sceneFacts">
): string {
  const { actorSheet: a, sceneFacts: s } = inputs;
  if (!a && !s) return "";
  const lines: string[] = [
    "## CURRENT TURN FACTS",
    "These facts are as of the START of this turn, before this turn's tool calls —",
    "no `get_character` or `quick_research` lookup is needed for them. Look up",
    "only what is not here. The results of this turn's tool calls supersede them:",
    "once a tool changes HP, stress, conditions or location, use the tool result.",
  ];
  if (a) {
    lines.push("", `### Acting character: ${a.name} (id: ${a.characterId}, ${a.archetypeId})`);
    const vitals = [`HP ${a.hp.current}/${a.hp.max}`];
    if (a.wounds) vitals.push(`Wounds ${a.wounds.current}/${a.wounds.max}`);
    if (a.stress) vitals.push(`Stress ${a.stress.current}/${a.stress.max}`);
    if (typeof a.armor === "number") vitals.push(`Armor ${a.armor}`);
    lines.push(`- ${vitals.join(" | ")}`);
    const abilities = Object.entries(a.abilities)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
    if (abilities) lines.push(`- Abilities: ${abilities}`);
    if (a.skills.length > 0) {
      lines.push(
        `- Skills: ${a.skills.map((sk) => `${sk.name} (${sk.ability}) +${sk.bonus}`).join(", ")}`
      );
    }
    if (a.specialAbilities.length > 0) {
      lines.push(
        `- Special abilities: ${a.specialAbilities
          .map(
            (sa) =>
              `${sa.name} (${sa.usage}${typeof sa.usesRemaining === "number" ? `, ${sa.usesRemaining} left` : ""})`
          )
          .join(", ")}`
      );
    }
    lines.push(`- Conditions: ${a.conditions.length > 0 ? a.conditions.join(", ") : "none"}`);
    if (a.trauma.length > 0) lines.push(`- Trauma: ${a.trauma.join(", ")}`);
    if (a.inventory.length > 0) {
      const more = a.moreItems > 0 ? `, +${a.moreItems} more` : "";
      lines.push(`- Inventory: ${a.inventory.join(", ")}${more}`);
    }
    if (typeof a.gold === "number") lines.push(`- Gold: ${a.gold}`);
  }
  if (s) {
    lines.push("", `### Current location: ${s.name} (id: ${s.locationId}, ${s.type})`);
    lines.push(s.description);
    if (s.atmosphere) lines.push(`*${s.atmosphere}*`);
    if (s.features.length > 0) lines.push(`- Features: ${s.features.join("; ")}`);
    lines.push(
      `- NPCs present: ${
        s.npcsPresent.length > 0
          ? s.npcsPresent.map((n) => `${n.name} (id: ${n.id}, ${n.role})`).join(", ")
          : "none"
      }`
    );
    if (s.exits.length > 0) {
      lines.push("- Exits:");
      for (const e of s.exits) {
        const travel = e.travel ? ` — ${e.travel}` : "";
        const risk = e.risk ? ` (risk: ${e.risk})` : "";
        lines.push(`  - ${e.name} (id: ${e.id})${travel}${risk}`);
      }
    }
    if (s.visibleLeads.length > 0) {
      lines.push("- Leads here:");
      for (const l of s.visibleLeads) {
        lines.push(`  - ${l.information} (id: ${l.id}; ${l.discovery})`);
      }
    }
  }
  return lines.join("\n");
}

/**
 * Turn loyalty + mood into the one-line behavioural instruction the prompt
 * shows the GM. Kept as a pure function so the thresholds are testable
 * without standing up a session.
 */
export function describeCompanionBehavior(loyalty: number, mood: string): string {
  let hint: string;
  if (loyalty >= 75) {
    hint = "act loyally and support the party";
  } else if (loyalty >= 50) {
    hint = "cooperate but voice concerns";
  } else if (loyalty >= 25) {
    hint = "act cautiously, prioritise self-interest";
  } else {
    hint = "be uncooperative and may act against party interests";
  }

  if (mood === "angry" || mood === "furious") {
    hint += " — currently angry, may snap or refuse";
  } else if (mood === "frightened" || mood === "scared") {
    hint += " — currently frightened, may hesitate or flee";
  }
  return hint;
}

/**
 * Derive every session-shaped input `buildSystemPromptParts` accepts.
 *
 * Never throws: the act and story-page systems are optional per session,
 * and a GM turn must still run without them. A failure there costs the
 * nudge or the history slab, not the turn.
 */
export async function buildGMTurnPromptInputs(
  sessionId: string,
  sessionSnapshot: Record<string, unknown> | null | undefined,
  options: { worldPack?: WorldContentPack | null } = {}
): Promise<GMTurnPromptInputs> {
  const inputs: GMTurnPromptInputs = { storyPages: [], pacingState: null };

  if (sessionSnapshot) {
    // Best effort, like the act and page loads below: a malformed sheet or
    // pack costs the facts block (the GM falls back to its lookup tools),
    // never the turn.
    try {
      const session = sessionSnapshot as Partial<SessionState>;
      const actorSheet = buildActorSheet(session);
      if (actorSheet) inputs.actorSheet = actorSheet;
      const sceneFacts = buildSceneFacts(session, options.worldPack);
      if (sceneFacts) inputs.sceneFacts = sceneFacts;
    } catch (err) {
      console.warn("[gm-turn] turn-facts build failed:", err);
    }
  }

  if (sessionSnapshot?.players && typeof sessionSnapshot.players === "object") {
    const players = Object.values(sessionSnapshot.players as Record<string, PlayerSnapshot>);
    const chars = sessionSnapshot.characters as Record<string, { name?: string }> | undefined;
    const nameFor = (p: PlayerSnapshot, fallback: string) =>
      chars?.[p.characterId ?? ""]?.name ?? p.name ?? fallback;

    // Every human player, including the GM/host — they hold a character
    // too. Only spectators are excluded.
    inputs.humanPlayers = players
      .filter((p) => p.controlType === "human" && p.role !== "spectator" && p.characterId)
      .map((p) => ({
        playerId: p.id ?? "",
        name: p.name ?? "Unknown",
        characterName: nameFor(p, "Unknown"),
        characterId: p.characterId ?? "",
      }));

    inputs.aiCompanions = players
      .filter((p) => p.controlType === "ai" && p.characterId)
      .map((p) => ({
        playerId: p.id ?? "",
        name: p.name ?? "AI",
        characterName: nameFor(p, "AI"),
        playstyle: p.aiPersona?.playstyle ?? "tactical",
      }));

    const withState = players.filter((p) => p.controlType === "ai" && p.companionState);
    if (withState.length > 0) {
      inputs.companionStates = withState.map((p) => {
        const cs = p.companionState!;
        const loyalty = cs.loyalty?.toParty ?? 50;
        const mood = cs.opinions?.currentMood ?? "neutral";
        return {
          characterId: p.characterId ?? "",
          characterName: nameFor(p, "AI"),
          playstyle: p.aiPersona?.playstyle ?? "tactical",
          loyalty,
          mood,
          grievances: cs.opinions?.grievances ?? [],
          disagreements: cs.opinions?.disagreements ?? [],
          behaviorHint: describeCompanionBehavior(loyalty, mood),
          loyaltyTriggers: cs.loyalty?.triggers,
        };
      });
    }
  }

  try {
    const activeAct = await getActManager().getActiveAct(sessionId);
    inputs.actMessageCount = activeAct?.messageCount;
    inputs.activeActNumber = activeAct?.actNumber;
  } catch {
    // Act system not initialised for this session — no transition nudge.
  }

  try {
    // The history visible to the model is only the active act (chat) or
    // the last few frames (frame play), so without pages the GM loses
    // narrative memory at every act break and beyond the replay window.
    // `listCompleteForSession` filters pending/failed pages out.
    const pages = await getStoryPageManager().listCompleteForSession(sessionId);
    inputs.storyPages = pages.slice(-STORY_PAGE_PROMPT_LIMIT).map((p) => ({
      pageNumber: p.pageNumber,
      actNumber: p.actNumber,
      title: p.title,
      text: p.text,
      keyEvents: p.keyEvents,
      ...(p.frameTurns ? { frameTurns: p.frameTurns } : {}),
    }));
  } catch (err) {
    console.warn("[gm-turn] story-page load failed:", err);
  }

  inputs.pacingState =
    (sessionSnapshot?.pacingState as GMTurnPromptInputs["pacingState"] | undefined) ?? null;

  return inputs;
}
