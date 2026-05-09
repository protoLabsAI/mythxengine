"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";

// ─── Types ────────────────────────────────────────────────────────────────────

interface NPCData {
  id?: string;
  name?: string;
  description?: string;
  personality?: string;
  motivation?: string | { want?: string; fear?: string; lie?: string };
  attitude?: string;
  narrativeRole?: string;
  dialogueHints?: string[];
  locations?: string[];
  relationships?: Record<string, string>;
  secrets?: string[];
  /** Optional combat block — present on NPCs the GM expects to fight. */
  combatStats?: {
    hp?: number;
    armor?: number;
    abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
    attacks?: Array<{ name?: string; damage?: string; ability?: string; properties?: string[] }>;
  };
  images?: {
    portrait?: { url?: string; alt?: string };
    token?: { url?: string };
  };
}

export interface NPCPageProps {
  entity: Record<string, unknown>;
  /** Manifest lookup from useWorldManifest — enables cross-entity links. */
  lookup?: import("../useWorldManifest").ManifestLookup["lookup"];
  /** Navigation callback fired when a cross-entity link is clicked. */
  onNavigate?: (target: { type: import("@/lib/world-entities").EntityType; id: string }) => void;
}

// ─── Attitude badge colors ────────────────────────────────────────────────────

const ATTITUDE_COLORS: Record<string, string> = {
  friendly: "text-(--success) border-(--success)/40 bg-(--success)/5",
  neutral: "text-(--foreground-muted) border-(--foreground-muted)/40 bg-(--foreground-muted)/5",
  hostile: "text-(--error) border-(--error)/40 bg-(--error)/5",
  unknown: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
};

// ─── Role badge colors ────────────────────────────────────────────────────────

const ROLE_COLORS: Record<string, string> = {
  quest_giver: "text-(--primary) border-(--primary)/40",
  ally: "text-(--success) border-(--success)/40",
  obstacle: "text-(--warning) border-(--warning)/40",
  information: "text-(--info) border-(--info)/40",
  antagonist: "text-(--error) border-(--error)/40",
  merchant: "text-(--accent) border-(--accent)/40",
  background: "text-(--foreground-muted) border-(--foreground-muted)/30",
};

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * NPCPage — Sourcebook-style display for an NPC.
 * Shows portrait, attitude badge, personality text, and dialogue hints.
 */
export function NPCPage({ entity, lookup, onNavigate }: NPCPageProps) {
  const data = entity as NPCData;

  const name = data.name ?? "Unknown NPC";
  const description = data.description ?? "";
  const personality = data.personality ?? "";
  // Motivation accepts the want/fear/lie triad (preferred) or a flat
  // string (legacy / model fallback). Normalize to the triad shape so
  // the JSX below renders all three rows consistently — empty fields
  // appear as "—" so absence is visible.
  const motivationRaw = data.motivation;
  const motivation =
    typeof motivationRaw === "string"
      ? { want: motivationRaw, fear: "", lie: "" }
      : {
          want: motivationRaw?.want ?? "",
          fear: motivationRaw?.fear ?? "",
          lie: motivationRaw?.lie ?? "",
        };
  const hasMotivation = !!(motivation.want || motivation.fear || motivation.lie);
  const attitude = data.attitude ?? "unknown";
  const narrativeRole = data.narrativeRole ?? "";
  const dialogueHints = Array.isArray(data.dialogueHints) ? data.dialogueHints : [];
  const locations = Array.isArray(data.locations) ? data.locations : [];
  const relationships = data.relationships ?? {};
  const secrets = Array.isArray(data.secrets) ? data.secrets : [];
  const combatStats = data.combatStats;
  const portrait = data.images?.portrait?.url;

  const attitudeColor = ATTITUDE_COLORS[attitude] ?? ATTITUDE_COLORS.unknown;
  const roleColor =
    ROLE_COLORS[narrativeRole] ?? "text-(--foreground-muted) border-(--foreground-muted)/30";

  const relationshipEntries = Object.entries(relationships);

  return (
    <SourcebookPage>
      {/* Header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-start gap-4">
          <SourcebookPage.ImageSlot
            src={portrait}
            alt={`${name} portrait`}
            position="left"
            className="w-32"
          />
          <div className="flex-1 min-w-0">
            <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
              {name}
            </h1>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span
                className={cn(
                  "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                  attitudeColor
                )}
              >
                {attitude}
              </span>
              {narrativeRole && (
                <span
                  className={cn(
                    "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                    roleColor
                  )}
                >
                  {narrativeRole.replace(/_/g, " ")}
                </span>
              )}
            </div>
            {locations.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {locations.map((loc, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 text-[7px] font-pixel border border-(--info)/30 text-(--info)"
                  >
                    {lookup ? <EntityLink id={loc} lookup={lookup} onNavigate={onNavigate} /> : loc}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Description */}
      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Personality */}
      {personality && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1 pb-1 border-b border-(--accent)/30">
            Personality
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed mt-2">
            {personality}
          </p>
        </div>
      )}

      {/* Motivation triad — want/fear/lie */}
      {hasMotivation && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Motivation
          </p>
          <dl className="space-y-2 text-[length:var(--typo-body)] leading-relaxed">
            <div className="flex gap-3">
              <dt className="font-pixel text-(--accent) shrink-0 w-12 uppercase">Want</dt>
              <dd className="text-(--foreground)">{motivation.want || "—"}</dd>
            </div>
            <div className="flex gap-3">
              <dt className="font-pixel text-(--accent) shrink-0 w-12 uppercase">Fear</dt>
              <dd className="text-(--foreground)">{motivation.fear || "—"}</dd>
            </div>
            <div className="flex gap-3">
              <dt className="font-pixel text-(--accent) shrink-0 w-12 uppercase">Lie</dt>
              <dd className="text-(--foreground)">{motivation.lie || "—"}</dd>
            </div>
          </dl>
        </div>
      )}

      {/* Dialogue hints */}
      {dialogueHints.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Dialogue Hints
          </p>
          <div className="space-y-2">
            {dialogueHints.map((hint, idx) => (
              <blockquote
                key={idx}
                className="pl-3 border-l-2 border-(--accent)/30 italic text-[length:var(--typo-body)] text-(--foreground-muted)"
              >
                &ldquo;{hint}&rdquo;
              </blockquote>
            ))}
          </div>
        </div>
      )}

      {/* Relationships */}
      {relationshipEntries.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Relationships
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {relationshipEntries.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="font-pixel text-[length:var(--typo-label)] text-(--foreground-muted) whitespace-nowrap">
                  {/* Relationship keys are NPC ids (per WorldNPCSchema:
                      relationships: z.record(z.string())). The value is the
                      relationship description; the key is the linkable ref. */}
                  {lookup ? <EntityLink id={key} lookup={lookup} onNavigate={onNavigate} /> : key}
                </dt>
                <dd className="text-[length:var(--typo-body)] text-(--foreground)">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Combat stats — only present on NPCs the GM expects to fight.
          Stat block + attack table rendered behind a GM-only treatment
          since these are essentially "monster sheet" data attached to
          a story-NPC. */}
      {combatStats &&
        (combatStats.hp != null ||
          combatStats.armor != null ||
          Object.keys(combatStats.abilities ?? {}).length > 0 ||
          combatStats.attacks?.length) && (
          <SourcebookPage.GmOnly label="Combat Stats">
            <SourcebookPage.StatBlock
              entries={[
                ...(combatStats.hp != null ? [{ label: "HP", value: String(combatStats.hp) }] : []),
                ...(combatStats.armor != null
                  ? [{ label: "Armor", value: String(combatStats.armor) }]
                  : []),
                ...(combatStats.abilities?.STR != null
                  ? [{ label: "STR", value: combatStats.abilities.STR }]
                  : []),
                ...(combatStats.abilities?.AGI != null
                  ? [{ label: "AGI", value: combatStats.abilities.AGI }]
                  : []),
                ...(combatStats.abilities?.WIT != null
                  ? [{ label: "WIT", value: combatStats.abilities.WIT }]
                  : []),
                ...(combatStats.abilities?.CON != null
                  ? [{ label: "CON", value: combatStats.abilities.CON }]
                  : []),
              ]}
            />
            {combatStats.attacks && combatStats.attacks.length > 0 && (
              <div className="mt-2">
                <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                  Attacks
                </p>
                <ul className="space-y-0.5">
                  {combatStats.attacks.map((atk, idx) => (
                    <li key={idx} className="text-[length:var(--typo-body)]">
                      <span className="font-pixel text-(--accent)">{atk.name ?? "attack"}</span>
                      {atk.damage && <span className="ml-2 text-(--foreground)">{atk.damage}</span>}
                      {atk.ability && (
                        <span className="ml-2 text-[8px] text-(--foreground-muted)">
                          ({atk.ability})
                        </span>
                      )}
                      {atk.properties && atk.properties.length > 0 && (
                        <span className="ml-2 text-[8px] text-(--foreground-muted)">
                          {atk.properties.join(", ")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </SourcebookPage.GmOnly>
        )}

      {/* GM Only: secrets */}
      {secrets.length > 0 && (
        <SourcebookPage.GmOnly label="Secrets">
          <ul className="space-y-1">
            {secrets.map((secret, idx) => (
              <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                <span className="text-(--error) select-none">⚠</span>
                {secret}
              </li>
            ))}
          </ul>
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default NPCPage;
