"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";
import type { ManifestLookup } from "../useWorldManifest";
import type { EntityType } from "@/lib/world-entities";
import type { WorldSituation } from "@mythxengine/worlds";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SituationActor {
  entityId?: string;
  agenda?: string;
  leverage?: string;
  defaultAction?: string | { now?: string; ifIgnored1Step?: string; ifIgnored2Steps?: string };
  isPrimaryAntagonist?: boolean;
}

interface SituationData {
  id?: string;
  name?: string;
  description?: string;
  status?: "dormant" | "brewing" | "active" | "resolved" | "failed" | string;
  stakes?: {
    risks?: string[];
    opportunities?: string[];
    primaryVictim?: string;
    ifIgnored?: string;
  };
  actors?: SituationActor[];
  locations?: { primary?: string[]; related?: string[] };
  complications?: Array<{
    id?: string;
    description?: string;
    type?: string;
    resolutions?: string[];
  }>;
  outcomes?: {
    victory?: { description?: string; consequences?: string[] };
    failure?: { description?: string; consequences?: string[] };
    partial?: Array<{ name?: string; description?: string }>;
  };
  gmGuidance?: {
    themes?: string[];
    toneNotes?: string;
    anticipatedApproaches?: WorldSituation["gmGuidance"]["anticipatedApproaches"];
    foreshadowing?: string[];
    arcConnections?: string[];
  };
  outgoingLeads?: WorldSituation["outgoingLeads"];
  entryPoints?: WorldSituation["entryPoints"];
  clock?: WorldSituation["clock"];
  arcId?: string;
  tags?: string[];
  /** Numeric layer index (used by `layer_cake` arcs to order
   *  situations top-down). */
  layer?: number;
}

const STATUS_COLORS: Record<string, string> = {
  dormant: "text-(--foreground-muted) border-(--foreground-muted)/40",
  brewing: "text-(--info) border-(--info)/40 bg-(--info)/5",
  active: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  resolved: "text-(--success) border-(--success)/40 bg-(--success)/5",
  failed: "text-(--destructive) border-(--destructive)/40 bg-(--destructive)/5",
};

export interface SituationPageProps {
  entity: Record<string, unknown>;
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
}

/**
 * SituationPage — Sourcebook-style display for an Alexandrian situation.
 *
 * Surfaces the GM playbook: status badge, what's at stake, actors with
 * agendas + default actions, primary locations, and outcomes (victory /
 * failure / partial). Cross-entity links wherever an actor.entityId or
 * location id appears so the GM can drill into referenced NPCs/locations.
 */
export function SituationPage({ entity, lookup, onNavigate }: SituationPageProps) {
  const data = entity as SituationData;

  const name = data.name ?? "Unknown Situation";
  const description = data.description ?? "";
  const status = data.status ?? "";
  const stakes = data.stakes ?? {};
  const actors = Array.isArray(data.actors) ? data.actors : [];
  const primaryLocations = Array.isArray(data.locations?.primary) ? data.locations!.primary : [];
  const relatedLocations = Array.isArray(data.locations?.related) ? data.locations!.related : [];
  const complications = Array.isArray(data.complications) ? data.complications : [];
  const outcomes = data.outcomes ?? {};
  const gm = data.gmGuidance ?? {};
  const outgoingLeads = Array.isArray(data.outgoingLeads) ? data.outgoingLeads : [];
  const entryPoints = data.entryPoints;
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const layer = data.layer;
  const clock = data.clock;
  const arcId = data.arcId;

  // Render an id as EntityLink when manifest is loaded, plain text
  // otherwise. Used in the many cross-ref fields below.
  const renderRef = (id: string) =>
    lookup ? <EntityLink id={id} lookup={lookup} onNavigate={onNavigate} /> : id;

  const statusColor =
    STATUS_COLORS[status] ?? "text-(--foreground-muted) border-(--foreground-muted)/40";

  return (
    <SourcebookPage>
      {/* Header — name + status + arc link */}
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
          {arcId && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--accent)/40 text-(--accent) bg-(--accent)/5">
              Arc: {renderRef(arcId)}
            </span>
          )}
          {layer != null && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--foreground-muted)/30 text-(--foreground-muted)">
              Layer #{layer}
            </span>
          )}
        </div>
      </div>

      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Stakes — what's at risk if PCs ignore this */}
      {(stakes.risks?.length ||
        stakes.opportunities?.length ||
        stakes.ifIgnored ||
        stakes.primaryVictim) && (
        <div className="mt-4 p-3 border-2 border-(--warning)/40 bg-(--warning)/5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--warning) tracking-widest mb-2">
            Stakes
          </p>
          {stakes.ifIgnored && (
            <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed mb-2">
              <span className="font-pixel text-[8px] uppercase text-(--warning) mr-2">
                If ignored:
              </span>
              {stakes.ifIgnored}
            </p>
          )}
          {stakes.primaryVictim && (
            <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed mb-2">
              <span className="font-pixel text-[8px] uppercase text-(--warning) mr-2">
                Primary victim:
              </span>
              {renderRef(stakes.primaryVictim)}
            </p>
          )}
          {stakes.risks && stakes.risks.length > 0 && (
            <div className="mb-2">
              <p className="font-pixel text-[8px] uppercase text-(--destructive) mb-1">Risks</p>
              <ul className="space-y-1">
                {stakes.risks.map((r, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--destructive) select-none">⚠</span>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {stakes.opportunities && stakes.opportunities.length > 0 && (
            <div>
              <p className="font-pixel text-[8px] uppercase text-(--success) mb-1">Opportunities</p>
              <ul className="space-y-1">
                {stakes.opportunities.map((o, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--success) select-none">★</span>
                    {o}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Actors */}
      {actors.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Actors
          </p>
          <ul className="space-y-3">
            {actors.map((actor, idx) => {
              const action = actor.defaultAction;
              const actionTriad = typeof action === "string" ? { now: action } : (action ?? {});
              return (
                <li key={idx} className="border-l-2 border-(--accent)/40 pl-3">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    {actor.entityId && (
                      <span className="font-pixel text-[length:var(--typo-body)] text-(--accent)">
                        {renderRef(actor.entityId)}
                      </span>
                    )}
                    {actor.isPrimaryAntagonist && (
                      <span className="px-1.5 py-0.5 text-[7px] font-pixel uppercase border border-(--destructive)/40 text-(--destructive)">
                        Antagonist
                      </span>
                    )}
                  </div>
                  {actor.agenda && (
                    <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
                      <span className="font-pixel text-[8px] uppercase text-(--foreground-muted) mr-1">
                        Wants:
                      </span>
                      {actor.agenda}
                    </p>
                  )}
                  {actor.leverage && (
                    <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed mt-1">
                      <span className="font-pixel text-[8px] uppercase text-(--foreground-muted) mr-1">
                        Leverage:
                      </span>
                      {actor.leverage}
                    </p>
                  )}
                  {(actionTriad.now ||
                    actionTriad.ifIgnored1Step ||
                    actionTriad.ifIgnored2Steps) && (
                    <div className="mt-2 text-[length:var(--typo-secondary)] space-y-0.5">
                      {actionTriad.now && (
                        <p>
                          <span className="font-pixel text-[7px] uppercase text-(--info) mr-1">
                            Now:
                          </span>
                          {actionTriad.now}
                        </p>
                      )}
                      {actionTriad.ifIgnored1Step && (
                        <p>
                          <span className="font-pixel text-[7px] uppercase text-(--warning) mr-1">
                            +1:
                          </span>
                          {actionTriad.ifIgnored1Step}
                        </p>
                      )}
                      {actionTriad.ifIgnored2Steps && (
                        <p>
                          <span className="font-pixel text-[7px] uppercase text-(--destructive) mr-1">
                            +2:
                          </span>
                          {actionTriad.ifIgnored2Steps}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Locations */}
      {(primaryLocations.length > 0 || relatedLocations.length > 0) && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Locations
          </p>
          {primaryLocations.length > 0 && (
            <div className="mb-2">
              <p className="font-pixel text-[7px] uppercase text-(--foreground-muted) mb-1">
                Primary
              </p>
              <div className="flex flex-wrap gap-1.5">
                {primaryLocations.map((loc, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 text-[8px] font-pixel border border-(--info)/40 text-(--info) bg-(--info)/5"
                  >
                    {renderRef(loc)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {relatedLocations.length > 0 && (
            <div>
              <p className="font-pixel text-[7px] uppercase text-(--foreground-muted) mb-1">
                Related
              </p>
              <div className="flex flex-wrap gap-1.5">
                {relatedLocations.map((loc, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 text-[8px] font-pixel border border-(--foreground-muted)/30 text-(--foreground-muted)"
                  >
                    {renderRef(loc)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Complications */}
      {complications.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Complications
          </p>
          <ul className="space-y-2">
            {complications.map((c, idx) => (
              <li key={idx} className="border-l-2 border-(--warning)/40 pl-3">
                {c.type && (
                  <span className="px-1.5 py-0.5 text-[7px] font-pixel uppercase border border-(--warning)/40 text-(--warning) mr-2">
                    {c.type}
                  </span>
                )}
                <span className="text-[length:var(--typo-body)] text-(--foreground)">
                  {c.description}
                </span>
                {c.resolutions && c.resolutions.length > 0 && (
                  <ul className="mt-1 ml-2 space-y-0.5">
                    {c.resolutions.map((r, ri) => (
                      <li
                        key={ri}
                        className="text-[length:var(--typo-secondary)] text-(--foreground-muted)"
                      >
                        → {r}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Outcomes */}
      {(outcomes.victory || outcomes.failure || (outcomes.partial?.length ?? 0) > 0) && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Outcomes
          </p>
          {outcomes.victory && (
            <div className="mb-2 p-2 border border-(--success)/30 bg-(--success)/5">
              <p className="font-pixel text-[8px] uppercase text-(--success) mb-1">Victory</p>
              <p className="text-[length:var(--typo-body)]">{outcomes.victory.description}</p>
            </div>
          )}
          {outcomes.failure && (
            <div className="mb-2 p-2 border border-(--destructive)/30 bg-(--destructive)/5">
              <p className="font-pixel text-[8px] uppercase text-(--destructive) mb-1">Failure</p>
              <p className="text-[length:var(--typo-body)]">{outcomes.failure.description}</p>
            </div>
          )}
          {outcomes.partial?.map((p, idx) => (
            <div key={idx} className="mb-2 p-2 border border-(--warning)/30 bg-(--warning)/5">
              <p className="font-pixel text-[8px] uppercase text-(--warning) mb-1">
                Partial — {p.name}
              </p>
              <p className="text-[length:var(--typo-body)]">{p.description}</p>
            </div>
          ))}
        </div>
      )}

      {/* Entry points — leads/scenes that surface this situation */}
      {entryPoints && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Entry Points
          </p>
          <div className="flex flex-wrap gap-1.5">
            {entryPoints.incomingLeadIds.map((id, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-[8px] font-pixel border border-(--info)/40 text-(--info) bg-(--info)/5"
              >
                {renderRef(id)}
              </span>
            ))}
          </div>
          {entryPoints.directDiscovery.map((discovery, idx) => (
            <div key={idx} className="mt-2 text-[length:var(--typo-body)]">
              <p>
                <strong>{discovery.method}:</strong> {discovery.description}
              </p>
              {discovery.locationId && <p>Location: {renderRef(discovery.locationId)}</p>}
              {discovery.npcId && <p>NPC: {renderRef(discovery.npcId)}</p>}
            </div>
          ))}
          <p className="mt-2 text-[length:var(--typo-secondary)] text-(--foreground-muted)">
            Target: {entryPoints.minimumLeadsTarget} incoming leads
          </p>
        </div>
      )}

      {/* Outgoing leads — what this situation hands off to */}
      {outgoingLeads.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Outgoing Leads
          </p>
          <ul className="space-y-3">
            {outgoingLeads.map((lead) => (
              <li
                key={lead.id}
                className="border-l-2 border-(--accent)/40 pl-3 text-[length:var(--typo-body)]"
              >
                <p>{lead.information}</p>
                <p className="mt-1">Leads to: {renderRef(lead.targetSituationId)}</p>
                <p className="mt-1 text-(--foreground-muted)">
                  {lead.discovery.method} · {lead.prominence}
                </p>
                <p>{lead.discovery.description}</p>
                {lead.discovery.sourceId && <p>Source: {renderRef(lead.discovery.sourceId)}</p>}
                {lead.discovery.test && (
                  <p>
                    Discovery test: {lead.discovery.test.ability} {lead.discovery.test.skill} ·
                    Difficulty {lead.discovery.test.difficulty}
                  </p>
                )}
                {lead.gmNotes && <p className="mt-1 italic">{lead.gmNotes}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Canonical situation clock and its escalation stages. */}
      {clock && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Clock
          </p>
          <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--accent)">
            {clock.name}
          </h3>
          <p className="text-[length:var(--typo-body)]">Doom: {clock.doom}</p>
          <p className="text-[length:var(--typo-body)]">Pause condition: {clock.pauseCondition}</p>
          <p className="mt-1 text-[length:var(--typo-secondary)] text-(--foreground-muted)">
            {clock.paused
              ? "Paused"
              : clock.currentStage === null
                ? "Not started"
                : `Stage ${clock.currentStage + 1} of ${clock.stages.length}`}
          </p>
          <ol className="mt-2 space-y-2">
            {clock.stages.map((stage, idx) => (
              <li key={stage.id} className="text-[length:var(--typo-body)]">
                <p>
                  <strong>
                    {idx + 1}. {stage.name}
                  </strong>{" "}
                  — {stage.description}
                </p>
                <p className="text-(--foreground-muted)">{stage.consequences.narrative}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Tags */}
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

      {/* GM Guidance — themes/tone + the previously-missing
          anticipatedApproaches / foreshadowing / arcConnections lists. */}
      {(gm.themes?.length ||
        gm.toneNotes ||
        gm.anticipatedApproaches?.length ||
        gm.foreshadowing?.length ||
        gm.arcConnections?.length) && (
        <SourcebookPage.GmOnly label="GM Guidance">
          {gm.themes && gm.themes.length > 0 && (
            <div className="mb-2">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Themes
              </p>
              <div className="flex flex-wrap gap-1">
                {gm.themes.map((t, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 text-[7px] font-pixel italic text-(--foreground-secondary)"
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}
          {gm.toneNotes && (
            <p className="text-[length:var(--typo-body)] italic mb-2">{gm.toneNotes}</p>
          )}
          {gm.anticipatedApproaches && gm.anticipatedApproaches.length > 0 && (
            <div className="mb-2">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Anticipated Approaches
              </p>
              <ul className="space-y-0.5">
                {gm.anticipatedApproaches.map((a, idx) => (
                  <li key={idx} className="text-[length:var(--typo-body)]">
                    <p>
                      <strong>{a.approach}</strong>
                    </p>
                    <p>{a.response}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gm.foreshadowing && gm.foreshadowing.length > 0 && (
            <div className="mb-2">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Foreshadowing
              </p>
              <ul className="space-y-0.5">
                {gm.foreshadowing.map((f, idx) => (
                  <li key={idx} className="text-[length:var(--typo-body)] italic">
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gm.arcConnections && gm.arcConnections.length > 0 && (
            <div>
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Arc Connections
              </p>
              <div className="flex flex-wrap gap-1">
                {gm.arcConnections.map((id, idx) => (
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

export default SituationPage;
