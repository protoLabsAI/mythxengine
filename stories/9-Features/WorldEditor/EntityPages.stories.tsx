import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ArchetypePage } from "@/components/world-browser/pages/ArchetypePage";
import { NPCPage } from "@/components/world-browser/pages/NPCPage";
import { LocationPage } from "@/components/world-browser/pages/LocationPage";
import { MonsterPage } from "@/components/world-browser/pages/MonsterPage";
import { ItemPage } from "@/components/world-browser/pages/ItemPage";
import { FactionPage } from "@/components/world-browser/pages/FactionPage";
import { GenericPage } from "@/components/world-browser/pages/GenericPage";

/**
 * Entity page renderers — sourcebook-style pages for each of the 11
 * world-pack entity types.
 *
 * The 6 image-bearing types (archetypes, npcs, monsters, locations,
 * items, factions) get hand-crafted renderers with type-specific
 * sections (attitude badges for NPCs, connections for locations,
 * threat tier for monsters, etc.). The other 5 (encounters, conditions,
 * situations, arcs, generic) use GenericPage as a fallback.
 *
 * Stories below render each major page type with realistic fixture
 * data so reviewers can see the full layout without spinning up the
 * editor.
 */
const meta: Meta = {
  title: "9 Features/WorldEditor/EntityPages",
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Sourcebook page renderers for each world-pack entity type. Each composes around SourcebookPage with type-specific sections.",
      },
    },
  },
};

export default meta;
type Story = StoryObj;

// ─── Fixtures ────────────────────────────────────────────────────

const SAMPLE_PORTRAIT = "/api/media/world/sample-world/npc_captain-ravens_portrait_111.png";
const SAMPLE_SCENE = "/api/media/world/sample-world/location_harbor_scene_111.png";
const SAMPLE_BANNER = "/api/media/world/sample-world/faction_compact_banner_111.png";
const SAMPLE_ICON = "/api/media/world/sample-world/item_blade_icon_111.png";

// ─── NPC ────────────────────────────────────────────────────────

export const NPC: Story = {
  render: () => (
    <NPCPage
      entity={{
        id: "captain-ravens",
        name: "Captain Mara Ravens",
        description:
          "A weathered sea captain of the brig Wraith. Known for keeping her word, taking dangerous contracts, and never breaking eye contact.",
        personality:
          "Curt, methodical, slow to trust. Quotes scripture half-remembered. Speaks of her parrot like a colleague.",
        motivation: {
          want: "redemption for past sins committed under the Twilight Compact",
          fear: "her old crew tracking her down before she can clear her debt",
          lie: "she's already paid for what she's done",
        },
        attitude: "neutral",
        narrativeRole: "quest_giver",
        dialogueHints: [
          "Speaks in half-quoted scripture.",
          "Never breaks eye contact when negotiating.",
          "Refers to her parrot, Shrike, by name.",
        ],
        locations: ["harbor-district", "the-wraith"],
        secrets: [
          "Working secretly with the Thieves' Guild.",
          "The parrot is bound to a minor devil that whispers in her ear.",
        ],
        images: {
          portrait: { url: SAMPLE_PORTRAIT, alt: "Captain Ravens" },
        },
      }}
    />
  ),
};

// ─── Archetype ──────────────────────────────────────────────────

export const Archetype: Story = {
  render: () => (
    <ArchetypePage
      entity={{
        id: "wandering-bounty-hunter",
        name: "Wandering Bounty Hunter",
        tagline: "A weathered tracker with a price on every conscience.",
        description:
          "You walked away from the company that made you a killer. Now you take work where the gold is good and the questions are few.",
        playstyle: "Pragmatic, mobile, prefers ranged engagements and quick exits.",
        startingGear: ["Crossbow + 12 bolts", "Bedroll", "Letter of marque (forged)"],
        features: [
          { id: "tracker", name: "Tracker", description: "Read tracks up to 7 days old." },
          {
            id: "marked",
            name: "Marked",
            description: "Spend 1 stress to learn a target's true name.",
          },
          {
            id: "ghost-step",
            name: "Ghost Step",
            description: "+2 to disengage rolls when starting a fight.",
          },
        ],
        images: { portrait: { url: SAMPLE_PORTRAIT, alt: "Bounty Hunter" } },
      }}
    />
  ),
};

// ─── Location ────────────────────────────────────────────────────

export const Location: Story = {
  render: () => (
    <LocationPage
      entity={{
        id: "harbor-district",
        name: "The Harbor District",
        type: "urban",
        atmosphere: "Salt-stained timbers, gull-cry, the constant slap of cold rain.",
        description:
          "The wharves of the old port stretch for half a mile, lined with chandlers, taverns, and customs houses. After dark the lamps draw a different crowd.",
        features: [
          "Customs House (heavily watched at dawn)",
          "The Drowned Sailor (tavern, neutral ground)",
          "Empty warehouse on Pier 9 (rumored smuggler hideout)",
          "Brig Wraith — Captain Ravens' ship (always at the third berth)",
        ],
        connections: [
          { to: "old-town", travel: "10 min on foot via the customs road" },
          { to: "warehouse-district", travel: "20 min on foot, follow the canal" },
        ],
        encounters: ["the-fire", "harbor-master-confrontation"],
        npcs: ["captain-ravens", "harbor-master-vell"],
        secrets: [
          "Pier 9's warehouse hides a Compact safehouse — entrance is the back of a fishmonger's stall.",
        ],
        gmNotes:
          "Use weather to set tone — rain for tense scenes, fog for ambush, clear skies only when something is about to go wrong.",
        images: { scene: { url: SAMPLE_SCENE, alt: "Harbor District" } },
      }}
    />
  ),
};

// ─── Monster ─────────────────────────────────────────────────────

export const Monster: Story = {
  render: () => (
    <MonsterPage
      entity={{
        id: "wraith-of-the-bay",
        name: "Wraith of the Bay",
        threatTier: "elite",
        description:
          "A creature of brine and old grief. It rises from the bay when the lighthouse goes dark and drags swimmers down into a peace of its own choosing.",
        traits: ["Hover (over water)", "Cold-shrouded touch", "Vulnerable to bell-iron"],
        attacks: [
          { name: "Drowning Hand", damage: "1d8 cold + grapple" },
          { name: "Death Knell", damage: "AOE fear, save vs. resolve" },
        ],
        weaknesses: ["Bell-iron weapons", "Direct sunlight"],
        loot: ["Rusted iron bell (key to its prison)"],
        images: { portrait: { url: SAMPLE_PORTRAIT, alt: "Wraith of the Bay" } },
      }}
    />
  ),
};

// ─── Item ────────────────────────────────────────────────────────

export const Item: Story = {
  render: () => (
    <ItemPage
      entity={{
        id: "blade-of-second-thoughts",
        name: "Blade of Second Thoughts",
        description:
          "A short sword whose edge dulls if you swing it in anger. Sharp again the moment you stay your hand.",
        rarity: "uncommon",
        type: "weapon",
        properties: ["+1 damage when used defensively", "Dulls on aggressive swings"],
        attunement: false,
        images: { icon: { url: SAMPLE_ICON, alt: "Blade of Second Thoughts" } },
      }}
    />
  ),
};

// ─── Faction ────────────────────────────────────────────────────

export const Faction: Story = {
  render: () => (
    <FactionPage
      entity={{
        id: "twilight-compact",
        name: "The Twilight Compact",
        ideology:
          "Order through pragmatic violence. The Compact does the work that polite society won't, and prices its silence accordingly.",
        membersCount: "~40 active operators across the coast",
        relationships: {
          "thieves-guild": "uneasy alliance",
          "harbor-watch": "open hostility",
          "merchant-council": "discreet patronage",
        },
        members: ["captain-ravens", "magister-thorn", "the-broker"],
        territory: ["harbor-district", "old-town"],
        secrets: [
          "The Compact's leadership is a triumvirate, not a single Magister as commonly believed.",
        ],
        images: { banner: { url: SAMPLE_BANNER, alt: "Twilight Compact banner" } },
      }}
    />
  ),
};

// ─── Generic (fallback) ─────────────────────────────────────────

export const GenericFallback: Story = {
  render: () => (
    <GenericPage
      entityType="conditions"
      entity={{
        id: "stunned",
        name: "Stunned",
        description: "Cannot take actions until the start of your next turn.",
        duration: "1 turn",
        removedBy: "End of next turn or specific item",
      }}
    />
  ),
};
