/**
 * World summary markdown for system-prompt injection.
 *
 * Extracted from the chat route (it was route-private) so both prompt
 * assemblers — /api/chat and the frame turn executor — inject the same
 * compact world overview (meta/tone/locations/NPCs/situations/opening
 * scenes/plot hooks). Without it the GM model doesn't know what
 * locations or NPCs exist and invents content (frame-loop audit
 * 2026-06-10, gap #2).
 *
 * Cache: keyed by worldPackId. World packs are immutable mid-session
 * (regeneration produces a new pack with a new ID), so rebuilding the
 * same markdown blob from the full pack on every turn is fully
 * redundant work. Edits to a saved pack would invalidate this; if that
 * becomes a real editing surface, add a bust hook on save_world_pack.
 */

import type { ToolContext } from "@mythxengine/types";

const _worldSummaryCache = new Map<string, string>();

export async function getWorldSummary(
  worldPackId: string,
  toolContext: Pick<ToolContext, "worldPacks">
): Promise<string | null> {
  const cached = _worldSummaryCache.get(worldPackId);
  if (cached !== undefined) return cached;

  const pack = await toolContext.worldPacks.get(worldPackId);
  if (!pack) return null;

  const p = pack as {
    meta?: {
      name?: string;
      tagline?: string;
      aesthetic?: { tone?: string; themes?: string[] };
      settings?: { magicLevel?: string; lethality?: string };
    };
    locations?: Record<string, { name?: string }>;
    npcs?: Record<string, { name?: string }>;
    narrativeGuidance?: { plotHooks?: string[]; openingScenes?: string[] };
    situations?: Record<string, { name?: string; status?: string }>;
  };

  const lines: string[] = [];
  if (p.meta) {
    lines.push(`**${p.meta.name}** — *${p.meta.tagline}*`);
    if (p.meta.aesthetic) {
      lines.push(
        `Tone: ${p.meta.aesthetic.tone} | Themes: ${p.meta.aesthetic.themes?.join(", ") ?? "none"}`
      );
    }
    if (p.meta.settings) {
      lines.push(`Magic: ${p.meta.settings.magicLevel} | Lethality: ${p.meta.settings.lethality}`);
    }
  }
  if (p.locations) {
    lines.push(
      `\n**Locations:** ${Object.values(p.locations)
        .map((l) => l.name)
        .join(", ")}`
    );
  }
  if (p.npcs) {
    lines.push(
      `**NPCs:** ${Object.values(p.npcs)
        .map((n) => n.name)
        .join(", ")}`
    );
  }
  if (p.situations) {
    const active = Object.values(p.situations).filter((s) => s.status !== "resolved");
    if (active.length > 0) {
      lines.push(`**Situations:** ${active.map((s) => s.name).join(", ")}`);
    }
  }
  if (p.narrativeGuidance?.openingScenes?.length) {
    lines.push(`\n**Opening Scenes:** ${p.narrativeGuidance.openingScenes.join("; ")}`);
  }
  if (p.narrativeGuidance?.plotHooks?.length) {
    lines.push(`**Plot Hooks:** ${p.narrativeGuidance.plotHooks.join("; ")}`);
  }

  const summary = lines.join("\n");
  _worldSummaryCache.set(worldPackId, summary);
  return summary;
}
