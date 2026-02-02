/**
 * Encounter XML Parser
 *
 * Parses XML output for encounters into WorldEncounter schema.
 * Aligned with world-generator.md prompt format.
 */

import { WorldEncounterSchema, type WorldEncounter } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractOptionalInt,
  extractBoolean,
} from "../xml-parser.js";

type EncounterType = "combat" | "event" | "social";

/**
 * Parse encounters from XML output.
 *
 * Expected format (from world-generator.md prompt):
 * ```xml
 * <encounters>
 * <encounter>
 * <id>encounter:slug-name</id>
 * <name>Display Name</name>
 * <type>combat|social|exploration|puzzle</type>
 * <description>What happens</description>
 * <location>location:where</location>
 * <participants><participant>monster:id or npc:id</participant></participants>
 * <triggers><trigger>What starts this</trigger></triggers>
 * <rewards><reward>What players gain</reward></rewards>
 * </encounter>
 * </encounters>
 * ```
 */
export function parseEncountersXML(output: string): WorldEncounter[] {
  const encountersBlock = extractRequiredTag(output, "encounters");
  const encounterBlocks = extractAllTags(encountersBlock, "encounter");

  return encounterBlocks.map((block) => {
    // Parse type with mapping
    let typeRaw = extractTag(block, "type") ?? "event";
    typeRaw = typeRaw.toLowerCase().trim();

    // Map prompt values to schema values
    const typeMap: Record<string, EncounterType> = {
      combat: "combat",
      social: "social",
      exploration: "event",
      puzzle: "event",
      event: "event",
    };
    const type: EncounterType = typeMap[typeRaw] ?? "event";

    // Parse outcomes - try both <outcomes> and <rewards>
    const outcomesBlock = extractTag(block, "outcomes");
    const rewardsBlock = extractTag(block, "rewards");
    let outcomes: string[] = [];

    if (outcomesBlock) {
      outcomes = extractAllTags(outcomesBlock, "outcome");
    } else if (rewardsBlock) {
      outcomes = extractAllTags(rewardsBlock, "reward");
    }

    // Parse participants for combat/social setup
    const participantsBlock = extractTag(block, "participants");
    const participants = participantsBlock
      ? extractAllTags(participantsBlock, "participant")
      : [];

    // Separate monsters and NPCs from participants
    const monsterIds = participants.filter((p) => p.startsWith("monster:"));
    const npcIds = participants.filter((p) => p.startsWith("npc:"));

    // Parse triggers
    const triggersBlock = extractTag(block, "triggers");
    const triggers = triggersBlock
      ? extractAllTags(triggersBlock, "trigger")
      : [];

    // Build combat setup if there are monsters or type is combat
    const combatBlock = extractTag(block, "combat");
    const combat =
      combatBlock || (type === "combat" && monsterIds.length > 0)
        ? {
            monsters: combatBlock
              ? extractAllTags(extractTag(combatBlock, "monsters") ?? "", "monster").map(
                  (monsterBlock) => ({
                    monsterId: extractTag(monsterBlock, "monster_id") ?? monsterBlock,
                    count: (() => {
                      const countStr = extractTag(monsterBlock, "count") ?? "1";
                      const num = parseInt(countStr, 10);
                      return isNaN(num) ? countStr : num;
                    })(),
                  })
                )
              : monsterIds.map((id) => ({ monsterId: id, count: 1 as number | string })),
            surprise: undefined,
            environment: undefined,
          }
        : undefined;

    // Build social setup if there are NPCs or type is social
    const socialBlock = extractTag(block, "social");
    const social =
      socialBlock || (type === "social" && npcIds.length > 0)
        ? {
            npcIds: socialBlock
              ? extractAllTags(extractTag(socialBlock, "npcs") ?? "", "npc_id")
              : npcIds,
            initialAttitude: (extractTag(socialBlock ?? "", "initial_attitude") ?? "neutral") as
              | "hostile"
              | "unfriendly"
              | "neutral"
              | "friendly"
              | "allied",
            negotiable: extractBoolean(socialBlock ?? "", "negotiable", true),
          }
        : undefined;

    // Build event setup for non-combat/social
    const eventBlock = extractTag(block, "event");
    const event =
      eventBlock || (type === "event" && !combat && !social)
        ? {
            choices: eventBlock
              ? extractAllTags(extractTag(eventBlock, "choices") ?? "", "choice").map(
                  (choiceBlock) => {
                    const testBlock = extractTag(choiceBlock, "test");
                    return {
                      text: extractTag(choiceBlock, "text") ?? "",
                      test: testBlock
                        ? {
                            ability: (extractTag(testBlock, "ability") ?? "WIT") as
                              | "STR"
                              | "AGI"
                              | "WIT"
                              | "CON",
                            difficulty: extractOptionalInt(testBlock, "difficulty") ?? 10,
                          }
                        : undefined,
                      successOutcome: extractTag(choiceBlock, "success_outcome") ?? "Success",
                      failureOutcome: extractTag(choiceBlock, "failure_outcome"),
                    };
                  }
                )
              : [
                  {
                    text: "Investigate",
                    test: undefined,
                    successOutcome: outcomes[0] ?? "You succeed",
                    failureOutcome: undefined,
                  },
                ],
          }
        : undefined;

    // Build description and text
    const description = extractTag(block, "description") ?? "";
    const text = extractTag(block, "text") ?? description;
    const gmGuidance =
      extractTag(block, "gm_guidance") ?? (triggers.length > 0 ? triggers.join(". ") : "Run as written.");

    const encounter: WorldEncounter = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      type,
      description,
      text,
      gmGuidance,
      outcomes: outcomes.length > 0 ? outcomes : ["Players succeed", "Players fail"],
      combat,
      event,
      social,
    };

    // Validate against Zod schema
    return WorldEncounterSchema.parse(encounter);
  });
}
