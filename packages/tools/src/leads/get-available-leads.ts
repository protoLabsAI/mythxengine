/**
 * Get Available Leads Tool (Shared)
 *
 * List leads that are currently available for discovery.
 */

import { z } from "zod";
import { defineSharedTool, type GameTime } from "@mythxengine/types";
import { type Lead, getSituations, getAllLeads } from "./helpers.js";
import { capList, oneLineHook } from "../shared/result-caps.js";

/**
 * Input schema for get_available_leads
 */
export const GetAvailableLeadsInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  locationId: z.string().optional().describe("Filter by location ID"),
  npcId: z.string().optional().describe("Filter by NPC source ID"),
  prominence: z
    .enum(["obvious", "available", "hidden", "obscured"])
    .optional()
    .describe("Filter by prominence level"),
});

export type GetAvailableLeadsInput = z.infer<typeof GetAvailableLeadsInputSchema>;

/**
 * Most leads returned in one call. The result is re-sent on every later
 * step of a frame turn, so the list is capped to a compact page; the GM
 * narrows the rest with the location/npc/prominence filters.
 */
export const MAX_AVAILABLE_LEADS = 10;

/** Max characters of a lead's `information` kept as a one-line hook. */
export const LEAD_HOOK_CHARS = 160;

/** Compact, fixed-shape summary of one available lead. */
export interface LeadSummary {
  id: string;
  targetSituation: {
    id: string;
    name: string;
  };
  /** One-line preview of the lead's information (full text via reveal_lead). */
  hook: string;
  prominence: string;
  /** How the lead is discovered (location/npc/item/...). */
  discoveryMethod: string;
  /** The location/NPC/item the discovery hangs off, when any. */
  discoverySourceId?: string;
  requiresTest: boolean;
}

/**
 * Output type for get_available_leads
 */
export interface GetAvailableLeadsOutput {
  message: string;
  leads: LeadSummary[];
  /** Leads matching the filters before the display cap. */
  availableCount: number;
  /** How many available leads were dropped past the display cap. */
  omittedCount: number;
  discoveredCount: number;
  totalCount: number;
  /** Where to get the detail this summary drops. */
  detail: string;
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
    if (situations.length === 0) {
      return {
        message:
          "No situations found. The session needs a world pack with situations, or generated situations.",
        leads: [],
        availableCount: 0,
        omittedCount: 0,
        discoveredCount: 0,
        totalCount: 0,
        detail:
          "Full discovery text and target: reveal_lead by lead id, or get_situation with a lead's targetSituation.id.",
      };
    }

    const allLeads = getAllLeads(situations);
    const discoveredIds = (session.discoveredLeads || []).map((d) => d.leadId);

    // Filter leads
    const availableLeads = allLeads.filter((lead) => {
      // Skip already discovered
      if (discoveredIds.includes(lead.id)) {
        return false;
      }

      // Check prerequisites
      const prereqCheck = checkPrerequisites(lead, session.flags, session.gameTime);
      if (!prereqCheck.available) {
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

    // Get target situation names for context
    const situationMap = new Map(situations.map((s) => [s.id, s.name]));

    // Cap the list: the full result is re-sent on every step of the turn.
    const { items: shown, omittedCount } = capList(availableLeads, MAX_AVAILABLE_LEADS);

    const leads: LeadSummary[] = shown.map((lead) => ({
      id: lead.id,
      targetSituation: {
        id: lead.targetSituationId,
        name: situationMap.get(lead.targetSituationId) || "Unknown",
      },
      hook: oneLineHook(lead.information, LEAD_HOOK_CHARS),
      prominence: lead.prominence,
      discoveryMethod: lead.discovery.method,
      ...(lead.discovery.sourceId ? { discoverySourceId: lead.discovery.sourceId } : {}),
      requiresTest: !!lead.discovery.test,
    }));

    const omittedNote =
      omittedCount > 0
        ? ` (${omittedCount} more — narrow with the location, npc, or prominence filter)`
        : "";

    return {
      message: `${leads.length} of ${availableLeads.length} lead(s) available${omittedNote}`,
      leads,
      availableCount: availableLeads.length,
      omittedCount,
      discoveredCount: discoveredIds.length,
      totalCount: allLeads.length,
      detail:
        "Full discovery text and target: reveal_lead by lead id, or get_situation with a lead's targetSituation.id.",
    };
  },
});
