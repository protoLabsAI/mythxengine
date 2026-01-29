/**
 * World Schema
 *
 * Defines the structure for complete world content packs.
 * Adapted from content-creation-system for system-agnostic RPG generation.
 */

import { z } from "zod";

// ============================================================================
// WORLD METADATA
// ============================================================================

/**
 * World aesthetic configuration (for AI guidance)
 */
export const WorldAestheticSchema = z.object({
  /** Visual style description */
  visualStyle: z.string(),
  /** Emotional tone */
  tone: z.string(),
  /** Core themes */
  themes: z.array(z.string()),
  /** Creative inspirations */
  inspirations: z.array(z.string()),
});

export type WorldAesthetic = z.infer<typeof WorldAestheticSchema>;

/**
 * World gameplay settings
 */
export const WorldSettingsSchema = z.object({
  /** How deadly is combat? */
  lethality: z.enum(["low", "medium", "high", "brutal"]),
  /** How common is magic? */
  magicLevel: z.enum(["none", "rare", "common", "high"]),
  /** Technology era */
  technologyLevel: z.enum(["primitive", "medieval", "renaissance", "industrial", "modern", "futuristic"]),
  /** How present is the supernatural? */
  supernaturalPresence: z.enum(["subtle", "common", "pervasive"]),
});

export type WorldSettings = z.infer<typeof WorldSettingsSchema>;

/**
 * World content counts (for validation)
 */
export const WorldContentCountsSchema = z.object({
  archetypes: z.number(),
  items: z.number(),
  monsters: z.number(),
  encounters: z.number(),
  conditions: z.number(),
  locations: z.number(),
  npcs: z.number().optional(),
  factions: z.number().optional(),
});

export type WorldContentCounts = z.infer<typeof WorldContentCountsSchema>;

/**
 * World metadata
 */
export const WorldMetaSchema = z.object({
  /** Unique identifier */
  id: z.string(),
  /** Display name */
  name: z.string(),
  /** One-line hook */
  tagline: z.string(),
  /** Semantic version */
  version: z.string(),
  /** Aesthetic guidance */
  aesthetic: WorldAestheticSchema,
  /** Gameplay tuning */
  settings: WorldSettingsSchema,
  /** Content counts */
  contentCounts: WorldContentCountsSchema,
});

export type WorldMeta = z.infer<typeof WorldMetaSchema>;

// ============================================================================
// ABILITIES (re-export for convenience)
// ============================================================================

export const AbilitiesSchema = z.object({
  STR: z.number().min(-3).max(3),
  AGI: z.number().min(-3).max(3),
  WIT: z.number().min(-3).max(3),
  CON: z.number().min(-3).max(3),
});

export const AbilityNameSchema = z.enum(["STR", "AGI", "WIT", "CON"]);
export type AbilityName = z.infer<typeof AbilityNameSchema>;

// ============================================================================
// ARCHETYPE
// ============================================================================

/**
 * Starting stats for an archetype
 */
export const ArchetypeStartingStatsSchema = z.object({
  abilities: AbilitiesSchema,
  hp: z.number().min(1),
  maxHp: z.number().min(1),
});

export type ArchetypeStartingStats = z.infer<typeof ArchetypeStartingStatsSchema>;

/**
 * Archetype feature
 */
export const ArchetypeFeatureSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});

export type ArchetypeFeature = z.infer<typeof ArchetypeFeatureSchema>;

/**
 * A playable archetype in a world
 */
export const WorldArchetypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),

  /** Starting stats */
  starting: ArchetypeStartingStatsSchema,

  /** Starting equipment (item IDs) */
  startingItems: z.array(z.string()),

  /** Class features */
  features: z.array(ArchetypeFeatureSchema),

  /** Playstyle guidance */
  playstyle: z.string(),

  /** Background lore */
  background: z.string(),

  /** Flavor text */
  flavor: z.string(),
});

export type WorldArchetype = z.infer<typeof WorldArchetypeSchema>;

// ============================================================================
// ITEM
// ============================================================================

/**
 * Item kind
 */
export const ItemKindSchema = z.enum(["weapon", "armor", "consumable", "special", "misc"]);
export type ItemKind = z.infer<typeof ItemKindSchema>;

/**
 * Weapon properties
 */
export const WeaponPropsSchema = z.object({
  damage: z.string(),
  ability: AbilityNameSchema,
  properties: z.array(z.string()).optional(),
});

export type WeaponProps = z.infer<typeof WeaponPropsSchema>;

/**
 * Armor properties
 */
export const ArmorPropsSchema = z.object({
  damageReduction: z.number(),
  properties: z.array(z.string()).optional(),
});

export type ArmorProps = z.infer<typeof ArmorPropsSchema>;

/**
 * Consumable properties
 */
export const ConsumablePropsSchema = z.object({
  uses: z.number(),
  effect: z.string(),
  effectDescription: z.string(),
});

export type ConsumableProps = z.infer<typeof ConsumablePropsSchema>;

/**
 * An item in a world
 */
export const WorldItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: ItemKindSchema,
  description: z.string(),

  /** Thematic flavor text */
  flavor: z.string(),

  /** Tags for filtering */
  tags: z.array(z.string()),

  /** Inventory slots consumed */
  slots: z.number(),

  /** Weapon properties (if weapon) */
  weapon: WeaponPropsSchema.optional(),

  /** Armor properties (if armor) */
  armor: ArmorPropsSchema.optional(),

  /** Consumable properties (if consumable) */
  consumable: ConsumablePropsSchema.optional(),
});

export type WorldItem = z.infer<typeof WorldItemSchema>;

// ============================================================================
// MONSTER
// ============================================================================

/**
 * Monster morale configuration
 */
export const MonsterMoraleSchema = z.object({
  /** Morale threshold (1-10) */
  threshold: z.number().min(1).max(10),
  /** When to check morale */
  checkWhen: z.enum(["belowHalfHP", "allyDies", "firstHit", "never"]),
  /** Auto-flee HP threshold */
  fleesBelowHP: z.number().optional(),
});

export type MonsterMorale = z.infer<typeof MonsterMoraleSchema>;

/**
 * Monster tactics (AI guidance)
 */
export const MonsterTacticsSchema = z.object({
  preferredRange: z.enum(["melee", "ranged", "any"]),
  targetPriority: z.enum(["weakest", "strongest", "nearest", "random"]),
  specialBehavior: z.string().optional(),
});

export type MonsterTactics = z.infer<typeof MonsterTacticsSchema>;

/**
 * Monster attack
 */
export const MonsterAttackSchema = z.object({
  name: z.string(),
  ability: AbilityNameSchema,
  damage: z.string(),
  properties: z.array(z.string()).optional(),
  flavor: z.string(),
});

export type MonsterAttack = z.infer<typeof MonsterAttackSchema>;

/**
 * Threat tier for monsters
 */
export const ThreatTierSchema = z.enum(["minion", "standard", "elite", "boss"]);
export type ThreatTier = z.infer<typeof ThreatTierSchema>;

/**
 * A monster in a world
 */
export const WorldMonsterSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),

  /** Base stats */
  hp: z.number().min(1),
  armor: z.number().min(0),
  abilities: AbilitiesSchema,

  /** Threat tier */
  threat: ThreatTierSchema,

  /** Combat attacks */
  attacks: z.array(MonsterAttackSchema),

  /** Special abilities (condition IDs or descriptions) */
  specialAbilities: z.array(z.string()),

  /** Morale and fleeing */
  morale: MonsterMoraleSchema,

  /** Combat AI guidance */
  tactics: MonsterTacticsSchema,

  /** World lore */
  lore: z.string(),

  /** Text when encountered */
  encounterText: z.string(),

  /** Text when defeated */
  deathText: z.string(),
});

export type WorldMonster = z.infer<typeof WorldMonsterSchema>;

// ============================================================================
// ENCOUNTER
// ============================================================================

/**
 * Encounter type
 */
export const EncounterTypeSchema = z.enum(["combat", "event", "social"]);
export type EncounterType = z.infer<typeof EncounterTypeSchema>;

/**
 * Combat encounter setup
 */
export const CombatSetupSchema = z.object({
  /** Monster spawns */
  monsters: z.array(z.object({
    monsterId: z.string(),
    count: z.union([z.number(), z.string()]), // number or dice expression
  })),
  /** Starting conditions */
  surprise: z.enum(["none", "enemies", "party"]).optional(),
  /** Environment */
  environment: z.object({
    lighting: z.enum(["bright", "dim", "dark"]),
    terrain: z.enum(["open", "cramped", "hazardous"]),
    hazards: z.array(z.string()).optional(),
  }).optional(),
});

export type CombatSetup = z.infer<typeof CombatSetupSchema>;

/**
 * Event encounter choice
 */
export const EventChoiceSchema = z.object({
  text: z.string(),
  test: z.object({
    ability: AbilityNameSchema,
    difficulty: z.number(),
  }).optional(),
  successOutcome: z.string(),
  failureOutcome: z.string().optional(),
});

export type EventChoice = z.infer<typeof EventChoiceSchema>;

/**
 * Event encounter setup
 */
export const EventSetupSchema = z.object({
  choices: z.array(EventChoiceSchema),
});

export type EventSetup = z.infer<typeof EventSetupSchema>;

/**
 * Social encounter setup
 */
export const SocialSetupSchema = z.object({
  npcIds: z.array(z.string()),
  initialAttitude: z.enum(["friendly", "neutral", "hostile"]),
  negotiable: z.boolean(),
});

export type SocialSetup = z.infer<typeof SocialSetupSchema>;

/**
 * An encounter in a world
 */
export const WorldEncounterSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: EncounterTypeSchema,
  description: z.string(),

  /** Narrative text when encounter begins */
  text: z.string(),

  /** GM guidance */
  gmGuidance: z.string(),

  /** Possible outcomes */
  outcomes: z.array(z.string()),

  /** Combat setup (if combat) */
  combat: CombatSetupSchema.optional(),

  /** Event setup (if event) */
  event: EventSetupSchema.optional(),

  /** Social setup (if social) */
  social: SocialSetupSchema.optional(),
});

export type WorldEncounter = z.infer<typeof WorldEncounterSchema>;

// ============================================================================
// LOCATION
// ============================================================================

/**
 * A location in a world
 */
export const WorldLocationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),

  /** Type of location */
  type: z.enum(["settlement", "dungeon", "wilderness", "landmark", "building"]),

  /** Atmospheric details */
  atmosphere: z.string(),

  /** What can be found here */
  features: z.array(z.string()),

  /** Connected location IDs */
  connections: z.array(z.string()),

  /** Encounter IDs that can occur here */
  encounters: z.array(z.string()),

  /** NPC IDs present at this location */
  npcs: z.array(z.string()),

  /** Secrets or hidden content */
  secrets: z.array(z.string()).optional(),

  /** GM notes */
  gmNotes: z.string().optional(),
});

export type WorldLocation = z.infer<typeof WorldLocationSchema>;

// ============================================================================
// NPC
// ============================================================================

/**
 * Narrative role an NPC plays in the story
 */
export const NarrativeRoleSchema = z.enum([
  "quest_giver",
  "ally",
  "obstacle",
  "information",
  "antagonist",
  "merchant",
  "background",
]);

export type NarrativeRole = z.infer<typeof NarrativeRoleSchema>;

/**
 * An NPC in a world
 */
export const WorldNPCSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),

  /** Personality traits */
  personality: z.string(),

  /** What drives this NPC */
  motivation: z.string(),

  /** Initial attitude */
  attitude: z.enum(["friendly", "neutral", "hostile", "unknown"]),

  /** Example dialogue or speech patterns */
  dialogueHints: z.array(z.string()),

  /** Role this NPC plays in the narrative */
  narrativeRole: NarrativeRoleSchema,

  /** Location IDs where this NPC can be found */
  locations: z.array(z.string()).optional(),

  /** Relationships to other NPCs/characters */
  relationships: z.record(z.string()).optional(),

  /** Secrets this NPC knows or hides */
  secrets: z.array(z.string()).optional(),
});

export type WorldNPC = z.infer<typeof WorldNPCSchema>;

// ============================================================================
// FACTION
// ============================================================================

/**
 * A faction in a world
 */
export const WorldFactionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),

  /** Faction goals */
  goals: z.array(z.string()),

  /** Faction values/principles */
  values: z.array(z.string()),

  /** Member NPC IDs */
  members: z.array(z.string()),

  /** Relationships to other factions */
  relationships: z.record(z.enum(["allied", "neutral", "hostile", "unknown"])),

  /** Resources or power the faction commands */
  resources: z.array(z.string()),
});

export type WorldFaction = z.infer<typeof WorldFactionSchema>;

// ============================================================================
// CONDITION (World-specific)
// ============================================================================

/**
 * A condition effect in a world
 */
export const WorldConditionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  duration: z.union([z.number(), z.literal("permanent"), z.literal("until_rest")]),
  effects: z.array(z.object({
    type: z.string(),
    target: z.string().optional(),
    amount: z.number().optional(),
    description: z.string().optional(),
  })),
  stackable: z.boolean(),
});

export type WorldCondition = z.infer<typeof WorldConditionSchema>;

// ============================================================================
// NARRATIVE GUIDANCE
// ============================================================================

/**
 * Narrative guidance for AI/GM
 */
export const NarrativeGuidanceSchema = z.object({
  /** Example session openers */
  openingScenes: z.array(z.string()),
  /** Story starter hooks */
  plotHooks: z.array(z.string()),
  /** Common conflict types */
  commonConflicts: z.array(z.string()),
  /** How stories typically resolve */
  resolutionPatterns: z.array(z.string()),
});

export type NarrativeGuidance = z.infer<typeof NarrativeGuidanceSchema>;

// ============================================================================
// WORLD CONTENT PACK
// ============================================================================

/**
 * A complete world content pack
 */
export const WorldContentPackSchema = z.object({
  /** World metadata */
  meta: WorldMetaSchema,

  /** Playable archetypes */
  archetypes: z.record(WorldArchetypeSchema),

  /** Items */
  items: z.record(WorldItemSchema),

  /** Monsters */
  monsters: z.record(WorldMonsterSchema),

  /** Encounters */
  encounters: z.record(WorldEncounterSchema),

  /** Conditions (status effects) */
  conditions: z.record(WorldConditionSchema),

  /** Locations */
  locations: z.record(WorldLocationSchema),

  /** NPCs */
  npcs: z.record(WorldNPCSchema),

  /** Factions (optional) */
  factions: z.record(WorldFactionSchema).optional(),

  /** Narrative guidance for AI/GM */
  narrativeGuidance: NarrativeGuidanceSchema,
});

export type WorldContentPack = z.infer<typeof WorldContentPackSchema>;
