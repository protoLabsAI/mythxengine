/**
 * Situation XML Parser
 *
 * Parses XML output for situations into WorldSituation schema.
 * Situations are Alexandrian node-based design elements.
 */

import { z } from "zod";
import { WorldSituationSchema, type WorldSituation } from "@rpg-mcp/worlds";
import {
  extractRequiredTag,
  extractTag,
  extractAllTags,
  extractRequiredInt,
  extractOptionalInt,
  extractRequiredEnum,
  extractBoolean,
} from "../xml-parser.js";

const STATUS_VALUES = ["dormant", "brewing", "active", "resolved", "failed"] as const;
const CLOCK_TRIGGER_TYPE_VALUES = ["time", "event", "playerInaction"] as const;
const ABILITY_VALUES = ["STR", "AGI", "WIT", "CON"] as const;
const DISCOVERY_METHOD_VALUES = [
  "location",
  "npc",
  "investigation",
  "observation",
  "document",
  "consequence",
  "rumor",
  "item",
] as const;
const PROMINENCE_VALUES = ["obvious", "available", "hidden", "obscured"] as const;
const COMPLICATION_TYPE_VALUES = [
  "obstacle",
  "opposition",
  "moral",
  "resource",
  "time",
  "information",
  "relationship",
] as const;

// Zod schemas for trigger types
const TimeTriggerSchema = z.object({
  type: z.literal("time"),
  minutesFromStart: z.number().int().nonnegative(),
});

const EventTriggerSchema = z.object({
  type: z.literal("event"),
  eventDescription: z.string().min(1),
  flag: z.string().optional(),
});

const PlayerInactionTriggerSchema = z.object({
  type: z.literal("playerInaction"),
  minutesOfInaction: z.number().int().positive(),
});

const ClockTriggerSchema = z.discriminatedUnion("type", [
  TimeTriggerSchema,
  EventTriggerSchema,
  PlayerInactionTriggerSchema,
]);

// TypeScript type inferred from union schema
type ClockTrigger = z.infer<typeof ClockTriggerSchema>;

/**
 * Parse situations from XML output.
 *
 * Expected format (abbreviated - full situations are complex):
 * ```xml
 * <situations>
 *   <situation>
 *     <id>situation:missing-heiress</id>
 *     <name>The Missing Heiress</name>
 *     <description>A wealthy family's daughter has vanished under mysterious circumstances.</description>
 *     <status>active</status>
 *
 *     <stakes>
 *       <risks>
 *         <risk>The heiress may be killed before rescue</risk>
 *         <risk>The family's enemies gain leverage</risk>
 *       </risks>
 *       <opportunities>
 *         <opportunity>Gain a powerful ally in the noble family</opportunity>
 *         <opportunity>Uncover the cult's operations</opportunity>
 *       </opportunities>
 *       <primary_victim>Lady Elara Vance</primary_victim>
 *       <if_ignored>The cult completes their ritual using the heiress.</if_ignored>
 *     </stakes>
 *
 *     <actors>
 *       <actor>
 *         <entity_id>npc:cult-leader</entity_id>
 *         <agenda>Use the heiress in a dark ritual</agenda>
 *         <leverage>Has her location and guards</leverage>
 *         <default_action>Proceed with the ritual at midnight</default_action>
 *         <is_primary_antagonist>true</is_primary_antagonist>
 *       </actor>
 *     </actors>
 *
 *     <locations>
 *       <primary>
 *         <location_id>location:abandoned-temple</location_id>
 *       </primary>
 *       <related>
 *         <location_id>location:vance-manor</location_id>
 *       </related>
 *       <details>
 *         <detail>
 *           <location_id>location:abandoned-temple</location_id>
 *           <info>The ritual chamber is in the basement</info>
 *         </detail>
 *       </details>
 *     </locations>
 *
 *     <outgoing_leads>
 *       <lead>
 *         <id>lead:temple-to-cult-hq</id>
 *         <information>Documents reveal the cult's headquarters</information>
 *         <target_situation_id>situation:cult-headquarters</target_situation_id>
 *         <discovery>
 *           <method>document</method>
 *           <source_id>location:abandoned-temple</source_id>
 *           <description>Found in the cult leader's chambers</description>
 *         </discovery>
 *         <prominence>hidden</prominence>
 *       </lead>
 *     </outgoing_leads>
 *
 *     <entry_points>
 *       <incoming_lead_ids>
 *         <lead_id>lead:rumor-to-heiress</lead_id>
 *       </incoming_lead_ids>
 *       <direct_discovery>
 *         <discovery>
 *           <method>Hired by Lord Vance</method>
 *           <description>Lord Vance hires the party to find his daughter</description>
 *           <location_id>location:vance-manor</location_id>
 *         </discovery>
 *       </direct_discovery>
 *       <minimum_leads_target>3</minimum_leads_target>
 *     </entry_points>
 *
 *     <complications>
 *       <complication>
 *         <id>complication:time-limit</id>
 *         <description>The ritual happens at midnight</description>
 *         <type>time</type>
 *         <resolutions>
 *           <resolution>Rush in before prepared</resolution>
 *           <resolution>Find a way to delay the ritual</resolution>
 *         </resolutions>
 *       </complication>
 *     </complications>
 *
 *     <outcomes>
 *       <victory>
 *         <description>The heiress is rescued and the cult thwarted.</description>
 *         <consequences>
 *           <consequence>Lord Vance becomes a powerful ally</consequence>
 *           <consequence>The cult is weakened</consequence>
 *         </consequences>
 *         <flags_set>
 *           <flag>heiress_rescued</flag>
 *         </flags_set>
 *       </victory>
 *       <failure>
 *         <description>The ritual completes, empowering the cult.</description>
 *         <consequences>
 *           <consequence>The cult gains dark power</consequence>
 *           <consequence>Lord Vance becomes an enemy</consequence>
 *         </consequences>
 *       </failure>
 *     </outcomes>
 *
 *     <gm_guidance>
 *       <themes>
 *         <theme>Rescue against the clock</theme>
 *         <theme>Hidden evil in high society</theme>
 *       </themes>
 *       <tone_notes>Tense and urgent, with moments of horror.</tone_notes>
 *       <anticipated_approaches>
 *         <approach>
 *           <approach>Stealth infiltration</approach>
 *           <response>Guards are alert but can be distracted</response>
 *         </approach>
 *       </anticipated_approaches>
 *     </gm_guidance>
 *
 *     <tags>
 *       <tag>rescue</tag>
 *       <tag>cult</tag>
 *     </tags>
 *     <arc_id>arc:cult-conspiracy</arc_id>
 *     <layer>1</layer>
 *   </situation>
 * </situations>
 * ```
 */
export function parseSituationsXML(output: string): WorldSituation[] {
  const situationsBlock = extractRequiredTag(output, "situations");
  const situationBlocks = extractAllTags(situationsBlock, "situation");

  return situationBlocks.map((block) => {
    // Parse stakes
    const stakesBlock = extractRequiredTag(block, "stakes");
    const stakes = {
      risks: extractAllTags(extractRequiredTag(stakesBlock, "risks"), "risk"),
      opportunities: extractAllTags(
        extractRequiredTag(stakesBlock, "opportunities"),
        "opportunity"
      ),
      primaryVictim: extractTag(stakesBlock, "primary_victim"),
      ifIgnored: extractRequiredTag(stakesBlock, "if_ignored"),
    };

    // Parse actors
    const actorsBlock = extractRequiredTag(block, "actors");
    const actors = extractAllTags(actorsBlock, "actor").map((actorBlock) => ({
      entityId: extractRequiredTag(actorBlock, "entity_id"),
      agenda: extractRequiredTag(actorBlock, "agenda"),
      leverage: extractRequiredTag(actorBlock, "leverage"),
      defaultAction: extractRequiredTag(actorBlock, "default_action"),
      isPrimaryAntagonist: extractBoolean(actorBlock, "is_primary_antagonist", false),
    }));

    // Parse locations
    const locationsBlock = extractRequiredTag(block, "locations");
    const primaryBlock = extractRequiredTag(locationsBlock, "primary");
    const relatedBlock = extractTag(locationsBlock, "related");
    const detailsBlock = extractTag(locationsBlock, "details");

    const locations = {
      primary: extractAllTags(primaryBlock, "location_id"),
      related: relatedBlock
        ? extractAllTags(relatedBlock, "location_id")
        : undefined,
      details: detailsBlock
        ? extractAllTags(detailsBlock, "detail").reduce(
            (acc, detailBlock) => {
              const locId = extractRequiredTag(detailBlock, "location_id");
              acc[locId] = extractRequiredTag(detailBlock, "info");
              return acc;
            },
            {} as Record<string, string>
          )
        : undefined,
    };

    // Parse outgoing leads
    const outgoingLeadsBlock = extractTag(block, "outgoing_leads");
    const outgoingLeads = outgoingLeadsBlock
      ? extractAllTags(outgoingLeadsBlock, "lead").map((leadBlock) => {
          const discoveryBlock = extractRequiredTag(leadBlock, "discovery");
          const testBlock = extractTag(discoveryBlock, "test");

          return {
            id: extractRequiredTag(leadBlock, "id"),
            information: extractRequiredTag(leadBlock, "information"),
            targetSituationId: extractRequiredTag(leadBlock, "target_situation_id"),
            discovery: {
              method: extractRequiredEnum(
                discoveryBlock,
                "method",
                DISCOVERY_METHOD_VALUES
              ),
              sourceId: extractTag(discoveryBlock, "source_id"),
              description: extractRequiredTag(discoveryBlock, "description"),
              test: testBlock
                ? {
                    ability: extractRequiredEnum(testBlock, "ability", ABILITY_VALUES),
                    difficulty: extractRequiredInt(testBlock, "difficulty"),
                    skill: extractTag(testBlock, "skill"),
                  }
                : undefined,
            },
            prominence: extractRequiredEnum(leadBlock, "prominence", PROMINENCE_VALUES),
            prerequisites: (() => {
              const prereqBlock = extractTag(leadBlock, "prerequisites");
              if (!prereqBlock) return undefined;
              return {
                requiredFlags: (() => {
                  const flagsBlock = extractTag(prereqBlock, "required_flags");
                  return flagsBlock
                    ? extractAllTags(flagsBlock, "flag")
                    : undefined;
                })(),
                blockedByFlags: (() => {
                  const flagsBlock = extractTag(prereqBlock, "blocked_by_flags");
                  return flagsBlock
                    ? extractAllTags(flagsBlock, "flag")
                    : undefined;
                })(),
              };
            })(),
            gmNotes: extractTag(leadBlock, "gm_notes"),
          };
        })
      : [];

    // Parse entry points
    const entryPointsBlock = extractRequiredTag(block, "entry_points");
    const incomingLeadIdsBlock = extractTag(entryPointsBlock, "incoming_lead_ids");
    const directDiscoveryBlock = extractTag(entryPointsBlock, "direct_discovery");

    const entryPoints = {
      incomingLeadIds: incomingLeadIdsBlock
        ? extractAllTags(incomingLeadIdsBlock, "lead_id")
        : [],
      directDiscovery: directDiscoveryBlock
        ? extractAllTags(directDiscoveryBlock, "discovery").map((discBlock) => ({
            method: extractRequiredTag(discBlock, "method"),
            description: extractRequiredTag(discBlock, "description"),
            locationId: extractTag(discBlock, "location_id"),
            npcId: extractTag(discBlock, "npc_id"),
          }))
        : [],
      minimumLeadsTarget: extractOptionalInt(entryPointsBlock, "minimum_leads_target") ?? 3,
    };

    // Parse complications
    const complicationsBlock = extractTag(block, "complications");
    const complications = complicationsBlock
      ? extractAllTags(complicationsBlock, "complication").map((compBlock) => ({
          id: extractRequiredTag(compBlock, "id"),
          description: extractRequiredTag(compBlock, "description"),
          type: extractRequiredEnum(compBlock, "type", COMPLICATION_TYPE_VALUES),
          resolutions: extractAllTags(
            extractRequiredTag(compBlock, "resolutions"),
            "resolution"
          ),
        }))
      : [];

    // Parse outcomes
    const outcomesBlock = extractRequiredTag(block, "outcomes");

    const victoryBlock = extractRequiredTag(outcomesBlock, "victory");
    const victory = {
      description: extractRequiredTag(victoryBlock, "description"),
      consequences: extractAllTags(
        extractRequiredTag(victoryBlock, "consequences"),
        "consequence"
      ),
      flagsSet: (() => {
        const flagsBlock = extractTag(victoryBlock, "flags_set");
        return flagsBlock ? extractAllTags(flagsBlock, "flag") : undefined;
      })(),
    };

    const failureBlock = extractRequiredTag(outcomesBlock, "failure");
    const failure = {
      description: extractRequiredTag(failureBlock, "description"),
      consequences: extractAllTags(
        extractRequiredTag(failureBlock, "consequences"),
        "consequence"
      ),
      flagsSet: (() => {
        const flagsBlock = extractTag(failureBlock, "flags_set");
        return flagsBlock ? extractAllTags(flagsBlock, "flag") : undefined;
      })(),
    };

    const partialBlock = extractTag(outcomesBlock, "partial");
    const partial = partialBlock
      ? extractAllTags(partialBlock, "outcome").map((outcomeBlock) => ({
          name: extractRequiredTag(outcomeBlock, "name"),
          description: extractRequiredTag(outcomeBlock, "description"),
          consequences: extractAllTags(
            extractRequiredTag(outcomeBlock, "consequences"),
            "consequence"
          ),
          flagsSet: (() => {
            const flagsBlock = extractTag(outcomeBlock, "flags_set");
            return flagsBlock ? extractAllTags(flagsBlock, "flag") : undefined;
          })(),
        }))
      : undefined;

    const wildcardsBlock = extractTag(outcomesBlock, "wildcards");
    const wildcards = wildcardsBlock
      ? extractAllTags(wildcardsBlock, "wildcard")
      : undefined;

    const outcomes = { victory, failure, partial, wildcards };

    // Parse GM guidance
    const gmGuidanceBlock = extractRequiredTag(block, "gm_guidance");
    const gmGuidance = {
      themes: extractAllTags(extractRequiredTag(gmGuidanceBlock, "themes"), "theme"),
      toneNotes: extractRequiredTag(gmGuidanceBlock, "tone_notes"),
      anticipatedApproaches: extractAllTags(
        extractRequiredTag(gmGuidanceBlock, "anticipated_approaches"),
        "approach"
      ).map((approachBlock) => ({
        approach: extractRequiredTag(approachBlock, "approach"),
        response: extractRequiredTag(approachBlock, "response"),
      })),
      foreshadowing: (() => {
        const foreshadowBlock = extractTag(gmGuidanceBlock, "foreshadowing");
        return foreshadowBlock
          ? extractAllTags(foreshadowBlock, "element")
          : undefined;
      })(),
      arcConnections: (() => {
        const arcBlock = extractTag(gmGuidanceBlock, "arc_connections");
        return arcBlock ? extractAllTags(arcBlock, "connection") : undefined;
      })(),
    };

    // Parse tags
    const tagsBlock = extractTag(block, "tags");
    const tags = tagsBlock ? extractAllTags(tagsBlock, "tag") : [];

    // Parse clock (optional - complex structure)
    const clockBlock = extractTag(block, "clock");
    const clock = clockBlock
      ? {
          id: extractRequiredTag(clockBlock, "id"),
          name: extractRequiredTag(clockBlock, "name"),
          doom: extractRequiredTag(clockBlock, "doom"),
          stages: extractAllTags(
            extractRequiredTag(clockBlock, "stages"),
            "stage"
          ).map((stageBlock) => {
            const triggerBlock = extractRequiredTag(stageBlock, "trigger");
            const triggerType = extractRequiredEnum(
              triggerBlock,
              "type",
              CLOCK_TRIGGER_TYPE_VALUES
            );

            let triggerData: unknown;

            if (triggerType === "time") {
              triggerData = {
                type: "time",
                minutesFromStart: extractRequiredInt(triggerBlock, "minutes_from_start"),
              };
            } else if (triggerType === "event") {
              triggerData = {
                type: "event",
                eventDescription: extractRequiredTag(triggerBlock, "event_description"),
                flag: extractTag(triggerBlock, "flag"),
              };
            } else {
              triggerData = {
                type: "playerInaction",
                minutesOfInaction: extractRequiredInt(triggerBlock, "minutes_of_inaction"),
              };
            }

            // Validate trigger against Zod schema
            const triggerResult = ClockTriggerSchema.safeParse(triggerData);
            if (!triggerResult.success) {
              throw new Error(
                `Invalid clock trigger: ${triggerResult.error.message}`
              );
            }
            const trigger: ClockTrigger = triggerResult.data;

            const consequencesBlock = extractRequiredTag(stageBlock, "consequences");
            return {
              id: extractRequiredTag(stageBlock, "id"),
              name: extractRequiredTag(stageBlock, "name"),
              description: extractRequiredTag(stageBlock, "description"),
              trigger,
              consequences: {
                setFlags: (() => {
                  const flagsBlock = extractTag(consequencesBlock, "set_flags");
                  return flagsBlock ? extractAllTags(flagsBlock, "flag") : undefined;
                })(),
                removeFlags: (() => {
                  const flagsBlock = extractTag(consequencesBlock, "remove_flags");
                  return flagsBlock ? extractAllTags(flagsBlock, "flag") : undefined;
                })(),
                npcChanges: (() => {
                  const changesBlock = extractTag(consequencesBlock, "npc_changes");
                  return changesBlock
                    ? extractAllTags(changesBlock, "change").map((changeBlock) => ({
                        npcId: extractRequiredTag(changeBlock, "npc_id"),
                        change: extractRequiredTag(changeBlock, "change"),
                      }))
                    : undefined;
                })(),
                locationChanges: (() => {
                  const changesBlock = extractTag(consequencesBlock, "location_changes");
                  return changesBlock
                    ? extractAllTags(changesBlock, "change").map((changeBlock) => ({
                        locationId: extractRequiredTag(changeBlock, "location_id"),
                        change: extractRequiredTag(changeBlock, "change"),
                      }))
                    : undefined;
                })(),
                leadChanges: (() => {
                  const changesBlock = extractTag(consequencesBlock, "lead_changes");
                  return changesBlock
                    ? extractAllTags(changesBlock, "change").map((changeBlock) => ({
                        leadId: extractRequiredTag(changeBlock, "lead_id"),
                        available: extractBoolean(changeBlock, "available", true),
                      }))
                    : undefined;
                })(),
                narrative: extractRequiredTag(consequencesBlock, "narrative"),
              },
              reversible: extractBoolean(stageBlock, "reversible", false),
            };
          }),
          currentStage: null,
          startedAt: null,
          paused: false,
        }
      : undefined;

    const situation: WorldSituation = {
      id: extractRequiredTag(block, "id"),
      name: extractRequiredTag(block, "name"),
      description: extractRequiredTag(block, "description"),
      status: extractRequiredEnum(block, "status", STATUS_VALUES),
      stakes,
      actors,
      locations,
      clock,
      outgoingLeads,
      entryPoints,
      complications,
      outcomes,
      gmGuidance,
      tags,
      arcId: extractTag(block, "arc_id"),
      layer: extractOptionalInt(block, "layer"),
    };

    // Validate against Zod schema
    return WorldSituationSchema.parse(situation);
  });
}
