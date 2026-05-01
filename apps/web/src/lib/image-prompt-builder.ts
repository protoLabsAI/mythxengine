/**
 * Image Prompt Builder
 *
 * Utilities for generating image prompts from world pack entities.
 * Extracts visual descriptions and combines with world aesthetic styles.
 */

import type {
  WorldArchetype,
  WorldNPC,
  WorldMonster,
  WorldLocation,
  WorldItem,
  WorldFaction,
  WorldAesthetic,
  ImageRole,
  ImageEntityType,
} from "@mythxengine/worlds";

/**
 * Configuration for prompt building
 */
export interface PromptBuilderConfig {
  /** World aesthetic for style consistency */
  aesthetic?: WorldAesthetic;
  /** Custom style suffix to append */
  styleOverride?: string;
  /** Include negative prompt suggestions */
  includeNegative?: boolean;
}

/**
 * Result from prompt building
 */
export interface BuiltPrompt {
  /** The main positive prompt */
  prompt: string;
  /** Suggested negative prompt */
  negativePrompt?: string;
  /** Suggested dimensions based on role */
  suggestedWidth: 512 | 768 | 1024;
  suggestedHeight: 512 | 768 | 1024;
}

/**
 * Default negative prompts for different contexts
 */
const DEFAULT_NEGATIVES = {
  character: "blurry, low quality, deformed, bad anatomy, extra limbs, text, watermark",
  location: "blurry, low quality, text, watermark, people, characters",
  item: "blurry, low quality, text, watermark, hands, person holding",
  emblem: "blurry, low quality, text, photo-realistic, 3d render",
};

/**
 * Get suggested dimensions for an image role
 */
function getDimensionsForRole(role: ImageRole): {
  width: 512 | 768 | 1024;
  height: 512 | 768 | 1024;
} {
  switch (role) {
    case "portrait":
      return { width: 768, height: 1024 };
    case "fullBody":
      return { width: 768, height: 1024 };
    case "icon":
      return { width: 512, height: 512 };
    case "token":
      return { width: 512, height: 512 };
    case "banner":
      return { width: 1024, height: 512 };
    case "scene":
      return { width: 1024, height: 1024 };
    default:
      return { width: 1024, height: 1024 };
  }
}

/**
 * Build style suffix from world aesthetic
 */
function buildStyleSuffix(aesthetic?: WorldAesthetic): string {
  if (!aesthetic) return "";

  const parts: string[] = [];

  if (aesthetic.visualStyle) {
    parts.push(aesthetic.visualStyle);
  }

  if (aesthetic.inspirations?.length) {
    // Include up to 2 inspirations for style guidance
    const inspirations = aesthetic.inspirations.slice(0, 2).join(", ");
    parts.push(`inspired by ${inspirations}`);
  }

  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

/**
 * Build a prompt for an archetype/character class
 */
export function buildArchetypePrompt(
  archetype: WorldArchetype,
  role: ImageRole = "portrait",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  // Use visualDescription if available, otherwise build from other fields
  let basePrompt: string;
  if (archetype.visualDescription) {
    basePrompt = archetype.visualDescription;
  } else {
    // Build from description, background, and name
    const parts = [`${archetype.name}`, archetype.tagline];
    if (archetype.description) {
      // Extract visual elements from description (first sentence or two)
      const descParts = archetype.description.split(".").slice(0, 2).join(".");
      parts.push(descParts);
    }
    basePrompt = parts.join(", ");
  }

  // Add role-specific framing
  let framedPrompt: string;
  switch (role) {
    case "portrait":
      framedPrompt = `portrait of a ${basePrompt}, bust shot, detailed face`;
      break;
    case "fullBody":
      framedPrompt = `full body illustration of a ${basePrompt}, dynamic pose`;
      break;
    case "token":
      framedPrompt = `circular token portrait of a ${basePrompt}, simple background`;
      break;
    default:
      framedPrompt = basePrompt;
  }

  // Add style
  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.character : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for an NPC
 */
export function buildNPCPrompt(
  npc: WorldNPC,
  role: ImageRole = "portrait",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  let basePrompt: string;
  if (npc.visualDescription) {
    basePrompt = npc.visualDescription;
  } else {
    // Build from name, description, and personality
    const parts = [npc.name, npc.description];
    if (npc.personality) {
      parts.push(`${npc.personality} demeanor`);
    }
    basePrompt = parts.join(", ");
  }

  let framedPrompt: string;
  switch (role) {
    case "portrait":
      framedPrompt = `portrait of ${basePrompt}, character portrait, detailed face`;
      break;
    case "token":
      framedPrompt = `circular token portrait of ${basePrompt}, simple background`;
      break;
    default:
      framedPrompt = basePrompt;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.character : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for a monster
 */
export function buildMonsterPrompt(
  monster: WorldMonster,
  role: ImageRole = "portrait",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  let basePrompt: string;
  if (monster.visualDescription) {
    basePrompt = monster.visualDescription;
  } else {
    // Build from name, description, and encounter text
    const parts = [monster.name, monster.description];
    if (monster.encounterText) {
      // Extract visual cues from encounter text
      const encounterParts = monster.encounterText.split(".").slice(0, 1).join(".");
      if (encounterParts) parts.push(encounterParts);
    }
    basePrompt = parts.join(", ");
  }

  // Add threat tier context
  const threatContext =
    monster.threat === "boss"
      ? "imposing, powerful"
      : monster.threat === "elite"
        ? "menacing"
        : monster.threat === "minion"
          ? "lesser creature"
          : "";

  let framedPrompt: string;
  switch (role) {
    case "portrait":
      framedPrompt = `creature portrait of ${basePrompt}, ${threatContext}, detailed`;
      break;
    case "token":
      framedPrompt = `circular token of ${basePrompt}, combat token, simple background`;
      break;
    case "scene":
      framedPrompt = `${basePrompt} in its lair, ${threatContext}, dramatic lighting`;
      break;
    default:
      framedPrompt = `${basePrompt}, ${threatContext}`;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.character : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for a location
 */
export function buildLocationPrompt(
  location: WorldLocation,
  role: ImageRole = "scene",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  let basePrompt: string;
  if (location.visualDescription) {
    basePrompt = location.visualDescription;
  } else {
    // Build from name, description, atmosphere, and features
    const parts = [location.name, location.description];
    if (location.atmosphere) {
      parts.push(location.atmosphere);
    }
    if (location.features?.length) {
      parts.push(location.features.slice(0, 3).join(", "));
    }
    basePrompt = parts.join(", ");
  }

  // Add location type context
  const typeContext =
    location.type === "dungeon"
      ? "dark, underground"
      : location.type === "wilderness"
        ? "outdoor, natural"
        : location.type === "settlement"
          ? "populated area"
          : "";

  let framedPrompt: string;
  switch (role) {
    case "scene":
      framedPrompt = `${basePrompt}, ${typeContext}, environment art, detailed scenery`;
      break;
    case "banner":
      framedPrompt = `panoramic view of ${basePrompt}, ${typeContext}, wide shot`;
      break;
    case "icon":
      framedPrompt = `iconic representation of ${basePrompt}, simple, symbolic`;
      break;
    default:
      framedPrompt = `${basePrompt}, ${typeContext}`;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.location : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for an item
 */
export function buildItemPrompt(
  item: WorldItem,
  role: ImageRole = "icon",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  let basePrompt: string;
  if (item.visualDescription) {
    basePrompt = item.visualDescription;
  } else {
    // Build from name, description, and flavor
    const parts = [item.name, item.description];
    if (item.flavor) {
      parts.push(item.flavor);
    }
    basePrompt = parts.join(", ");
  }

  // Add item kind context
  const kindContext =
    item.kind === "weapon"
      ? "weapon"
      : item.kind === "armor"
        ? "armor piece"
        : item.kind === "consumable"
          ? "potion or consumable"
          : "item";

  let framedPrompt: string;
  switch (role) {
    case "icon":
      framedPrompt = `${kindContext}: ${basePrompt}, item icon, centered, simple background`;
      break;
    case "scene":
      framedPrompt = `${basePrompt} displayed on a table, ${kindContext}, detailed`;
      break;
    default:
      framedPrompt = `${basePrompt}, ${kindContext}`;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.item : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for a faction emblem/banner
 */
export function buildFactionPrompt(
  faction: WorldFaction,
  role: ImageRole = "icon",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { aesthetic, styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  let basePrompt: string;
  if (faction.visualDescription) {
    basePrompt = faction.visualDescription;
  } else {
    // Build from name, description, and values
    const parts = [`${faction.name} faction emblem`, faction.description];
    if (faction.values?.length) {
      parts.push(`representing ${faction.values.slice(0, 2).join(" and ")}`);
    }
    basePrompt = parts.join(", ");
  }

  let framedPrompt: string;
  switch (role) {
    case "icon":
      framedPrompt = `${basePrompt}, heraldic emblem, coat of arms style, symbolic`;
      break;
    case "banner":
      framedPrompt = `${basePrompt}, faction banner, flag design, dramatic`;
      break;
    default:
      framedPrompt = basePrompt;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.emblem : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Build a prompt for the world itself (cover art, etc.)
 */
export function buildWorldPrompt(
  worldName: string,
  tagline: string,
  aesthetic: WorldAesthetic,
  role: ImageRole = "banner",
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  const { styleOverride, includeNegative = true } = config;
  const dimensions = getDimensionsForRole(role);

  const themes = aesthetic.themes?.slice(0, 3).join(", ") || "";
  const basePrompt = `${worldName}, ${tagline}, ${themes}`;

  let framedPrompt: string;
  switch (role) {
    case "banner":
      framedPrompt = `epic panoramic scene representing ${basePrompt}, cover art, dramatic`;
      break;
    case "scene":
      framedPrompt = `iconic scene from ${basePrompt}, establishing shot`;
      break;
    case "icon":
      framedPrompt = `symbolic representation of ${basePrompt}, logo style`;
      break;
    default:
      framedPrompt = basePrompt;
  }

  const styleSuffix = styleOverride || buildStyleSuffix(aesthetic);
  const prompt = `${framedPrompt}${styleSuffix}`;

  return {
    prompt,
    negativePrompt: includeNegative ? DEFAULT_NEGATIVES.location : undefined,
    suggestedWidth: dimensions.width,
    suggestedHeight: dimensions.height,
  };
}

/**
 * Generic prompt builder that dispatches to the appropriate entity-specific builder
 */
export function buildEntityPrompt(
  entityType: ImageEntityType,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entity: any,
  role: ImageRole,
  config: PromptBuilderConfig = {}
): BuiltPrompt {
  switch (entityType) {
    case "archetype":
      return buildArchetypePrompt(entity as WorldArchetype, role, config);
    case "npc":
      return buildNPCPrompt(entity as WorldNPC, role, config);
    case "monster":
      return buildMonsterPrompt(entity as WorldMonster, role, config);
    case "location":
      return buildLocationPrompt(entity as WorldLocation, role, config);
    case "item":
      return buildItemPrompt(entity as WorldItem, role, config);
    case "faction":
      return buildFactionPrompt(entity as WorldFaction, role, config);
    default:
      // Fallback for unknown types
      return {
        prompt: entity.name || entity.description || "fantasy illustration",
        suggestedWidth: 1024,
        suggestedHeight: 1024,
      };
  }
}
