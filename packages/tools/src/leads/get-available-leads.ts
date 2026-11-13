/**
 * Get Available Leads Tool (Shared)
 *
 * List leads that are currently available for discovery.
 */

import { z } from "zod";
import { defineSharedTool, type GameTime } from "@mythxengine/types";
import { type Lead, getSituations, getAllLeads } from "./helpers.js";
import { oneLineHook } from "../shared/result-caps.js";

/**
 * Most leads returned in one page. The result is re-sent on every later
 * step of a frame turn, so the list is paged to a compact window; the GM
 * narrows the rest with the location/npc/prominence filters, or walks
 * `offset`/`nextOffset` for the next page.
 */
export const MAX_AVAILABLE_LEADS = 10;

/** Max characters of a lead's `information` kept as a one-line hook. */
export const LEAD_HOOK_CHARS = 160;

/**
 * The side-effect-free, in-frame path to one lead's full information.
 * Named by every summary and marker — never `reveal_lead` (it mutates the
 * session) nor `get_situation` (absent from the gameplay tool set).
 */
const LEAD_DETAIL_HINT =
  "Full information for one lead: call get_available_leads with leadId=<id> (read-only; does not reveal it to players).";

/**
 * Input schema for get_available_leads
 */
export const GetAvailableLeadsInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  leadId: z
    .string()
    .optional()
    .describe(
      "Read one lead's full information and discovery in place (read-only; does not reveal it to players). Omit to list."
    ),
  locationId: z.string().optional().describe("Filter by location ID"),
  npcId: z.string().optional().describe("Filter by NPC source ID"),
  prominence: z
    .enum(["obvious", "available", "hidden", "obscured"])
    .optional()
    .describe("Filter by prominence level"),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .default(0)
    .describe("Index of the first lead to return, for paging (default 0)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_AVAILABLE_LEADS)
    .optional()
    .default(MAX_AVAILABLE_LEADS)
    .describe(
      `Max leads returned in one page (1..${MAX_AVAILABLE_LEADS}, default ${MAX_AVAILABLE_LEADS}).`
    ),
});

export type GetAvailableLeadsInput = z.infer<typeof GetAvailableLeadsInputSchema>;

/** The discovery mechanics kept in full for every shown lead. */
export interface LeadDiscovery {
  /** How the lead is discovered (location/npc/item/...). */
  method: string;
  /** The location/NPC/item the discovery hangs off, when any. */
  sourceId?: string;
  /** How the discovery plays out in the fiction. */
  description: string;
  /** The test to roll to discover it, when one is required. */
  test?: { ability: string; difficulty: number; skill?: string };
}

/** Compact, fixed-shape summary of one available lead. */
export interface LeadSummary {
  id: string;
  targetSituation: {
    id: string;
    name: string;
  };
  /** One-line preview of the lead's information. Full text via leadId. */
  hook: string;
  prominence: string;
  /** Full discovery mechanics — kept so the GM knows what to roll. */
  discovery: LeadDiscovery;
}

/** One lead with its full, untruncated information (the `leadId` read). */
export interface LeadDetail extends LeadSummary {
  information: string;
}

/**
 * Output type for get_available_leads
 */
export interface GetAvailableLeadsOutput {
  message: string;
  leads: LeadSummary[];
  /** One lead's full detail, present only when `leadId` was given and available. */
  lead?: LeadDetail;
  /** Leads matching the filters, before paging. */
  availableCount: number;
  /** Index of the first returned lead. */
  offset: number;
  /** Page size used. */
  limit: number;
  /** How many available leads remain after this page. */
  omittedCount: number;
  /** Offset to request next, present only when leads remain. */
  nextOffset?: number;
  discoveredCount: number;
  totalCount: number;
  /** Where to read the full information this summary drops. */
  detail: string;
}

/** Keep the full discovery mechanics; drop no part of them. */
function toDiscovery(lead: Lead): LeadDiscovery {
  const { method, sourceId, description, test } = lead.discovery;
  return {
    method,
    ...(sourceId ? { sourceId } : {}),
    description,
    ...(test
      ? {
          test: {
            ability: test.ability,
            difficulty: test.difficulty,
            ...(test.skill ? { skill: test.skill } : {}),
          },
        }
      : {}),
  };
}

/** Build a summary: full discovery, one-line hook for the prose. */
function toSummary(lead: Lead, situationMap: Map<string, string>): LeadSummary {
  return {
    id: lead.id,
    targetSituation: {
      id: lead.targetSituationId,
      name: situationMap.get(lead.targetSituationId) || "Unknown",
    },
    hook: oneLineHook(lead.information, LEAD_HOOK_CHARS),
    prominence: lead.prominence,
    discovery: toDiscovery(lead),
  };
}

/** Build the full-detail read: the summary plus the untruncated information. */
function toDetail(lead: Lead, situationMap: Map<string, string>): LeadDetail {
  return { ...toSummary(lead, situationMap), information: lead.information };
}

/**
 * Check if a lead's prerequisites are met
 */
function checkPrerequisites(
  lead: Lead,
  flags: string[],
  gameTime: GameTime
): { available: boolean; reason?: string } {
  if (!lead.prerequisites) {
    return { available: true };
  }

  // Check required flags
  if (lead.prerequisites.requiredFlags) {
    for (const flag of lead.prerequisites.requiredFlags) {
      if (!flags.includes(flag)) {
        return { available: false, reason: `Missing required flag: ${flag}` };
      }
    }
  }

  // Check blocked flags
  if (lead.prerequisites.blockedByFlags) {
    for (const flag of lead.prerequisites.blockedByFlags) {
      if (flags.includes(flag)) {
        return { available: false, reason: `Blocked by flag: ${flag}` };
      }
    }
  }

  // Check time window
  if (lead.prerequisites.timeWindow) {
    const { after, before } = lead.prerequisites.timeWindow;

    if (after) {
      if (gameTime.day < after.day || (gameTime.day === after.day && gameTime.hour < after.hour)) {
        return {
          available: false,
          reason: `Not yet available (after Day ${after.day}, ${after.hour}:00)`,
        };
      }
    }

    if (before) {
      if (
        gameTime.day > before.day ||
        (gameTime.day === before.day && gameTime.hour >= before.hour)
      ) {
        return {
          available: false,
          reason: `No longer available (before Day ${before.day}, ${before.hour}:00)`,
        };
      }
    }
  }

  return { available: true };
}

/**
 * Get available leads tool definition
 */
export const getAvailableLeadsTool = defineSharedTool({
  name: "get_available_leads",
  description:
    "List leads that are currently available for discovery. Filter by location, NPC, or prominence.",
  inputSchema: GetAvailableLeadsInputSchema,

  handler: async (input, ctx): Promise<GetAvailableLeadsOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = await getSituations(ctx, session);
    const situationMap = new Map(situations.map((s) => [s.id, s.name]));

    if (situations.length === 0) {
      return {
        message:
          "No situations found. The session needs a world pack with situations, or generated situations.",
        leads: [],
        availableCount: 0,
        offset: input.offset,
        limit: input.limit,
        omittedCount: 0,
        discoveredCount: 0,
        totalCount: 0,
        detail: LEAD_DETAIL_HINT,
      };
    }

    const allLeads = getAllLeads(situations);
    const discoveredIds = (session.discoveredLeads || []).map((d) => d.leadId);

    // A lead is readable/listable only while undiscovered and unlocked.
    const isAvailable = (lead: Lead): boolean =>
      !discoveredIds.includes(lead.id) &&
      checkPrerequisites(lead, session.flags, session.gameTime).available;

    // Single-lead full-detail read — side-effect free. Still gated on
    // availability, so a discovered or locked lead is not readable here.
    if (input.leadId !== undefined) {
      const lead = allLeads.find((l) => l.id === input.leadId);
      const available = !!lead && isAvailable(lead);
      return {
        message: available ? `Lead ${input.leadId}` : `Lead not available: ${input.leadId}`,
        leads: [],
        ...(available && lead ? { lead: toDetail(lead, situationMap) } : {}),
        availableCount: available ? 1 : 0,
        offset: input.offset,
        limit: input.limit,
        omittedCount: 0,
        discoveredCount: discoveredIds.length,
        totalCount: allLeads.length,
        detail: LEAD_DETAIL_HINT,
      };
    }

    // List path: filter, then page.
    const availableLeads = allLeads.filter((lead) => {
      if (!isAvailable(lead)) {
        return false;
      }

      // Apply filters
      if (input.prominence && lead.prominence !== input.prominence) {
        return false;
      }

      // Filter by location - simplified single conditional
      if (
        input.locationId &&
        (lead.discovery.method !== "location" || lead.discovery.sourceId !== input.locationId)
      ) {
        return false;
      }

      // Filter by NPC - simplified single conditional
      if (
        input.npcId &&
        (lead.discovery.method !== "npc" || lead.discovery.sourceId !== input.npcId)
      ) {
        return false;
      }

      return true;
    });

    // Page the list: the full result is re-sent on every step of the turn.
    const { offset, limit } = input;
    const page = availableLeads.slice(offset, offset + limit);
    const omittedCount = Math.max(0, availableLeads.length - (offset + page.length));
    const nextOffset = omittedCount > 0 ? offset + page.length : undefined;

    const leads: LeadSummary[] = page.map((lead) => toSummary(lead, situationMap));

    const pageNote =
      nextOffset !== undefined
        ? ` — call get_available_leads with offset=${nextOffset} for ${omittedCount} more`
        : "";

    return {
      message: `${leads.length} of ${availableLeads.length} lead(s) available${pageNote}`,
      leads,
      availableCount: availableLeads.length,
      offset,
      limit,
      omittedCount,
      ...(nextOffset !== undefined ? { nextOffset } : {}),
      discoveredCount: discoveredIds.length,
      totalCount: allLeads.length,
      detail: LEAD_DETAIL_HINT,
    };
  },
});
