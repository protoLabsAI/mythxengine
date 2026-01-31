/**
 * Reveal Lead Tool (Shared)
 *
 * Mark a lead as discovered by the players.
 */

import { z } from "zod";
import { defineSharedTool, type GameTime, type DiscoveredLead } from "@rpg-mcp/types";
import { EventTypes } from "../events/channels.js";
import { emitGMEvent } from "../events/emitters.js";

/**
 * Input schema for reveal_lead
 */
export const RevealLeadInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  leadId: z.string().describe("Lead ID to reveal"),
  discoveryMethod: z.string().describe("How it was discovered"),
  discoveryContext: z
    .string()
    .optional()
    .describe("Additional context about discovery"),
});

export type RevealLeadInput = z.infer<typeof RevealLeadInputSchema>;

/**
 * Lead type from generated content
 */
interface Lead {
  id: string;
  information: string;
  targetSituationId: string;
}

/**
 * Situation type from generated content
 */
interface Situation {
  id: string;
  name: string;
  outgoingLeads: Lead[];
}

/**
 * Output type for reveal_lead
 */
export interface RevealLeadOutput {
  message: string;
  lead: {
    id: string;
    information: string;
    targetSituation?: {
      id: string;
      name: string;
    };
  };
  discoveredAt?: string;
  discoveryMethod?: string;
  totalDiscovered?: number;
  alreadyDiscovered?: boolean;
}

/**
 * Format game time as human-readable string
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Get all situations from generated content
 */
function getSituations(session: {
  generation?: { generatedContent: { situations: unknown[] } };
}): Situation[] {
  if (!session.generation?.generatedContent?.situations) {
    return [];
  }
  return session.generation.generatedContent.situations as Situation[];
}

/**
 * Get all leads across all situations
 */
function getAllLeads(situations: Situation[]): Lead[] {
  const leads: Lead[] = [];
  for (const situation of situations) {
    if (situation.outgoingLeads) {
      leads.push(...situation.outgoingLeads);
    }
  }
  return leads;
}

/**
 * Reveal lead tool definition
 */
export const revealLeadTool = defineSharedTool({
  name: "reveal_lead",
  description: "Mark a lead as discovered by the players.",
  inputSchema: RevealLeadInputSchema,
  emits: [EventTypes.LEAD_REVEALED],

  handler: async (input, ctx): Promise<RevealLeadOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = getSituations(session);
    const allLeads = getAllLeads(situations);
    const lead = allLeads.find((l) => l.id === input.leadId);

    if (!lead) {
      throw new Error(`Lead not found: ${input.leadId}`);
    }

    // Initialize discoveredLeads if needed
    if (!session.discoveredLeads) {
      session.discoveredLeads = [];
    }

    // Check if already discovered
    if (session.discoveredLeads.some((d) => d.leadId === input.leadId)) {
      return {
        message: "Lead already discovered",
        lead: {
          id: lead.id,
          information: lead.information,
        },
        alreadyDiscovered: true,
      };
    }

    // Record discovery
    const discovered: DiscoveredLead = {
      leadId: lead.id,
      targetSituationId: lead.targetSituationId,
      discoveredAt: { ...session.gameTime },
      discoveryMethod: input.discoveryMethod,
      discoveryContext: input.discoveryContext,
      information: lead.information,
    };

    session.discoveredLeads.push(discovered);
    await ctx.sessions.save(session);

    // Get target situation name
    const targetSituation = situations.find(
      (s) => s.id === lead.targetSituationId
    );

    // Emit lead revealed event
    emitGMEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.LEAD_REVEALED,
      {
        leadId: lead.id,
        targetSituationId: lead.targetSituationId,
        discoveryMethod: input.discoveryMethod,
      },
      "reveal_lead"
    );

    return {
      message: "Lead discovered!",
      lead: {
        id: lead.id,
        information: lead.information,
        targetSituation: {
          id: lead.targetSituationId,
          name: targetSituation?.name || "Unknown",
        },
      },
      discoveredAt: formatGameTime(session.gameTime),
      discoveryMethod: input.discoveryMethod,
      totalDiscovered: session.discoveredLeads.length,
    };
  },
});
