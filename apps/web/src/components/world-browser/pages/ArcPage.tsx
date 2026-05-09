"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";
import type { ManifestLookup } from "../useWorldManifest";
import type { EntityType } from "@/lib/world-entities";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ArcData {
  id?: string;
  name?: string;
  description?: string;
  status?: "dormant" | "foreshadowed" | "active" | "climax" | "resolved" | string;
  tension?: {
    centralConflict?: string;
    source?: string;
    opposingForces?: Array<{ name?: string; goal?: string; factionId?: string }>;
    urgency?: string;
  };
  /** Situation ids in this arc */
  situationIds?: string[];
  structure?: {
    type?: "funnel" | "layer_cake" | "hub_spoke" | "chain" | "web" | string;
    entryPoints?: string[];
    climax?: string;
    hub?: string;
    suggestedOrder?: string[];
    /** Layer name → ordering index. Used by `layer_cake` arcs. */
    layers?: Record<string, number>;
  };
  resolution?: {
    patterns?: Array<{ name?: string; description?: string }>;
    unlocksArcs?: string[];
    worldChanges?: string[];
  };
  themes?: string[];
  /** Free-form taxonomy tags surfaced as muted chips. */
  tags?: string[];
  gmGuidance?: { introduction?: string; pacing?: string; keyNpcs?: string[]; atmosphere?: string };
}

const STATUS_COLORS: Record<string, string> = {
  dormant: "text-(--foreground-muted) border-(--foreground-muted)/40",
  foreshadowed: "text-(--info) border-(--info)/40 bg-(--info)/5",
  active: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  climax: "text-(--destructive) border-(--destructive)/40 bg-(--destructive)/5",
  resolved: "text-(--success) border-(--success)/40 bg-(--success)/5",
};

const STRUCTURE_LABELS: Record<string, string> = {
  funnel: "Funnel — multiple entries narrow to a climax",
  layer_cake: "Layer cake — situations unlock in layers",
  hub_spoke: "Hub & spoke — central hub with satellites",
  chain: "Chain — linear progression",
  web: "Web — interconnected, no clear order",
};

export interface ArcPageProps {
  entity: Record<string, unknown>;
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
}

/**
 * ArcPage — Sourcebook-style display for a story arc.
 *
 * Surfaces the arc's spine for the GM: status, central conflict, opposing
 * forces, structure type, and the constituent situations as link badges.
 * Resolution patterns and key NPCs round out the GM playbook at the bottom.
 */
export function ArcPage({ entity, lookup, onNavigate }: ArcPageProps) {
  const data = entity as ArcData;

  const name = data.name ?? "Unknown Arc";
  const description = data.description ?? "";
  const status = data.status ?? "";
  const tension = data.tension ?? {};
  const situationIds = Array.isArray(data.situationIds) ? data.situationIds : [];
  const structure = data.structure ?? {};
  const resolution = data.resolution ?? {};
  const themes = Array.isArray(data.themes) ? data.themes : [];
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const gm = data.gmGuidance ?? {};

  // Render a string id as an EntityLink when the manifest is loaded,
  // plain text otherwise. Used in ArcPage for the many cross-refs.
  const renderRef = (id: string) =>
    lookup ? <EntityLink id={id} lookup={lookup} onNavigate={onNavigate} /> : id;

  const statusColor =
    STATUS_COLORS[status] ?? "text-(--foreground-muted) border-(--foreground-muted)/40";

  return (
    <SourcebookPage>
      {/* Header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          {name}
        </h1>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          {status && (
            <span
              className={cn(
                "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                statusColor
              )}
            >
              {status}
            </span>
          )}
          {structure.type && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--info)/40 text-(--info)">
              {structure.type.replace(/_/g, " ")}
            </span>
          )}
        </div>
      </div>

      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Central tension — the heart of the arc */}
      {(tension.centralConflict ||
        tension.source ||
        tension.urgency ||
        (tension.opposingForces?.length ?? 0) > 0) && (
        <div className="mt-4 p-3 border-2 border-(--accent)/40 bg-(--accent)/5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2">
            Central Tension
          </p>
          {tension.centralConflict && (
            <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
              {tension.centralConflict}
            </p>
          )}
          {tension.source && (
            <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed mt-2">
              <span className="font-pixel text-[8px] uppercase text-(--foreground-muted) mr-2">
                Source:
              </span>
              {tension.source}
            </p>
          )}
          {tension.urgency && (
            <p className="text-[length:var(--typo-body)] text-(--warning) leading-relaxed mt-2">
              <span className="font-pixel text-[8px] uppercase text-(--warning) mr-2">
                Urgency:
              </span>
              {tension.urgency}
            </p>
          )}
          {tension.opposingForces && tension.opposingForces.length > 0 && (
            <div className="mt-3">
              <p className="font-pixel text-[8px] uppercase text-(--accent) mb-1">
                Opposing Forces
              </p>
              <ul className="space-y-1">
                {tension.opposingForces.map((force, idx) => (
                  <li key={idx} className="text-[length:var(--typo-body)]">
                    <span className="font-pixel text-(--accent)">{force.name}</span>
                    {force.factionId && (
                      <>
                        {" "}
                        <span className="text-[8px] text-(--foreground-muted)">
                          ({renderRef(force.factionId)})
                        </span>
                      </>
                    )}
                    {force.goal && (
                      <span className="text-(--foreground-muted)"> — {force.goal}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Structure */}
      {structure.type && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Structure
          </p>
          <p className="text-[length:var(--typo-secondary)] text-(--foreground-muted) italic mb-2">
            {STRUCTURE_LABELS[structure.type] ?? structure.type}
          </p>
          {(structure.entryPoints?.length ||
            structure.climax ||
            structure.hub ||
            structure.suggestedOrder?.length) && (
            <div className="space-y-1 text-[length:var(--typo-body)]">
              {structure.entryPoints && structure.entryPoints.length > 0 && (
                <p>
                  <span className="font-pixel text-[8px] uppercase text-(--info) mr-2">Entry:</span>
                  {structure.entryPoints.map((id, idx) => (
                    <span key={idx} className="mr-1">
                      {renderRef(id)}
                    </span>
                  ))}
                </p>
              )}
              {structure.hub && (
                <p>
                  <span className="font-pixel text-[8px] uppercase text-(--info) mr-2">Hub:</span>
                  {renderRef(structure.hub)}
                </p>
              )}
              {structure.climax && (
                <p>
                  <span className="font-pixel text-[8px] uppercase text-(--destructive) mr-2">
                    Climax:
                  </span>
                  {renderRef(structure.climax)}
                </p>
              )}
              {structure.suggestedOrder && structure.suggestedOrder.length > 0 && (
                <div>
                  <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                    Suggested Order
                  </p>
                  <ol className="ml-4 space-y-0.5 list-decimal text-[length:var(--typo-body)]">
                    {structure.suggestedOrder.map((id, idx) => (
                      <li key={idx}>{renderRef(id)}</li>
                    ))}
                  </ol>
                </div>
              )}
              {/* Layers — Record<layerName, orderingIndex>. Render
                  as a small ordered list sorted by the index value
                  so the GM sees the layer cake top-down. */}
              {structure.layers && Object.keys(structure.layers).length > 0 && (
                <div>
                  <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                    Layers
                  </p>
                  <ol className="ml-4 space-y-0.5 list-decimal text-[length:var(--typo-body)]">
                    {Object.entries(structure.layers)
                      .sort(([, a], [, b]) => a - b)
                      .map(([layerName, idx]) => (
                        <li key={layerName}>
                          <span className="text-(--foreground)">{layerName}</span>
                          <span className="ml-2 text-[8px] text-(--foreground-muted)">#{idx}</span>
                        </li>
                      ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Situations in this arc */}
      {situationIds.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Situations
          </p>
          <div className="flex flex-wrap gap-1.5">
            {situationIds.map((id, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-[8px] font-pixel border border-(--accent)/40 text-(--accent) bg-(--accent)/5"
              >
                {renderRef(id)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Themes */}
      {themes.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Themes
          </p>
          <div className="flex flex-wrap gap-1.5">
            {themes.map((t, idx) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 text-[8px] font-pixel italic text-(--foreground-muted)"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Tags — taxonomy chips, less prominent than themes. */}
      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {tags.map((tag, idx) => (
            <span
              key={idx}
              className="px-1.5 py-0.5 text-[7px] font-pixel uppercase tracking-wider border border-(--foreground-muted)/30 text-(--foreground-muted)"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {/* Resolution patterns */}
      {resolution.patterns && resolution.patterns.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Resolution Patterns
          </p>
          <ul className="space-y-2">
            {resolution.patterns.map((p, idx) => (
              <li key={idx} className="border-l-2 border-(--success)/40 pl-3">
                <p className="font-pixel text-[length:var(--typo-body)] text-(--success) mb-1">
                  {p.name}
                </p>
                {p.description && (
                  <p className="text-[length:var(--typo-body)] text-(--foreground)">
                    {p.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* GM Guidance */}
      {(gm.introduction || gm.pacing || gm.atmosphere || (gm.keyNpcs?.length ?? 0) > 0) && (
        <SourcebookPage.GmOnly label="GM Guidance">
          {gm.introduction && (
            <p className="text-[length:var(--typo-body)] mb-2">
              <span className="font-pixel text-[8px] uppercase text-(--foreground-muted) mr-2">
                Intro:
              </span>
              {gm.introduction}
            </p>
          )}
          {gm.pacing && (
            <p className="text-[length:var(--typo-body)] mb-2">
              <span className="font-pixel text-[8px] uppercase text-(--foreground-muted) mr-2">
                Pacing:
              </span>
              {gm.pacing}
            </p>
          )}
          {gm.atmosphere && (
            <p className="text-[length:var(--typo-body)] italic mb-2">{gm.atmosphere}</p>
          )}
          {gm.keyNpcs && gm.keyNpcs.length > 0 && (
            <div>
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Key NPCs
              </p>
              <div className="flex flex-wrap gap-1">
                {gm.keyNpcs.map((id, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 text-[7px] font-pixel border border-(--accent)/30 text-(--accent)"
                  >
                    {renderRef(id)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default ArcPage;
