"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ConditionData {
  id?: string;
  name?: string;
  description?: string;
  /** Mechanical effect text (eg. "-2 to AGI checks, d4 damage per round") */
  mechanics?: string;
  /** Duration unit per WorldConditionSchema */
  duration?: "rounds" | "minutes" | "hours" | "permanent" | "until-cured" | string;
  severity?: "minor" | "moderate" | "severe" | string;
  /** Free-text description of how to remove */
  cure?: string;
  /** Entity ids that inflict or cause this condition */
  sources?: string[];
  /** Legacy fields some packs still carry */
  effects?: Array<{ type?: string; target?: string; amount?: number; description?: string }>;
  stackable?: boolean;
}

export interface ConditionPageProps {
  entity: Record<string, unknown>;
  /** Manifest lookup from useWorldManifest — enables cross-entity links. */
  lookup?: import("../useWorldManifest").ManifestLookup["lookup"];
  /** Navigation callback fired when a cross-entity link is clicked. */
  onNavigate?: (target: { type: import("@/lib/world-entities").EntityType; id: string }) => void;
}

const SEVERITY_COLORS: Record<string, string> = {
  minor: "text-(--success) border-(--success)/40 bg-(--success)/5",
  moderate: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  severe: "text-(--destructive) border-(--destructive)/40 bg-(--destructive)/5",
};

const DURATION_LABELS: Record<string, string> = {
  rounds: "ROUNDS",
  minutes: "MINUTES",
  hours: "HOURS",
  permanent: "PERMANENT",
  "until-cured": "UNTIL CURED",
};

/**
 * ConditionPage — Sourcebook-style display for a status condition (poison,
 * stunned, frightened, etc.). Highlights mechanics + duration + severity
 * since those are what GMs reference at the table; cure and sources sit
 * underneath for context.
 */
export function ConditionPage({ entity, lookup, onNavigate }: ConditionPageProps) {
  const data = entity as ConditionData;

  const name = data.name ?? "Unknown Condition";
  const description = data.description ?? "";
  const mechanics = data.mechanics ?? "";
  const duration = data.duration ?? "";
  const severity = data.severity ?? "";
  const cure = data.cure ?? "";
  const sources = Array.isArray(data.sources) ? data.sources : [];

  const severityColor =
    SEVERITY_COLORS[severity] ?? "text-(--foreground-muted) border-(--foreground-muted)/30";
  const durationLabel = DURATION_LABELS[duration] ?? duration?.toUpperCase();

  return (
    <SourcebookPage>
      {/* Header — name + severity + duration */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          {name}
        </h1>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          {severity && (
            <span
              className={cn(
                "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                severityColor
              )}
            >
              {severity}
            </span>
          )}
          {durationLabel && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--info)/40 text-(--info)">
              {durationLabel}
            </span>
          )}
          {data.stackable !== undefined && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--foreground-muted)/30 text-(--foreground-muted)">
              {data.stackable ? "STACKABLE" : "NON-STACKABLE"}
            </span>
          )}
        </div>
      </div>

      {/* Description */}
      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Mechanics — the at-the-table reference */}
      {mechanics && (
        <div className="mt-4 p-3 border-2 border-(--accent)/40 bg-(--accent)/5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1">
            Mechanics
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
            {mechanics}
          </p>
        </div>
      )}

      {/* Cure */}
      {cure && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1 pb-1 border-b border-(--accent)/30">
            Cure
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed mt-2">
            {cure}
          </p>
        </div>
      )}

      {/* Sources */}
      {sources.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Inflicted By
          </p>
          <div className="flex flex-wrap gap-1">
            {sources.map((src, idx) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 text-[8px] font-pixel border border-(--foreground-muted)/30 text-(--foreground-muted)"
              >
                {lookup ? <EntityLink id={src} lookup={lookup} onNavigate={onNavigate} /> : src}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Legacy effects array — render as a small stat block if present */}
      {Array.isArray(data.effects) && data.effects.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Effects
          </p>
          <ul className="space-y-1">
            {data.effects.map((eff, idx) => (
              <li
                key={idx}
                className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)"
              >
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">→</span>
                <span>
                  {eff.type ?? "effect"}
                  {eff.target && ` on ${eff.target}`}
                  {eff.amount !== undefined && ` (${eff.amount})`}
                  {eff.description && ` — ${eff.description}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SourcebookPage>
  );
}

export default ConditionPage;
