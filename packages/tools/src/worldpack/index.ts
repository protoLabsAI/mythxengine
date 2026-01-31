/**
 * World Pack Tools
 *
 * Tools for listing, loading, and querying world packs.
 */

export { listWorldPacksTool, type WorldPackSummary, type ListWorldPacksOutput } from "./list-world-packs.js";
export { loadWorldSummaryTool, type LoadWorldSummaryOutput } from "./load-world-summary.js";

// Entity lookup tools
export {
  getArchetypeTool,
  getLocationTool,
  getNpcTool,
  getMonsterTool,
  getItemTool,
  getEncounterTool,
  getConditionTool,
  getSituationTool,
  getArcTool,
  getFactionTool,
  entityLookupTools,
  type GetArchetypeInput,
  type GetLocationInput,
  type GetNpcInput,
  type GetMonsterInput,
  type GetItemInput,
  type GetEncounterInput,
  type GetConditionInput,
  type GetSituationInput,
  type GetArcInput,
  type GetFactionInput,
} from "./entity-lookup.js";

import { listWorldPacksTool } from "./list-world-packs.js";
import { loadWorldSummaryTool } from "./load-world-summary.js";
import { entityLookupTools } from "./entity-lookup.js";

/**
 * All world pack tools
 */
export const worldpackTools = [
  listWorldPacksTool,
  loadWorldSummaryTool,
  ...entityLookupTools,
];
