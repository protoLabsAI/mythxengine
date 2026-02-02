/**
 * Engagement Hook Generator
 *
 * Tools for "treasure, personal, mystery" engagement encodings.
 * Based on Alexandrian: "Make lore stick via treasure, mystery, personal ties."
 */

import { z } from "zod";
import type { MCPToolEntry } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Hook types
const _HOOK_TYPES = ["personal", "treasure", "mystery", "threat"] as const;

// Input schemas
const PersonalizeContentInput = z.object({
  sessionId: z.string(),
  content: z.string(),
  characterId: z.string(),
});

const TreasurifyInformationInput = z.object({
  sessionId: z.string(),
  information: z.string(),
  context: z.string(),
});

const MystifyContentInput = z.object({
  sessionId: z.string(),
  fullRevelation: z.string(),
  fragmentCount: z.number().min(2).max(6),
});

const GenerateEngagementHooksInput = z.object({
  sessionId: z.string(),
  situationId: z.string().optional(),
  locationId: z.string().optional(),
  theme: z.string().optional(),
});

/**
 * Analyze character for personalization hooks
 */
function analyzeCharacter(character: {
  name: string;
  background?: string;
  personality?: string[];
  flags?: string[];
}): {
  themes: string[];
  keywords: string[];
  connections: string[];
} {
  const themes: string[] = [];
  const keywords: string[] = [];
  const connections: string[] = [];

  // Parse background for themes
  const background = (character.background || "").toLowerCase();

  // Common RPG themes
  const themePatterns: [RegExp, string][] = [
    [/family|parent|child|sibling|orphan/, "family"],
    [/home|village|town|city|birthplace|homeland/, "homeland"],
    [/mentor|teacher|master|train/, "mentorship"],
    [/revenge|vendetta|hunt|enemy|betrayed/, "revenge"],
    [/lost|missing|search|find|seek/, "quest"],
    [/debt|owe|promise|oath|vow/, "obligation"],
    [/crime|guilt|sin|secret|hide/, "guilt"],
    [/faith|god|divine|sacred|temple/, "faith"],
    [/wealth|gold|treasure|rich|poor/, "wealth"],
    [/honor|duty|code|order|law/, "honor"],
    [/magic|arcane|power|gift|curse/, "magic"],
    [/war|battle|soldier|fought|veteran/, "warfare"],
    [/love|heart|beloved|marry|partner/, "love"],
    [/death|dead|grave|mourning|loss/, "death"],
    [/guild|organization|order|brotherhood/, "faction"],
  ];

  for (const [pattern, theme] of themePatterns) {
    if (pattern.test(background)) {
      themes.push(theme);
    }
  }

  // Extract proper nouns (capitalized words) as potential connections
  const propernounPattern = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*/g;
  const matches = character.background?.match(propernounPattern) || [];
  connections.push(...matches.filter(m => m !== character.name));

  // Personality traits as keywords
  if (character.personality) {
    keywords.push(...character.personality);
  }

  // Flags as keywords
  if (character.flags) {
    keywords.push(...character.flags);
  }

  return { themes, keywords, connections };
}

/**
 * personalize_content tool
 */
export const personalizeContentTool: MCPToolEntry = {
  name: "personalize_content",
  description: "Connect abstract information to a PC's backstory, making it personally relevant.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      content: { type: "string", description: "The information or event to personalize" },
      characterId: { type: "string", description: "PC to connect it to" },
    },
    required: ["sessionId", "content", "characterId"],
  },
  handler: async (args: unknown) => {
    const input = PersonalizeContentInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    const analysis = analyzeCharacter(character as {
      name: string;
      background?: string;
      personality?: string[];
      flags?: string[];
    });

    const suggestions: Array<{
      connection: string;
      delivery: string;
      impact: string;
    }> = [];

    // Generate connections based on themes
    if (analysis.themes.includes("family")) {
      suggestions.push({
        connection: "Reminds them of family or home",
        delivery: `"Something about this reminds ${character.name} of home..."`,
        impact: "Emotional investment, protective instinct",
      });
    }

    if (analysis.themes.includes("revenge")) {
      suggestions.push({
        connection: "Connected to their vendetta",
        delivery: `${character.name} recognizes a symbol or name connected to their past`,
        impact: "Personal stakes, urgency to investigate",
      });
    }

    if (analysis.themes.includes("guilt")) {
      suggestions.push({
        connection: "Echoes their past mistakes",
        delivery: `This situation mirrors something ${character.name} wishes they'd done differently`,
        impact: "Redemption opportunity, moral weight",
      });
    }

    if (analysis.themes.includes("faith")) {
      suggestions.push({
        connection: "Religious/philosophical resonance",
        delivery: `${character.name}'s beliefs give them unique insight into this matter`,
        impact: "Expertise moment, faith tested or affirmed",
      });
    }

    if (analysis.themes.includes("mentorship")) {
      suggestions.push({
        connection: "Recalls their mentor's teachings",
        delivery: `${character.name} remembers their mentor speaking of something like this`,
        impact: "Guidance from the past, legacy connection",
      });
    }

    // Add generic suggestions if no strong matches
    if (suggestions.length === 0) {
      suggestions.push({
        connection: "Expertise or past experience",
        delivery: `${character.name} has seen something like this before in their travels`,
        impact: "Character gets to show competence",
      });

      suggestions.push({
        connection: "Personal curiosity",
        delivery: `Something about this catches ${character.name}'s attention specifically`,
        impact: "Player agency, character-driven investigation",
      });
    }

    // Add connections to named entities if found
    for (const namedEntity of analysis.connections.slice(0, 3)) {
      suggestions.push({
        connection: `Connection to ${namedEntity}`,
        delivery: `${character.name} recognizes this is connected to ${namedEntity}`,
        impact: "Backstory integration, world feels personal",
      });
    }

    return {
      character: {
        name: character.name,
        themes: analysis.themes,
        connections: analysis.connections,
      },
      content: input.content,
      suggestions: suggestions.slice(0, 5),
      tip: "Choose the connection that resonates most with current events. Let the player discover the connection rather than telling them outright.",
    };
  },
};

/**
 * treasurify_information tool
 */
export const treasurifyInformationTool: MCPToolEntry = {
  name: "treasurify_information",
  description: "Package information as a valuable discovery - a physical item, document, or reward.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      information: { type: "string", description: "The lore or plot point to make valuable" },
      context: { type: "string", description: "Current situation for context" },
    },
    required: ["sessionId", "information", "context"],
  },
  handler: async (args: unknown) => {
    const input = TreasurifyInformationInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Get world tone for appropriate suggestions
    const tone = ((session.worldState?.worldSeed as { settings?: { tone?: string } })?.settings?.tone) || "neutral";
    const toneIsDark = tone === "dark" || tone === "gritty" || tone === "horror";

    const asItem: string[] = [];
    const asDocument: string[] = [];
    const asReward: string[] = [];

    // Generate item suggestions
    if (toneIsDark) {
      asItem.push(
        "A worn locket containing a portrait with this name scratched into the back",
        "A bloodstained token inscribed with this information",
        "A piece of jewelry with this secret engraved inside",
        "A key with markings that reveal this when examined closely",
      );
    } else {
      asItem.push(
        "A finely crafted pendant with this information encoded in its design",
        "A commemorative medallion bearing this knowledge",
        "An heirloom ring with this message hidden inside",
        "A curious compass that points toward this truth when held",
      );
    }

    // Generate document suggestions
    if (toneIsDark) {
      asDocument.push(
        "A torn page from a journal, the handwriting shaky with fear",
        "A letter never sent, hidden in a dead messenger's boot",
        "A confession written in blood, or something like it",
        "A merchant's ledger with damning entries hidden in the margins",
      );
    } else {
      asDocument.push(
        "An old letter from a grateful citizen",
        "A scholarly treatise with this insight highlighted",
        "A map with annotations revealing this information",
        "An official decree or proclamation mentioning this",
      );
    }

    // Generate reward suggestions
    asReward.push(
      "A grateful NPC shares this as payment for help rendered",
      "A dying person's last words reveal this to those who stayed with them",
      "A merchant offers this valuable tip instead of gold",
      "Success at a challenge reveals this information as a natural consequence",
    );

    // Context-specific suggestions
    const contextLower = input.context.toLowerCase();
    const specificSuggestions: string[] = [];

    if (contextLower.includes("combat") || contextLower.includes("battle")) {
      specificSuggestions.push(
        "Found on the body of a defeated enemy",
        "Revealed by a dying foe as their last words",
        "Discovered in the aftermath, as the party catches their breath",
      );
    }

    if (contextLower.includes("tavern") || contextLower.includes("inn")) {
      specificSuggestions.push(
        "Overheard from a drunk patron who quickly passes out",
        "Left behind by a previous occupant of their room",
        "Slipped to them by a mysterious stranger who vanishes",
      );
    }

    if (contextLower.includes("search") || contextLower.includes("investigate")) {
      specificSuggestions.push(
        "Hidden in a false bottom of a container",
        "Scratched into the underside of furniture",
        "Sewn into the lining of discarded clothing",
      );
    }

    return {
      information: input.information,
      context: input.context,
      asItem: asItem.slice(0, 3),
      asDocument: asDocument.slice(0, 3),
      asReward: asReward.slice(0, 3),
      specificToContext: specificSuggestions,
      tip: "Physical items players can keep create lasting reminders. Documents can be referenced later. Rewards feel earned.",
    };
  },
};

/**
 * mystify_content tool
 */
export const mystifyContentTool: MCPToolEntry = {
  name: "mystify_content",
  description: "Break complete information into mysterious fragments, creating revelatory discovery.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      fullRevelation: { type: "string", description: "Complete information to fragment" },
      fragmentCount: { type: "number", description: "How many pieces (2-6)" },
    },
    required: ["sessionId", "fullRevelation", "fragmentCount"],
  },
  handler: async (args: unknown) => {
    const input = MystifyContentInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Parse the revelation into semantic components
    const revelation = input.fullRevelation;
    const sentences = revelation.split(/[.!?]+/).filter(s => s.trim().length > 0);

    // Generate fragments based on count
    const fragments: Array<{
      fragment: string;
      whatItReveals: string;
      whatItHides: string;
    }> = [];

    // Strategy: Each fragment reveals some truth but obscures others
    const numFragments = Math.min(input.fragmentCount, Math.max(2, sentences.length));

    // Define fragment patterns
    const fragmentPatterns = [
      {
        pattern: "WHO",
        reveals: "identity of actor",
        hides: "motivation and method",
      },
      {
        pattern: "WHAT",
        reveals: "the action or event",
        hides: "who did it and why",
      },
      {
        pattern: "WHERE",
        reveals: "location of importance",
        hides: "what happens there",
      },
      {
        pattern: "WHEN",
        reveals: "timing or deadline",
        hides: "what will happen",
      },
      {
        pattern: "WHY",
        reveals: "motivation",
        hides: "identity and method",
      },
      {
        pattern: "HOW",
        reveals: "method or means",
        hides: "who and why",
      },
    ];

    // Select patterns based on fragment count
    const selectedPatterns = fragmentPatterns.slice(0, numFragments);

    for (let i = 0; i < numFragments; i++) {
      const patternInfo = selectedPatterns[i] || fragmentPatterns[i % fragmentPatterns.length];

      fragments.push({
        fragment: `[Fragment ${i + 1}: ${patternInfo.pattern}] - Partial truth about "${revelation.substring(0, 50)}..."`,
        whatItReveals: patternInfo.reveals,
        whatItHides: patternInfo.hides,
      });
    }

    // Generate discovery methods for each fragment
    const discoveryMethods = [
      "Found on a document or letter",
      "Overheard from an NPC conversation",
      "Discovered through investigation",
      "Revealed by an ally or contact",
      "Witnessed firsthand",
      "Extracted from an enemy",
    ].slice(0, numFragments);

    // Suggested order based on dramatic structure
    const suggestedOrder = Array.from({ length: numFragments }, (_, i) => i);
    // Put "WHO" or "WHY" last for maximum reveal impact
    const lastIndex = fragments.findIndex(
      f => f.whatItReveals.includes("identity") || f.whatItReveals.includes("motivation")
    );
    if (lastIndex !== -1 && lastIndex !== numFragments - 1) {
      suggestedOrder.splice(suggestedOrder.indexOf(lastIndex), 1);
      suggestedOrder.push(lastIndex);
    }

    return {
      fullRevelation: input.fullRevelation,
      fragmentCount: numFragments,
      fragments: fragments.map((f, i) => ({
        index: i,
        guidance: f.fragment,
        reveals: f.whatItReveals,
        obscures: f.whatItHides,
        suggestedDiscovery: discoveryMethods[i],
      })),
      suggestedOrder,
      dramaTip: "Reveal identity or motivation last for maximum impact. Let players piece it together themselves.",
      threeClueTip: "For each critical fragment, create at least 3 ways it can be discovered.",
    };
  },
};

/**
 * generate_engagement_hooks tool
 */
export const generateEngagementHooksTool: MCPToolEntry = {
  name: "generate_engagement_hooks",
  description: "Generate personalized engagement hooks for a situation, location, or theme.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      situationId: { type: "string", description: "Situation to generate hooks for" },
      locationId: { type: "string", description: "Location context" },
      theme: { type: "string", description: "Thematic focus (optional)" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GenerateEngagementHooksInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Gather context
    const characters = Object.values(session.characters) as Array<{
      id: string;
      name: string;
      background?: string;
      personality?: string[];
    }>;

    const situations = (session.generation?.generatedContent?.situations as Array<{
      id: string;
      name: string;
      hook?: string;
      tension?: string;
    }>) || [];

    const locations = (session.generation?.generatedContent?.locations as Array<{
      id: string;
      name: string;
      description?: string;
    }>) || [];

    const situation = input.situationId ? situations.find(s => s.id === input.situationId) : null;
    const location = input.locationId ? locations.find(l => l.id === input.locationId) : null;

    const hooks: Array<{
      type: typeof _HOOK_TYPES[number];
      description: string;
      delivery: string;
      forCharacter?: string;
    }> = [];

    // Generate PERSONAL hooks for each character
    for (const char of characters.slice(0, 3)) {
      const analysis = analyzeCharacter(char);

      if (analysis.themes.length > 0) {
        const theme = analysis.themes[0];
        hooks.push({
          type: "personal",
          description: `Connection to ${char.name}'s ${theme} theme`,
          delivery: `Reference their backstory when describing the situation`,
          forCharacter: char.name,
        });
      }
    }

    // Generate TREASURE hooks
    hooks.push({
      type: "treasure",
      description: "Valuable information packaged as physical item",
      delivery: "A letter, journal, or artifact contains crucial plot info",
    });

    hooks.push({
      type: "treasure",
      description: "Reward tied to investigation",
      delivery: "Solving this mystery leads to both answers and material reward",
    });

    // Generate MYSTERY hooks
    if (situation) {
      hooks.push({
        type: "mystery",
        description: `Fragmentary clues about ${situation.name}`,
        delivery: "Break the truth into pieces found in different locations",
      });
    }

    hooks.push({
      type: "mystery",
      description: "Contradictory information",
      delivery: "Two sources give conflicting accounts - which is true?",
    });

    hooks.push({
      type: "mystery",
      description: "Ominous warning without context",
      delivery: "Someone says 'Don't trust the...' before they're interrupted",
    });

    // Generate THREAT hooks
    hooks.push({
      type: "threat",
      description: "Immediate danger to someone they care about",
      delivery: "An NPC ally is threatened if they don't act",
    });

    hooks.push({
      type: "threat",
      description: "Ticking clock with consequences",
      delivery: "Something terrible happens if they don't resolve this in time",
    });

    // Add theme-specific hooks
    if (input.theme) {
      const themeLower = input.theme.toLowerCase();

      if (themeLower.includes("corruption")) {
        hooks.push({
          type: "mystery",
          description: "The corruption has a source that must be found",
          delivery: "Track the corruption to its origin through symptoms and witnesses",
        });
      }

      if (themeLower.includes("betrayal")) {
        hooks.push({
          type: "personal",
          description: "An ally may not be what they seem",
          delivery: "Small inconsistencies in behavior hint at hidden agenda",
        });
      }

      if (themeLower.includes("rescue")) {
        hooks.push({
          type: "threat",
          description: "The victim's condition worsens over time",
          delivery: "Each delay has visible consequences when they finally arrive",
        });
      }
    }

    // Add location-specific hooks
    if (location) {
      hooks.push({
        type: "treasure",
        description: `Secret of ${location.name}`,
        delivery: `Hidden cache or forgotten knowledge in this location`,
      });
    }

    return {
      context: {
        situationId: input.situationId,
        situationName: situation?.name,
        locationId: input.locationId,
        locationName: location?.name,
        theme: input.theme,
        partySize: characters.length,
      },
      hooks: hooks.slice(0, 10).map(h => ({
        type: h.type,
        description: h.description,
        delivery: h.delivery,
        forCharacter: h.forCharacter,
      })),
      engagementPrinciples: [
        "PERSONAL: Connect to character backstories and goals",
        "TREASURE: Package information as physical discoveries",
        "MYSTERY: Break truth into fragments for piecing together",
        "THREAT: Create urgency through stakes and deadlines",
      ],
      tip: "Mix hook types to maintain varied engagement. Personal hooks create investment, treasure makes lore tangible, mystery drives investigation, threat creates urgency.",
    };
  },
};

export const engagementTools = [
  personalizeContentTool,
  treasurifyInformationTool,
  mystifyContentTool,
  generateEngagementHooksTool,
];
