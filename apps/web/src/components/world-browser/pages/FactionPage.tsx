"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";
import type { ManifestLookup } from "../useWorldManifest";
import type { EntityType } from "@/lib/world-entities";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FactionRelationship {
  attitude?: "hostile" | "unfriendly" | "neutral" | "friendly" | "allied" | string;
  reason?: string;
}

interface FactionData {
  id?: string;
  name?: string;
  description?: string;
  goals?: string[];
  resources?: string[];
  /** Location ids the faction controls */
  territory?: string[];
  /** NPC ids of important members */
  keyMembers?: string[];
  /** Other faction id → relationship */
  relationships?: Record<string, FactionRelationship>;
  hooks?: string[];
  secrets?: string[];
  /** Legacy array of value statements */
  values?: string[];
  /** Legacy member id list */
  members?: string[];
  images?: {
    banner?: { url?: string; alt?: string };
    icon?: { url?: string; alt?: string };
  };
}

const ATTITUDE_COLORS: Record<string, string> = {
  hostile: "text-(--destructive) border-(--destructive)/40 bg-(--destructive)/5",
  unfriendly: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  neutral: "text-(--foreground-muted) border-(--foreground-muted)/40 bg-(--foreground-muted)/5",
  friendly: "text-(--info) border-(--info)/40 bg-(--info)/5",
  allied: "text-(--success) border-(--success)/40 bg-(--success)/5",
};

export interface FactionPageProps {
  entity: Record<string, unknown>;
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
}

/**
 * FactionPage — Sourcebook-style display for a faction.
 *
 * Surfaces what GMs need at the table: goals + resources up top, then
 * territory (locations) and key members (NPCs) as link-grids using the
 * cross-entity manifest, then inter-faction relationships with attitude
 * badges. Hooks and secrets sit at the bottom under GM-only treatment.
 */
export function FactionPage({ entity, lookup, onNavigate }: FactionPageProps) {
  const data = entity as FactionData;

  const name = data.name ?? "Unknown Faction";
  const description = data.description ?? "";
  const goals = Array.isArray(data.goals) ? data.goals : [];
  const resources = Array.isArray(data.resources) ? data.resources : [];
  const territory = Array.isArray(data.territory) ? data.territory : [];
  const keyMembers = Array.isArray(data.keyMembers) ? data.keyMembers : [];
  const relationships = data.relationships ?? {};
  const hooks = Array.isArray(data.hooks) ? data.hooks : [];
  const secrets = Array.isArray(data.secrets) ? data.secrets : [];
  const values = Array.isArray(data.values) ? data.values : [];
  const banner = data.images?.banner?.url;

  const relationshipEntries = Object.entries(relationships);

  return (
    <SourcebookPage>
      {banner && <SourcebookPage.ImageSlot src={banner} alt={`${name} banner`} position="full" />}

      <div className={cn("mb-4 pb-3 border-b-2 border-(--accent)/40", banner && "mt-4")}>
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          {name}
        </h1>
      </div>

      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Goals — most important field for play */}
      {goals.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Goals
          </p>
          <ul className="space-y-1">
            {goals.map((goal, idx) => (
              <li
                key={idx}
                className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)"
              >
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">★</span>
                {goal}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Resources */}
      {resources.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Resources
          </p>
          <ul className="space-y-1">
            {resources.map((res, idx) => (
              <li
                key={idx}
                className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)"
              >
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">→</span>
                {res}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Territory — location refs */}
      {territory.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Territory
          </p>
          <div className="flex flex-wrap gap-1.5">
            {territory.map((locId, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-[8px] font-pixel border border-(--info)/40 text-(--info) bg-(--info)/5"
              >
                {lookup ? <EntityLink id={locId} lookup={lookup} onNavigate={onNavigate} /> : locId}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Key members — NPC refs */}
      {keyMembers.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Key Members
          </p>
          <div className="flex flex-wrap gap-1.5">
            {keyMembers.map((npcId, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-[8px] font-pixel border border-(--accent)/40 text-(--accent) bg-(--accent)/5"
              >
                {lookup ? <EntityLink id={npcId} lookup={lookup} onNavigate={onNavigate} /> : npcId}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Inter-faction relationships */}
      {relationshipEntries.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Faction Relations
          </p>
          <ul className="space-y-2">
            {relationshipEntries.map(([factionId, rel]) => (
              <li key={factionId} className="border-l-2 border-(--accent)/40 pl-3">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-pixel text-[length:var(--typo-body)] text-(--accent)">
                    {lookup ? (
                      <EntityLink id={factionId} lookup={lookup} onNavigate={onNavigate} />
                    ) : (
                      factionId
                    )}
                  </span>
                  {rel.attitude && (
                    <span
                      className={cn(
                        "px-1.5 py-0.5 text-[7px] font-pixel uppercase tracking-wider border",
                        ATTITUDE_COLORS[rel.attitude] ??
                          "text-(--foreground-muted) border-(--foreground-muted)/30"
                      )}
                    >
                      {rel.attitude}
                    </span>
                  )}
                </div>
                {rel.reason && (
                  <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed">
                    {rel.reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Plot hooks + Secrets — GM-only */}
      {(hooks.length > 0 || secrets.length > 0 || values.length > 0) && (
        <SourcebookPage.GmOnly>
          {values.length > 0 && (
            <div className="mb-3">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Values
              </p>
              <ul className="space-y-1">
                {values.map((v, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--foreground-muted) select-none">·</span>
                    {v}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {hooks.length > 0 && (
            <div className="mb-3">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Plot Hooks
              </p>
              <ul className="space-y-1">
                {hooks.map((h, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--accent) select-none">⚓</span>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {secrets.length > 0 && (
            <div>
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Secrets
              </p>
              <ul className="space-y-1">
                {secrets.map((s, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--error) select-none">⚠</span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default FactionPage;
