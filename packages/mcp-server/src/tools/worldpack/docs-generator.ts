/**
 * World Documentation Generator
 *
 * Generates overview.md and cheatsheet.md for a world pack.
 * Pure string assembly - no LLM required.
 */

import type { WorldContentPack, WorldArchetype, WorldLocation, WorldNPC, WorldMonster } from "@rpg-mcp/worlds";

/**
 * Generate the overview.md document
 * Player-facing world introduction
 */
export function generateOverview(pack: WorldContentPack): string {
  const { meta, archetypes, locations, npcs, narrativeGuidance } = pack;

  const lines: string[] = [];

  // Header
  lines.push(`# ${meta.name}`);
  lines.push(`> ${meta.tagline}`);
  lines.push("");

  // Quick Facts
  lines.push("## Quick Facts");
  lines.push(`- **Tone**: ${meta.aesthetic.tone}`);
  lines.push(`- **Themes**: ${meta.aesthetic.themes.join(", ")}`);
  lines.push(`- **Magic Level**: ${meta.settings.magicLevel}`);
  lines.push(`- **Technology**: ${meta.settings.technologyLevel}`);
  lines.push(`- **Lethality**: ${meta.settings.lethality}`);
  lines.push("");

  // What You Need to Know
  lines.push("## What You Need to Know");
  if (narrativeGuidance?.plotHooks && narrativeGuidance.plotHooks.length > 0) {
    lines.push(narrativeGuidance.plotHooks[0]);
  } else {
    lines.push(`*A world of ${meta.aesthetic.themes.join(" and ")}.*`);
  }
  lines.push("");

  // Character Archetypes
  lines.push("## Character Archetypes");
  lines.push("");
  const archetypeList = Object.values(archetypes) as WorldArchetype[];
  for (const archetype of archetypeList) {
    lines.push(`### ${archetype.name}`);
    lines.push(`*${archetype.tagline}*`);
    lines.push("");
    lines.push(`- **Abilities**: STR ${formatMod(archetype.starting.abilities.STR)}, AGI ${formatMod(archetype.starting.abilities.AGI)}, WIT ${formatMod(archetype.starting.abilities.WIT)}, CON ${formatMod(archetype.starting.abilities.CON)}`);
    lines.push(`- **HP**: ${archetype.starting.hp}`);
    lines.push(`- **Playstyle**: ${archetype.playstyle}`);
    if (archetype.startingItems && archetype.startingItems.length > 0) {
      lines.push(`- **Starting Equipment**: ${archetype.startingItems.join(", ")}`);
    }
    lines.push("");
  }

  // Known Locations
  lines.push("## Known Locations");
  lines.push("");
  const locationList = Object.values(locations) as WorldLocation[];
  for (const location of locationList) {
    lines.push(`### ${location.name}`);
    lines.push(`*${location.type}*`);
    lines.push("");
    lines.push(location.atmosphere || location.description);
    lines.push("");
  }

  // Opening Scenes
  if (narrativeGuidance?.openingScenes && narrativeGuidance.openingScenes.length > 0) {
    lines.push("## Opening Scenes");
    lines.push("");
    lines.push("Here are some ways your story might begin:");
    lines.push("");
    for (let i = 0; i < Math.min(3, narrativeGuidance.openingScenes.length); i++) {
      lines.push(`${i + 1}. ${narrativeGuidance.openingScenes[i]}`);
    }
    lines.push("");
  }

  // Known Figures (public NPC info only)
  lines.push("## Known Figures");
  lines.push("");
  const npcList = Object.values(npcs) as WorldNPC[];
  for (const npc of npcList) {
    // Only show public info - no secrets
    lines.push(`### ${npc.name}`);
    lines.push(`*${npc.narrativeRole}*`);
    lines.push("");
    lines.push(npc.description);
    if (npc.dialogueHints && npc.dialogueHints.length > 0) {
      lines.push("");
      lines.push(`> "${npc.dialogueHints[0]}"`);
    }
    lines.push("");
  }

  // Footer
  lines.push("---");
  lines.push(`*${meta.name} v${meta.version}*`);

  return lines.join("\n");
}

/**
 * Generate the cheatsheet.md document
 * Quick reference for gameplay
 */
export function generateCheatsheet(pack: WorldContentPack): string {
  const { meta, archetypes, locations, npcs, monsters, conditions } = pack;

  const lines: string[] = [];

  // Header
  lines.push(`# ${meta.name} - Quick Reference`);
  lines.push("");

  // Rules Summary - use pack rules config if available, otherwise defaults
  const rules = pack.rules;

  // Difficulty values (from config or defaults)
  const easyDC = rules?.difficulties?.replace?.find(d => d.id === "EASY")?.target
    ?? rules?.difficulties?.add?.find(d => d.id === "EASY")?.target
    ?? 8;
  const standardDC = rules?.difficulties?.replace?.find(d => d.id === "STANDARD")?.target
    ?? rules?.difficulties?.add?.find(d => d.id === "STANDARD")?.target
    ?? 12;
  const hardDC = rules?.difficulties?.replace?.find(d => d.id === "HARD")?.target
    ?? rules?.difficulties?.add?.find(d => d.id === "HARD")?.target
    ?? 16;
  const extremeDC = rules?.difficulties?.replace?.find(d => d.id === "EXTREME")?.target
    ?? rules?.difficulties?.add?.find(d => d.id === "EXTREME")?.target
    ?? 20;

  // Combat values (from config or defaults)
  const defenseBase = rules?.mechanics?.defense?.base ?? 10;
  const defenseAbility = rules?.mechanics?.defense?.ability ?? "AGI";

  lines.push("## Rules Summary");
  lines.push("");
  lines.push("### Tests");
  lines.push("Roll d20 + ability modifier + skill (if applicable) vs Difficulty:");
  lines.push(`- **Easy**: ${easyDC}`);
  lines.push(`- **Standard**: ${standardDC}`);
  lines.push(`- **Hard**: ${hardDC}`);
  lines.push(`- **Extreme**: ${extremeDC}`);
  lines.push("");
  lines.push("### Combat");
  lines.push(`- **Attack**: d20 + ability vs ${defenseBase} + target's ${defenseAbility}`);
  lines.push("- **Damage**: Roll weapon damage, subtract armor");
  lines.push("- **Advantage**: Roll 2d20, keep highest");
  lines.push("- **Disadvantage**: Roll 2d20, keep lowest");
  lines.push("");

  // Abilities
  lines.push("## Abilities");
  lines.push("");
  lines.push("| Ability | Use For |");
  lines.push("|---------|---------|");
  lines.push("| STR | Melee attacks, feats of strength, intimidation |");
  lines.push("| AGI | Ranged attacks, dodging, stealth, acrobatics |");
  lines.push("| WIT | Knowledge, perception, magic, social |");
  lines.push("| CON | Endurance, resistance, concentration |");
  lines.push("");

  // Archetypes Quick Reference
  lines.push("## Archetypes");
  lines.push("");
  lines.push("| Name | HP | Key Ability | Role |");
  lines.push("|------|-----|-------------|------|");
  const archetypeList = Object.values(archetypes) as WorldArchetype[];
  for (const arch of archetypeList) {
    const keyAbility = getKeyAbility(arch.starting.abilities);
    const role = arch.playstyle.split(".")[0].substring(0, 30);
    lines.push(`| ${arch.name} | ${arch.starting.hp} | ${keyAbility} | ${role} |`);
  }
  lines.push("");

  // NPCs Quick Reference
  lines.push("## NPCs");
  lines.push("");
  lines.push("| Name | Role | Attitude |");
  lines.push("|------|------|----------|");
  const npcList = Object.values(npcs) as WorldNPC[];
  for (const npc of npcList) {
    lines.push(`| ${npc.name} | ${npc.narrativeRole} | ${npc.attitude || "neutral"} |`);
  }
  lines.push("");

  // Monsters by Threat
  lines.push("## Monsters by Threat");
  lines.push("");
  const monsterList = Object.values(monsters) as WorldMonster[];
  const threatGroups = groupByThreat(monsterList);

  for (const [tier, tierMonsters] of Object.entries(threatGroups)) {
    if (tierMonsters.length === 0) continue;
    const hpRange = getHPRange(tier);
    lines.push(`### ${capitalizeFirst(tier)} (HP ${hpRange})`);
    lines.push("");
    lines.push("| Name | HP | Armor | Key Attack |");
    lines.push("|------|-----|-------|------------|");
    for (const mon of tierMonsters) {
      const keyAttack = mon.attacks[0]?.name || "None";
      lines.push(`| ${mon.name} | ${mon.hp} | ${mon.armor} | ${keyAttack} |`);
    }
    lines.push("");
  }

  // Locations
  lines.push("## Locations");
  lines.push("");
  lines.push("| Name | Type | Key Feature |");
  lines.push("|------|------|-------------|");
  const locationList = Object.values(locations) as WorldLocation[];
  for (const loc of locationList) {
    const feature = loc.features?.[0] || loc.atmosphere?.substring(0, 30) || "-";
    lines.push(`| ${loc.name} | ${loc.type} | ${feature} |`);
  }
  lines.push("");

  // Conditions Quick Reference
  if (conditions && Object.keys(conditions).length > 0) {
    lines.push("## Conditions");
    lines.push("");
    lines.push("| Name | Effect | Duration |");
    lines.push("|------|--------|----------|");
    for (const cond of Object.values(conditions)) {
      const effect = cond.description.substring(0, 40);
      const duration = typeof cond.duration === "number" ? `${cond.duration} rounds` : cond.duration;
      lines.push(`| ${cond.name} | ${effect}... | ${duration} |`);
    }
    lines.push("");
  }

  // Footer
  lines.push("---");
  lines.push(`*${meta.name} v${meta.version} - Quick Reference*`);

  return lines.join("\n");
}

// Helper functions

function formatMod(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

function getKeyAbility(abilities: Record<string, number>): string {
  let max = -Infinity;
  let key = "WIT";
  for (const [ability, value] of Object.entries(abilities)) {
    if (value > max) {
      max = value;
      key = ability;
    }
  }
  return key;
}

function groupByThreat(monsters: WorldMonster[]): Record<string, WorldMonster[]> {
  const groups: Record<string, WorldMonster[]> = {
    minion: [],
    standard: [],
    elite: [],
    boss: [],
  };
  for (const mon of monsters) {
    const tier = mon.threat || "standard";
    if (groups[tier]) {
      groups[tier].push(mon);
    }
  }
  return groups;
}

function getHPRange(tier: string): string {
  switch (tier) {
    case "minion":
      return "4-6";
    case "standard":
      return "10-14";
    case "elite":
      return "18-24";
    case "boss":
      return "30+";
    default:
      return "?";
  }
}

function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
