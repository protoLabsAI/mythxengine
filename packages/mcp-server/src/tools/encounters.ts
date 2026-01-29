/**
 * Encounter Builder Tools
 *
 * On-demand encounter generation and management.
 * Supports the Alexandrian principle: "Build toolkits you can deploy flexibly."
 */

import { z } from "zod";
import type { MCPToolEntry } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Difficulty levels
const DIFFICULTIES = ["easy", "medium", "hard", "deadly"] as const;
type Difficulty = typeof DIFFICULTIES[number];

// Encounter types
const ENCOUNTER_TYPES = ["combat", "social", "puzzle", "environmental"] as const;

// Input schemas
const GenerateEncounterInput = z.object({
  sessionId: z.string(),
  difficulty: z.enum(DIFFICULTIES).describe("How challenging the encounter should be"),
  type: z.enum(ENCOUNTER_TYPES).default("combat").describe("Type of encounter"),
  locationId: z.string().optional().describe("Use location-appropriate content"),
  theme: z.string().optional().describe("Theme like 'ambush', 'negotiation', 'chase'"),
  includeMonsterIds: z.array(z.string()).optional().describe("Force specific monsters"),
  excludeMonsterIds: z.array(z.string()).optional().describe("Exclude these monsters"),
});

const ScaleEncounterInput = z.object({
  sessionId: z.string(),
  encounterId: z.string(),
  targetDifficulty: z.enum(DIFFICULTIES),
  method: z.enum(["add_monsters", "remove_monsters", "adjust_hp", "add_minions"]).default("add_monsters"),
});

const GetEncounterSuggestionsInput = z.object({
  sessionId: z.string(),
  locationId: z.string().optional(),
  situationId: z.string().optional(),
  mood: z.string().optional(),
  limit: z.number().min(1).max(10).default(5),
});

/**
 * Monster interface from generated content
 */
interface Monster {
  id: string;
  name: string;
  description: string;
  threatTier: "minion" | "standard" | "elite" | "boss";
  hp: number;
  abilities: { STR: number; AGI: number; WIT: number; CON: number };
  attacks: Array<{ name: string; damage: string; ability: string }>;
  tags?: string[];
  tactics?: string;
}

/**
 * Location interface
 */
interface Location {
  id: string;
  name: string;
  type: string;
  encounters: string[];
  atmosphere: string;
}

/**
 * Encounter interface from generated content
 */
interface Encounter {
  id: string;
  name: string;
  description: string;
  type: string;
  difficulty: string;
  monsters?: Array<{ monsterId: string; count: number }>;
  setup?: string;
  tactics?: string;
}

/**
 * Get monsters from session
 */
function getMonsters(session: { generation?: { generatedContent: { monsters: unknown[] } } }): Monster[] {
  if (!session.generation?.generatedContent?.monsters) {
    return [];
  }
  return session.generation.generatedContent.monsters as Monster[];
}

/**
 * Get locations from session
 */
function getLocations(session: { generation?: { generatedContent: { locations: unknown[] } } }): Location[] {
  if (!session.generation?.generatedContent?.locations) {
    return [];
  }
  return session.generation.generatedContent.locations as Location[];
}

/**
 * Get encounters from session
 */
function getEncounters(session: { generation?: { generatedContent: { encounters: unknown[] } } }): Encounter[] {
  if (!session.generation?.generatedContent?.encounters) {
    return [];
  }
  return session.generation.generatedContent.encounters as Encounter[];
}

/**
 * Calculate threat value for a monster
 */
function getThreatValue(monster: Monster): number {
  const tierValues = { minion: 1, standard: 2, elite: 4, boss: 8 };
  return tierValues[monster.threatTier] || 2;
}

/**
 * Calculate party strength
 */
function getPartyStrength(session: { characters: Record<string, unknown> }): number {
  const characters = Object.values(session.characters);
  if (characters.length === 0) return 4; // Default party of 4
  return characters.length;
}

/**
 * Get target threat total for difficulty
 */
function getTargetThreat(difficulty: Difficulty, partySize: number): { min: number; max: number } {
  const base = partySize * 2;
  switch (difficulty) {
    case "easy": return { min: base * 0.5, max: base * 0.75 };
    case "medium": return { min: base * 0.75, max: base * 1.25 };
    case "hard": return { min: base * 1.25, max: base * 2 };
    case "deadly": return { min: base * 2, max: base * 3 };
  }
}

/**
 * Select monsters to meet threat target
 */
function selectMonsters(
  available: Monster[],
  target: { min: number; max: number },
  include: string[] = [],
  exclude: string[] = []
): Array<{ monster: Monster; count: number }> {
  const selected: Array<{ monster: Monster; count: number }> = [];
  let currentThreat = 0;

  // Filter available monsters
  let pool = available.filter(m => !exclude.includes(m.id));

  // First, add any required monsters
  for (const monsterId of include) {
    const monster = pool.find(m => m.id === monsterId);
    if (monster) {
      selected.push({ monster, count: 1 });
      currentThreat += getThreatValue(monster);
    }
  }

  // Sort remaining by threat tier for variety
  pool = pool.filter(m => !include.includes(m.id));
  pool.sort((a, b) => getThreatValue(a) - getThreatValue(b));

  // Fill to target
  while (currentThreat < target.min && pool.length > 0) {
    // Pick a monster that fits
    const remaining = target.max - currentThreat;

    // Try to find something that fits well
    let picked: Monster | undefined;
    for (const monster of pool) {
      if (getThreatValue(monster) <= remaining + 1) {
        picked = monster;
        break;
      }
    }

    // If nothing fits, take the smallest
    if (!picked) {
      picked = pool[0];
    }

    // Add to selection
    const existing = selected.find(s => s.monster.id === picked!.id);
    if (existing) {
      existing.count++;
    } else {
      selected.push({ monster: picked, count: 1 });
    }
    currentThreat += getThreatValue(picked);

    // Don't add too many of one type
    if (existing && existing.count >= 4) {
      pool = pool.filter(m => m.id !== picked!.id);
    }
  }

  return selected;
}

/**
 * generate_encounter tool
 */
export const generateEncounterTool: MCPToolEntry = {
  name: "generate_encounter",
  description: "Create an encounter matching the specified parameters. Uses available monsters from the world pack.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      difficulty: {
        type: "string",
        enum: DIFFICULTIES,
        description: "How challenging: easy, medium, hard, deadly",
      },
      type: {
        type: "string",
        enum: ENCOUNTER_TYPES,
        description: "Encounter type",
      },
      locationId: { type: "string", description: "Location ID for context" },
      theme: { type: "string", description: "Theme like 'ambush', 'negotiation'" },
      includeMonsterIds: {
        type: "array",
        items: { type: "string" },
        description: "Force specific monsters",
      },
      excludeMonsterIds: {
        type: "array",
        items: { type: "string" },
        description: "Exclude these monsters",
      },
    },
    required: ["sessionId", "difficulty"],
  },
  handler: async (args: unknown) => {
    const input = GenerateEncounterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const monsters = getMonsters(session);
    const locations = getLocations(session);

    if (monsters.length === 0 && input.type === "combat") {
      return {
        error: "No monsters available. Generate monsters first with generate_monsters.",
        suggestion: "Create a world pack with monsters before generating combat encounters.",
      };
    }

    // Get location context if provided
    let location: Location | undefined;
    if (input.locationId) {
      location = locations.find(l => l.id === input.locationId);
    }

    const partySize = getPartyStrength(session);
    const target = getTargetThreat(input.difficulty, partySize);

    // Generate based on type
    if (input.type === "combat") {
      // Filter monsters by theme if provided
      let availableMonsters = monsters;
      if (input.theme) {
        const themeLower = input.theme.toLowerCase();
        const themeMonsters = monsters.filter(m =>
          m.tags?.some(t => t.toLowerCase().includes(themeLower)) ||
          m.name.toLowerCase().includes(themeLower) ||
          m.description.toLowerCase().includes(themeLower)
        );
        if (themeMonsters.length > 0) {
          availableMonsters = themeMonsters;
        }
      }

      // Select monsters
      const selected = selectMonsters(
        availableMonsters,
        target,
        input.includeMonsterIds || [],
        input.excludeMonsterIds || []
      );

      if (selected.length === 0) {
        return {
          error: "Could not select appropriate monsters for this encounter.",
          suggestion: "Try different parameters or add more monsters to the world.",
        };
      }

      // Calculate actual threat
      const totalThreat = selected.reduce((sum, s) => sum + getThreatValue(s.monster) * s.count, 0);

      // Generate encounter details
      const encounterName = input.theme
        ? `${input.theme.charAt(0).toUpperCase() + input.theme.slice(1)} Encounter`
        : `${input.difficulty.charAt(0).toUpperCase() + input.difficulty.slice(1)} Combat`;

      // Build setup based on theme
      let setup = "The enemies become aware of the party's presence.";
      let tactics = "Fight until reduced to half HP, then consider retreat.";

      if (input.theme) {
        const themeLower = input.theme.toLowerCase();
        if (themeLower.includes("ambush")) {
          setup = "The enemies lie in wait, hidden. They strike when the party is vulnerable.";
          tactics = "Focus fire on isolated targets. Use terrain for cover.";
        } else if (themeLower.includes("chase")) {
          setup = "The enemies are fleeing (or pursuing). This is a running battle.";
          tactics = "Split up to confuse pursuers. Use obstacles to slow the other side.";
        } else if (themeLower.includes("defense")) {
          setup = "The enemies are defending a position. They have prepared.";
          tactics = "Hold ground. Use chokepoints and ranged attacks.";
        }
      }

      // Use monster tactics if available
      const primaryMonster = selected.reduce((best, curr) =>
        getThreatValue(curr.monster) > getThreatValue(best.monster) ? curr : best
      ).monster;
      if (primaryMonster.tactics) {
        tactics = primaryMonster.tactics;
      }

      const encounter = {
        id: `encounter:generated-${Date.now()}`,
        name: encounterName,
        type: "combat",
        difficulty: input.difficulty,
        threatTotal: totalThreat,
        partySize,

        monsters: selected.map(s => ({
          id: s.monster.id,
          name: s.monster.name,
          count: s.count,
          threatTier: s.monster.threatTier,
          hp: s.monster.hp,
        })),

        setup,
        tactics,
        environment: location?.atmosphere || "Standard terrain with some cover available.",

        outcomes: {
          victory: {
            description: "The enemies are defeated.",
            loot: "Search the fallen for valuables.",
          },
          defeat: {
            description: "The party is overwhelmed.",
            consequences: ["Captured", "Robbed and left for dead", "Forced to flee"],
          },
          escape: {
            how: "Disengage and flee the area.",
            consequences: ["Enemies may pursue", "Lost opportunity"],
          },
        },

        locationId: input.locationId,
        theme: input.theme,
      };

      return {
        message: `Generated ${input.difficulty} combat encounter`,
        encounter,
        notes: {
          balanceCheck: totalThreat >= target.min && totalThreat <= target.max
            ? "Within target range"
            : totalThreat > target.max
              ? "Slightly overtuned - consider removing a monster"
              : "Slightly undertuned - consider adding minions",
        },
      };
    } else {
      // Non-combat encounter
      const encounter = {
        id: `encounter:generated-${Date.now()}`,
        name: `${input.type.charAt(0).toUpperCase() + input.type.slice(1)} Challenge`,
        type: input.type,
        difficulty: input.difficulty,

        description: input.type === "social"
          ? "A social situation requiring negotiation, persuasion, or deception."
          : input.type === "puzzle"
            ? "A puzzle or riddle that must be solved to proceed."
            : "An environmental hazard or obstacle to overcome.",

        setup: `Present the ${input.type} challenge with clear stakes.`,

        resolution: {
          success: "The challenge is overcome. Progress is made.",
          failure: "The challenge defeats them. New complications arise.",
          partial: "Partial success with complications or costs.",
        },

        difficultyGuidance: {
          easy: "DC 8 - Most attempts should succeed",
          medium: "DC 12 - Fair challenge, competent characters succeed often",
          hard: "DC 16 - Difficult, requires skill or luck",
          deadly: "DC 20 - Near impossible without special preparation",
        }[input.difficulty],

        locationId: input.locationId,
        theme: input.theme,
      };

      return {
        message: `Generated ${input.difficulty} ${input.type} encounter`,
        encounter,
      };
    }
  },
};

/**
 * scale_encounter tool
 */
export const scaleEncounterTool: MCPToolEntry = {
  name: "scale_encounter",
  description: "Adjust the difficulty of an existing encounter.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      encounterId: { type: "string", description: "Encounter ID to scale" },
      targetDifficulty: {
        type: "string",
        enum: DIFFICULTIES,
        description: "New target difficulty",
      },
      method: {
        type: "string",
        enum: ["add_monsters", "remove_monsters", "adjust_hp", "add_minions"],
        description: "How to adjust difficulty",
      },
    },
    required: ["sessionId", "encounterId", "targetDifficulty"],
  },
  handler: async (args: unknown) => {
    const input = ScaleEncounterInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const encounters = getEncounters(session);
    const monsters = getMonsters(session);

    const encounter = encounters.find(e => e.id === input.encounterId);
    if (!encounter) {
      return {
        error: `Encounter not found: ${input.encounterId}`,
        suggestion: "Use get_encounter_suggestions to find available encounters.",
      };
    }

    const partySize = getPartyStrength(session);
    const target = getTargetThreat(input.targetDifficulty, partySize);

    // Calculate current threat
    let currentThreat = 0;
    const currentMonsters: Array<{ id: string; name: string; count: number; threat: number }> = [];

    if (encounter.monsters) {
      for (const m of encounter.monsters) {
        const monster = monsters.find(mon => mon.id === m.monsterId);
        if (monster) {
          const threat = getThreatValue(monster) * m.count;
          currentThreat += threat;
          currentMonsters.push({
            id: monster.id,
            name: monster.name,
            count: m.count,
            threat,
          });
        }
      }
    }

    // Determine adjustment
    const adjustments: string[] = [];
    const targetMid = (target.min + target.max) / 2;

    if (input.method === "add_monsters" && currentThreat < targetMid) {
      const needed = Math.ceil((targetMid - currentThreat) / 2);
      adjustments.push(`Add ${needed} standard monster(s) or equivalent`);
    } else if (input.method === "remove_monsters" && currentThreat > targetMid) {
      const toRemove = Math.ceil((currentThreat - targetMid) / 2);
      adjustments.push(`Remove ${toRemove} threat worth of monsters`);
    } else if (input.method === "adjust_hp") {
      const ratio = targetMid / currentThreat;
      const percentage = Math.round((ratio - 1) * 100);
      if (percentage > 0) {
        adjustments.push(`Increase monster HP by ${percentage}%`);
      } else if (percentage < 0) {
        adjustments.push(`Decrease monster HP by ${Math.abs(percentage)}%`);
      }
    } else if (input.method === "add_minions") {
      const needed = Math.ceil((targetMid - currentThreat));
      adjustments.push(`Add ${needed} minion-tier creature(s)`);
    }

    if (adjustments.length === 0) {
      adjustments.push("Encounter is already at target difficulty");
    }

    return {
      encounter: {
        id: encounter.id,
        name: encounter.name,
        currentDifficulty: encounter.difficulty,
        targetDifficulty: input.targetDifficulty,
      },
      analysis: {
        currentThreat,
        targetRange: target,
        currentMonsters,
      },
      adjustments,
      method: input.method,
    };
  },
};

/**
 * get_encounter_suggestions tool
 */
export const getEncounterSuggestionsTool: MCPToolEntry = {
  name: "get_encounter_suggestions",
  description: "List encounters that fit the current context.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      locationId: { type: "string", description: "Filter by location" },
      situationId: { type: "string", description: "Filter by situation" },
      mood: { type: "string", description: "Desired mood" },
      limit: { type: "number", minimum: 1, maximum: 10, description: "Max results" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetEncounterSuggestionsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const encounters = getEncounters(session);
    const locations = getLocations(session);
    const monsters = getMonsters(session);

    if (encounters.length === 0) {
      return {
        message: "No pre-defined encounters available.",
        suggestions: [],
        tip: "Use generate_encounter to create encounters on-demand.",
      };
    }

    // Filter encounters
    let filtered = encounters;

    // Filter by location
    if (input.locationId) {
      const location = locations.find(l => l.id === input.locationId);
      if (location && location.encounters) {
        filtered = filtered.filter(e => location.encounters.includes(e.id));
      }
    }

    // Filter by mood/type match (simple text matching)
    if (input.mood) {
      const moodLower = input.mood.toLowerCase();
      const moodMatches = filtered.filter(e =>
        e.description?.toLowerCase().includes(moodLower) ||
        e.name?.toLowerCase().includes(moodLower)
      );
      if (moodMatches.length > 0) {
        filtered = moodMatches;
      }
    }

    // Limit results
    const limited = filtered.slice(0, input.limit);

    // Enrich with monster names
    const suggestions = limited.map(e => {
      const monsterNames: string[] = [];
      if (e.monsters) {
        for (const m of e.monsters) {
          const monster = monsters.find(mon => mon.id === m.monsterId);
          if (monster) {
            monsterNames.push(`${m.count}x ${monster.name}`);
          }
        }
      }

      return {
        id: e.id,
        name: e.name,
        type: e.type,
        difficulty: e.difficulty,
        description: e.description,
        monsters: monsterNames.length > 0 ? monsterNames : undefined,
      };
    });

    return {
      message: `Found ${suggestions.length} encounter(s)`,
      suggestions,
      filters: {
        locationId: input.locationId,
        situationId: input.situationId,
        mood: input.mood,
      },
    };
  },
};

export const encounterTools = [
  generateEncounterTool,
  scaleEncounterTool,
  getEncounterSuggestionsTool,
];
