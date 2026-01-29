/**
 * Lead/Clue Discovery Tools
 *
 * Tools for managing leads (clues) during gameplay.
 * Based on The Alexandrian's Three Clue Rule and node-based design.
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime, DiscoveredLead } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const GetAvailableLeadsInput = z.object({
  sessionId: z.string(),
  locationId: z.string().optional().describe("Filter by location"),
  npcId: z.string().optional().describe("Filter by NPC source"),
  prominence: z.enum(["obvious", "available", "hidden", "obscured"]).optional(),
});

const RevealLeadInput = z.object({
  sessionId: z.string(),
  leadId: z.string(),
  discoveryMethod: z.string(),
  discoveryContext: z.string().optional(),
});

const SearchLeadsInput = z.object({
  sessionId: z.string(),
  query: z.string(),
});

const GetDiscoveredLeadsInput = z.object({
  sessionId: z.string(),
});

const SuggestLeadOpportunityInput = z.object({
  sessionId: z.string(),
  targetSituationId: z.string(),
});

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
 * Lead type from generated content
 */
interface Lead {
  id: string;
  information: string;
  targetSituationId: string;
  discovery: {
    method: string;
    sourceId?: string;
    description: string;
    test?: {
      ability: string;
      difficulty: number;
      skill?: string;
    };
  };
  prominence: "obvious" | "available" | "hidden" | "obscured";
  prerequisites?: {
    requiredFlags?: string[];
    blockedByFlags?: string[];
    timeWindow?: {
      after?: { day: number; hour: number };
      before?: { day: number; hour: number };
    };
  };
  gmNotes?: string;
}

/**
 * Situation type from generated content
 */
interface Situation {
  id: string;
  name: string;
  description: string;
  outgoingLeads: Lead[];
  entryPoints: {
    incomingLeadIds: string[];
    directDiscovery: Array<{
      method: string;
      description: string;
      locationId?: string;
      npcId?: string;
    }>;
    minimumLeadsTarget: number;
  };
}

/**
 * Get all situations from generated content
 */
function getSituations(session: { generation?: { generatedContent: { situations: unknown[] } } }): Situation[] {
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
        return { available: false, reason: `Not yet available (after Day ${after.day}, ${after.hour}:00)` };
      }
    }

    if (before) {
      if (gameTime.day > before.day || (gameTime.day === before.day && gameTime.hour >= before.hour)) {
        return { available: false, reason: `No longer available (before Day ${before.day}, ${before.hour}:00)` };
      }
    }
  }

  return { available: true };
}

/**
 * get_available_leads tool
 */
export const getAvailableLeadsTool: MCPToolEntry = {
  name: "get_available_leads",
  description: "List leads that are currently available for discovery. Filter by location, NPC, or prominence.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      locationId: { type: "string", description: "Filter by location ID" },
      npcId: { type: "string", description: "Filter by NPC source ID" },
      prominence: {
        type: "string",
        enum: ["obvious", "available", "hidden", "obscured"],
        description: "Filter by prominence level",
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetAvailableLeadsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = getSituations(session);
    if (situations.length === 0) {
      return {
        message: "No situations found. Generate situations first.",
        leads: [],
      };
    }

    const allLeads = getAllLeads(situations);
    const discoveredIds = (session.discoveredLeads || []).map(d => d.leadId);

    // Filter leads
    const availableLeads = allLeads.filter(lead => {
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

      if (input.locationId && lead.discovery.sourceId !== input.locationId) {
        // Also check if method is "location" and sourceId matches
        if (lead.discovery.method !== "location" || lead.discovery.sourceId !== input.locationId) {
          return false;
        }
      }

      if (input.npcId && lead.discovery.sourceId !== input.npcId) {
        if (lead.discovery.method !== "npc" || lead.discovery.sourceId !== input.npcId) {
          return false;
        }
      }

      return true;
    });

    // Get target situation names for context
    const situationMap = new Map(situations.map(s => [s.id, s.name]));

    const leads = availableLeads.map(lead => ({
      id: lead.id,
      targetSituation: {
        id: lead.targetSituationId,
        name: situationMap.get(lead.targetSituationId) || "Unknown",
      },
      information: lead.information,
      prominence: lead.prominence,
      discovery: lead.discovery,
      requiresTest: !!lead.discovery.test,
    }));

    return {
      message: `${leads.length} lead(s) available`,
      leads,
      discoveredCount: discoveredIds.length,
      totalCount: allLeads.length,
    };
  },
};

/**
 * reveal_lead tool
 */
export const revealLeadTool: MCPToolEntry = {
  name: "reveal_lead",
  description: "Mark a lead as discovered by the players.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      leadId: { type: "string", description: "Lead ID to reveal" },
      discoveryMethod: { type: "string", description: "How it was discovered" },
      discoveryContext: { type: "string", description: "Additional context about discovery" },
    },
    required: ["sessionId", "leadId", "discoveryMethod"],
  },
  handler: async (args: unknown) => {
    const input = RevealLeadInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = getSituations(session);
    const allLeads = getAllLeads(situations);
    const lead = allLeads.find(l => l.id === input.leadId);

    if (!lead) {
      throw new Error(`Lead not found: ${input.leadId}`);
    }

    // Initialize discoveredLeads if needed
    if (!session.discoveredLeads) {
      session.discoveredLeads = [];
    }

    // Check if already discovered
    if (session.discoveredLeads.some(d => d.leadId === input.leadId)) {
      return {
        message: "Lead already discovered",
        lead: {
          id: lead.id,
          information: lead.information,
          targetSituationId: lead.targetSituationId,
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
    await sessionManager.save(session);

    // Get target situation name
    const targetSituation = situations.find(s => s.id === lead.targetSituationId);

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
};

/**
 * search_leads tool
 */
export const searchLeadsTool: MCPToolEntry = {
  name: "search_leads",
  description: "Search for leads by keyword across all lead information.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      query: { type: "string", description: "Search query" },
    },
    required: ["sessionId", "query"],
  },
  handler: async (args: unknown) => {
    const input = SearchLeadsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = getSituations(session);
    const allLeads = getAllLeads(situations);
    const discoveredIds = (session.discoveredLeads || []).map(d => d.leadId);

    const queryLower = input.query.toLowerCase();

    const matches = allLeads.filter(lead => {
      return (
        lead.information.toLowerCase().includes(queryLower) ||
        lead.discovery.description.toLowerCase().includes(queryLower) ||
        (lead.gmNotes && lead.gmNotes.toLowerCase().includes(queryLower))
      );
    });

    const situationMap = new Map(situations.map(s => [s.id, s.name]));

    const results = matches.map(lead => ({
      id: lead.id,
      information: lead.information,
      targetSituation: {
        id: lead.targetSituationId,
        name: situationMap.get(lead.targetSituationId) || "Unknown",
      },
      prominence: lead.prominence,
      discoveryMethod: lead.discovery.method,
      alreadyDiscovered: discoveredIds.includes(lead.id),
    }));

    return {
      message: `Found ${results.length} lead(s) matching '${input.query}'`,
      results,
    };
  },
};

/**
 * get_discovered_leads tool
 */
export const getDiscoveredLeadsTool: MCPToolEntry = {
  name: "get_discovered_leads",
  description: "List all leads that players have discovered.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetDiscoveredLeadsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.discoveredLeads || session.discoveredLeads.length === 0) {
      return {
        message: "No leads discovered yet",
        leads: [],
      };
    }

    const situations = getSituations(session);
    const situationMap = new Map(situations.map(s => [s.id, s.name]));

    const leads = session.discoveredLeads.map(d => ({
      id: d.leadId,
      information: d.information,
      targetSituation: {
        id: d.targetSituationId,
        name: situationMap.get(d.targetSituationId) || "Unknown",
      },
      discoveredAt: formatGameTime(d.discoveredAt),
      discoveryMethod: d.discoveryMethod,
      discoveryContext: d.discoveryContext,
    }));

    return {
      message: `${leads.length} lead(s) discovered`,
      leads,
    };
  },
};

/**
 * suggest_lead_opportunity tool
 */
export const suggestLeadOpportunityTool: MCPToolEntry = {
  name: "suggest_lead_opportunity",
  description: "Suggest ways to naturally surface leads pointing to a target situation. Supports the Three Clue Rule.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      targetSituationId: { type: "string", description: "Situation ID to find leads for" },
    },
    required: ["sessionId", "targetSituationId"],
  },
  handler: async (args: unknown) => {
    const input = SuggestLeadOpportunityInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const situations = getSituations(session);
    const targetSituation = situations.find(s => s.id === input.targetSituationId);

    if (!targetSituation) {
      throw new Error(`Situation not found: ${input.targetSituationId}`);
    }

    const discoveredIds = (session.discoveredLeads || []).map(d => d.leadId);

    // Find all leads pointing to this situation
    const leadsToTarget: Array<{
      lead: Lead;
      sourceSituation: Situation;
      status: "discovered" | "available" | "blocked";
      blockReason?: string;
    }> = [];

    for (const situation of situations) {
      for (const lead of situation.outgoingLeads || []) {
        if (lead.targetSituationId === input.targetSituationId) {
          const isDiscovered = discoveredIds.includes(lead.id);
          const prereqCheck = checkPrerequisites(lead, session.flags, session.gameTime);

          leadsToTarget.push({
            lead,
            sourceSituation: situation,
            status: isDiscovered ? "discovered" : prereqCheck.available ? "available" : "blocked",
            blockReason: prereqCheck.reason,
          });
        }
      }
    }

    // Also include direct discovery methods
    const directDiscovery = targetSituation.entryPoints.directDiscovery.map(d => ({
      method: d.method,
      description: d.description,
      locationId: d.locationId,
      npcId: d.npcId,
    }));

    // Calculate Three Clue Rule status
    const availableEntryPoints = leadsToTarget.filter(l => l.status === "available").length + directDiscovery.length;
    const threeClueStatus = availableEntryPoints >= 3 ? "satisfied" : availableEntryPoints >= 2 ? "adequate" : "at_risk";

    // Generate suggestions
    const suggestions: string[] = [];

    // Suggest available leads
    const availableLeads = leadsToTarget.filter(l => l.status === "available");
    for (const { lead, sourceSituation } of availableLeads.slice(0, 3)) {
      if (lead.discovery.method === "npc") {
        suggestions.push(`NPC can mention: "${lead.information}" (from ${sourceSituation.name})`);
      } else if (lead.discovery.method === "location") {
        suggestions.push(`At location, players can find: ${lead.discovery.description}`);
      } else if (lead.discovery.method === "observation") {
        suggestions.push(`Players might notice: ${lead.discovery.description}`);
      } else {
        suggestions.push(`Via ${lead.discovery.method}: ${lead.discovery.description}`);
      }
    }

    // Suggest direct discovery
    for (const d of directDiscovery.slice(0, 2)) {
      suggestions.push(`Direct discovery via ${d.method}: ${d.description}`);
    }

    return {
      targetSituation: {
        id: targetSituation.id,
        name: targetSituation.name,
      },
      threeClueRule: {
        status: threeClueStatus,
        availableEntryPoints,
        minimumTarget: targetSituation.entryPoints.minimumLeadsTarget,
        message: threeClueStatus === "satisfied"
          ? "Three Clue Rule satisfied - multiple paths to discovery"
          : threeClueStatus === "adequate"
            ? "Two entry points available - consider adding another"
            : "At risk - players may get stuck without more leads",
      },
      leads: leadsToTarget.map(({ lead, sourceSituation, status, blockReason }) => ({
        id: lead.id,
        fromSituation: sourceSituation.name,
        prominence: lead.prominence,
        discoveryMethod: lead.discovery.method,
        discoveryDescription: lead.discovery.description,
        status,
        blockReason,
      })),
      directDiscovery,
      suggestions,
    };
  },
};

export const leadTools = [
  getAvailableLeadsTool,
  revealLeadTool,
  searchLeadsTool,
  getDiscoveredLeadsTool,
  suggestLeadOpportunityTool,
];
