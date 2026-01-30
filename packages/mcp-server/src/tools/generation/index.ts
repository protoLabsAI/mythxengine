/**
 * Generation tools - world content generation
 */

export { seedTools, generateWorldSeedTool } from "./seed.js";
export { archetypeTools, generateArchetypesTool } from "./archetypes.js";
export { monsterTools, generateMonstersTool } from "./monsters.js";
export { itemTools, generateItemsTool } from "./items.js";
export { encounterTools, generateEncountersTool } from "./encounters.js";
export { locationTools, generateLocationsTool } from "./locations.js";
export { npcTools, generateNPCsTool } from "./npcs.js";
export { narrativeTools, generateNarrativeTool } from "./narrative.js";
export { situationTools, generateSituationsTool } from "./situations.js";
export { arcTools, generateArcsTool } from "./arcs.js";
export { resumeTools, resumeGenerationTool } from "./resume.js";

import { seedTools } from "./seed.js";
import { archetypeTools } from "./archetypes.js";
import { monsterTools } from "./monsters.js";
import { itemTools } from "./items.js";
import { encounterTools } from "./encounters.js";
import { locationTools } from "./locations.js";
import { npcTools } from "./npcs.js";
import { narrativeTools } from "./narrative.js";
import { situationTools } from "./situations.js";
import { arcTools } from "./arcs.js";
import { resumeTools } from "./resume.js";

/**
 * All generation tools
 */
export const generationTools = [
  ...seedTools,
  ...archetypeTools,
  ...monsterTools,
  ...itemTools,
  ...encounterTools,
  ...locationTools,
  ...npcTools,
  ...narrativeTools,
  ...situationTools,
  ...arcTools,
  ...resumeTools,
];
