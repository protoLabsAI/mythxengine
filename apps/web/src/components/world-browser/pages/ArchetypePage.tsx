"use client";

import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";
import type { ManifestLookup } from "../useWorldManifest";
import type { EntityType } from "@/lib/world-entities";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ArchetypeFeature {
  id?: string;
  name: string;
  description: string;
}

interface AbilityScores {
  STR?: number;
  AGI?: number;
  WIT?: number;
  CON?: number;
}

interface ArchetypeData {
  id?: string;
  name?: string;
  tagline?: string;
  description?: string;
  playstyle?: string;
  background?: string;
  flavor?: string;
  starting?: {
    hp?: number;
    maxHp?: number;
    abilities?: AbilityScores;
  };
  startingItems?: string[];
  features?: ArchetypeFeature[];
  /** Visual description for image generation; surfaced as flavor text. */
  visualDescription?: string;
  images?: {
    portrait?: { url?: string; alt?: string };
  };
}

export interface ArchetypePageProps {
  entity: Record<string, unknown>;
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * ArchetypePage — Sourcebook-style display for a playable archetype.
 * Shows portrait, stat block (abilities + HP), features list, and equipment.
 */
export function ArchetypePage({ entity, lookup, onNavigate }: ArchetypePageProps) {
  const data = entity as ArchetypeData;

  const name = data.name ?? "Unknown Archetype";
  const tagline = data.tagline ?? "";
  const description = data.description ?? "";
  const playstyle = data.playstyle ?? "";
  const background = data.background ?? "";
  const flavor = data.flavor ?? "";
  const visualDescription = data.visualDescription ?? "";
  const starting = data.starting ?? {};
  const hp = starting.hp ?? 0;
  const maxHp = starting.maxHp ?? hp;
  const abilities = starting.abilities ?? {};
  const features = Array.isArray(data.features) ? data.features : [];
  const startingItems = Array.isArray(data.startingItems) ? data.startingItems : [];
  const portrait = data.images?.portrait?.url;

  const statEntries = [
    { label: "HP", value: `${hp} / ${maxHp}` },
    {
      label: "STR",
      value: abilities.STR != null ? `${abilities.STR > 0 ? "+" : ""}${abilities.STR}` : "0",
    },
    {
      label: "AGI",
      value: abilities.AGI != null ? `${abilities.AGI > 0 ? "+" : ""}${abilities.AGI}` : "0",
    },
    {
      label: "WIT",
      value: abilities.WIT != null ? `${abilities.WIT > 0 ? "+" : ""}${abilities.WIT}` : "0",
    },
    {
      label: "CON",
      value: abilities.CON != null ? `${abilities.CON > 0 ? "+" : ""}${abilities.CON}` : "0",
    },
  ];

  return (
    <SourcebookPage>
      {/* Page header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          {name}
        </h1>
        {tagline && (
          <p className="font-pixel text-[length:var(--typo-secondary)] text-(--foreground-muted) italic mt-1">
            {tagline}
          </p>
        )}
        {playstyle && (
          <span className="inline-block mt-2 px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--primary)/40 text-(--primary) bg-(--primary)/5">
            {playstyle}
          </span>
        )}
      </div>

      {/* Two-column layout: portrait + stats on left, text on right */}
      <div className="flex gap-6">
        {/* Left column */}
        <div className="flex-shrink-0 w-40">
          <SourcebookPage.ImageSlot
            src={portrait}
            alt={`${name} portrait`}
            position="center"
            className="w-36"
          />
          <SourcebookPage.StatBlock title="Starting Stats" entries={statEntries} className="mt-3" />
        </div>

        {/* Right column */}
        <div className="flex-1 min-w-0">
          {/* Description */}
          {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

          {/* Background */}
          {background && (
            <div className="mt-3">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1">
                Background
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
                {background}
              </p>
            </div>
          )}

          {/* Flavor text */}
          {flavor && (
            <blockquote className="mt-3 pl-3 border-l-2 border-(--accent)/40 italic text-[length:var(--typo-body)] text-(--foreground-muted)">
              {flavor}
            </blockquote>
          )}

          {/* Visual description — used by image generation but
              also useful as appearance prose at the table. */}
          {visualDescription && (
            <p className="mt-3 text-[length:var(--typo-secondary)] text-(--foreground-muted) italic leading-relaxed">
              <span className="font-pixel uppercase tracking-wider text-(--accent)/70 text-[8px] mr-1">
                Appearance:
              </span>
              {visualDescription}
            </p>
          )}
        </div>
      </div>

      {/* Features */}
      {features.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Class Features
          </p>
          <div className="space-y-3">
            {features.map((feature, idx) => (
              <div key={feature.id ?? idx} className="flex gap-3">
                <span className="font-pixel text-[length:var(--typo-secondary)] text-(--accent) mt-0.5 select-none">
                  ✦
                </span>
                <div>
                  <p className="font-pixel text-[length:var(--typo-body)] text-(--foreground) uppercase tracking-wide">
                    {feature.name}
                  </p>
                  <p className="text-[length:var(--typo-body)] text-(--foreground-muted) mt-0.5 leading-relaxed">
                    {feature.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Starting Equipment */}
      {startingItems.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Starting Equipment
          </p>
          <div className="grid grid-cols-2 gap-1">
            {startingItems.map((itemId, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 p-1.5 border border-(--accent)/20 bg-(--accent)/5"
              >
                <span className="font-pixel text-[8px] text-(--accent)">→</span>
                <span className="font-pixel text-[length:var(--typo-body)] text-(--foreground)">
                  {lookup ? (
                    <EntityLink id={itemId} lookup={lookup} onNavigate={onNavigate} />
                  ) : (
                    itemId
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SourcebookPage>
  );
}

export default ArchetypePage;
