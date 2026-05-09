"use client";

import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";
import type { ManifestLookup } from "../useWorldManifest";
import type { EntityType } from "@/lib/world-entities";

type LinkProps = {
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface MonsterSpawn {
  monsterId?: string;
  count?: number | string;
}

interface CombatSetup {
  monsters?: MonsterSpawn[];
  surprise?: string;
  environment?: {
    lighting?: string;
    terrain?: string;
    hazards?: string[];
  };
}

interface EventChoice {
  text?: string;
  test?: { ability?: string; difficulty?: number };
  successOutcome?: string;
  failureOutcome?: string;
}

interface EventSetup {
  choices?: EventChoice[];
}

interface SocialSetup {
  npcIds?: string[];
  initialAttitude?: string;
  negotiable?: boolean;
}

interface EncounterData {
  id?: string;
  name?: string;
  type?: string;
  description?: string;
  text?: string;
  gmGuidance?: string;
  outcomes?: string[];
  combat?: CombatSetup;
  event?: EventSetup;
  social?: SocialSetup;
}

export interface EncounterPageProps extends LinkProps {
  entity: Record<string, unknown>;
}

// ─── Type badge colors ────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  combat: "text-(--error) border-(--error)/40 bg-(--error)/5",
  event: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  social: "text-(--success) border-(--success)/40 bg-(--success)/5",
};

// ─── Type-specific sub-layouts ────────────────────────────────────────────────

function CombatLayout({ combat, lookup, onNavigate }: { combat: CombatSetup } & LinkProps) {
  const monsters = combat.monsters ?? [];
  const env = combat.environment;

  return (
    <div className="mt-4 space-y-4">
      {monsters.length > 0 && (
        <div>
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Monsters
          </p>
          <table className="w-full">
            <thead>
              <tr className="border-b border-(--accent)/20">
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1 pr-3">
                  Monster
                </th>
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1">
                  Count
                </th>
              </tr>
            </thead>
            <tbody>
              {monsters.map((spawn, idx) => (
                <tr key={idx} className="border-b border-(--accent)/10">
                  <td className="font-pixel text-[length:var(--typo-body)] text-(--foreground) py-1.5 pr-3">
                    {spawn.monsterId && lookup ? (
                      <EntityLink id={spawn.monsterId} lookup={lookup} onNavigate={onNavigate} />
                    ) : (
                      (spawn.monsterId ?? "unknown")
                    )}
                  </td>
                  <td className="font-pixel text-[length:var(--typo-body)] text-(--accent) py-1.5">
                    {String(spawn.count ?? 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {env && (
        <SourcebookPage.StatBlock
          title="Environment"
          entries={[
            ...(env.lighting ? [{ label: "Lighting", value: env.lighting }] : []),
            ...(env.terrain ? [{ label: "Terrain", value: env.terrain }] : []),
            ...(env.hazards?.length ? [{ label: "Hazards", value: env.hazards.join(", ") }] : []),
          ]}
        />
      )}

      {combat.surprise && combat.surprise !== "none" && (
        <div className="flex items-center gap-2">
          <span className="font-pixel text-[8px] uppercase text-(--warning)">Surprise:</span>
          <span className="font-pixel text-[length:var(--typo-body)] text-(--foreground)">
            {combat.surprise}
          </span>
        </div>
      )}
    </div>
  );
}

function EventLayout({ event }: { event: EventSetup }) {
  const choices = event.choices ?? [];

  return (
    <div className="mt-4">
      <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
        Choices
      </p>
      <div className="space-y-3">
        {choices.map((choice, idx) => (
          <div
            key={idx}
            className="border border-(--foreground-muted)/20 p-2 bg-(--surface-elevated)"
          >
            <p className="font-pixel text-[length:var(--typo-body)] text-(--foreground) mb-1">
              {idx + 1}. {choice.text}
            </p>
            {choice.test && (
              <p className="text-[8px] font-pixel text-(--warning) mb-1">
                Test: {choice.test.ability} DC {choice.test.difficulty}
              </p>
            )}
            {choice.successOutcome && (
              <p className="text-[8px] font-pixel text-(--success)">
                Success: {choice.successOutcome}
              </p>
            )}
            {choice.failureOutcome && (
              <p className="text-[8px] font-pixel text-(--error)">
                Failure: {choice.failureOutcome}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SocialLayout({ social, lookup, onNavigate }: { social: SocialSetup } & LinkProps) {
  const npcs = social.npcIds ?? [];

  return (
    <div className="mt-4 space-y-3">
      {npcs.length > 0 && (
        <div>
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2">
            NPCs Involved
          </p>
          <div className="flex flex-wrap gap-2">
            {npcs.map((npcId, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 text-[8px] font-pixel border border-(--success)/30 text-(--success) bg-(--success)/5"
              >
                {lookup ? <EntityLink id={npcId} lookup={lookup} onNavigate={onNavigate} /> : npcId}
              </span>
            ))}
          </div>
        </div>
      )}
      <SourcebookPage.StatBlock
        title="Social Parameters"
        entries={[
          ...(social.initialAttitude ? [{ label: "Attitude", value: social.initialAttitude }] : []),
          { label: "Negotiable", value: social.negotiable ? "Yes" : "No" },
        ]}
      />
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * EncounterPage — Sourcebook-style display for an encounter.
 * Uses type-specific sub-layouts for combat, event, and social encounters.
 */
export function EncounterPage({ entity, lookup, onNavigate }: EncounterPageProps) {
  const data = entity as EncounterData;

  const name = data.name ?? "Unknown Encounter";
  const type = data.type ?? "combat";
  const description = data.description ?? "";
  const text = data.text ?? "";
  const gmGuidance = data.gmGuidance ?? "";
  const outcomes = Array.isArray(data.outcomes) ? data.outcomes : [];

  const typeColor = TYPE_COLORS[type] ?? TYPE_COLORS.combat;

  return (
    <SourcebookPage>
      {/* Header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          {name}
        </h1>
        <div className="mt-2">
          <span
            className={cn(
              "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
              typeColor
            )}
          >
            {type} encounter
          </span>
        </div>
      </div>

      {/* Narrative text */}
      {text && (
        <blockquote className="mb-4 pl-3 border-l-2 border-(--accent)/40 italic text-[length:var(--typo-body)] text-(--foreground-muted)">
          {text}
        </blockquote>
      )}

      {/* Description */}
      {description && (
        <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
          {description}
        </p>
      )}

      {/* Type-specific layout */}
      {type === "combat" && data.combat && (
        <CombatLayout combat={data.combat} lookup={lookup} onNavigate={onNavigate} />
      )}
      {type === "event" && data.event && <EventLayout event={data.event} />}
      {type === "social" && data.social && (
        <SocialLayout social={data.social} lookup={lookup} onNavigate={onNavigate} />
      )}

      {/* Outcomes */}
      {outcomes.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Possible Outcomes
          </p>
          <ul className="space-y-1">
            {outcomes.map((outcome, idx) => (
              <li
                key={idx}
                className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)"
              >
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">→</span>
                {outcome}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* GM Guidance */}
      {gmGuidance && (
        <SourcebookPage.GmOnly label="GM Guidance">
          <p className="text-[length:var(--typo-body)] leading-relaxed">{gmGuidance}</p>
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default EncounterPage;
