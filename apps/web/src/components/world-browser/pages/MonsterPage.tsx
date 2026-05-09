"use client";

import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";

// ─── Types ────────────────────────────────────────────────────────────────────

interface MonsterAttack {
  name: string;
  ability?: string;
  damage?: string;
  properties?: string[];
  flavor?: string;
}

interface MonsterData {
  id?: string;
  name?: string;
  description?: string;
  lore?: string;
  encounterText?: string;
  deathText?: string;
  hp?: number;
  armor?: number;
  threat?: string;
  abilities?: {
    STR?: number;
    AGI?: number;
    WIT?: number;
    CON?: number;
  };
  attacks?: MonsterAttack[];
  specialAbilities?: string[];
  firstAction?: string;
  morale?: {
    threshold?: number;
    checkWhen?: string;
    fleesBelowHP?: number;
  };
  tactics?: {
    preferredRange?: string;
    targetPriority?: string;
    specialBehavior?: string;
  };
  /** Visual description used by image generation; surface as flavor. */
  visualDescription?: string;
  images?: {
    portrait?: { url?: string; alt?: string };
    token?: { url?: string };
  };
}

export interface MonsterPageProps {
  entity: Record<string, unknown>;
  /** Pages with no cross-refs accept these for routing-uniformity. */
  lookup?: import("../useWorldManifest").ManifestLookup["lookup"];
  onNavigate?: (target: { type: import("@/lib/world-entities").EntityType; id: string }) => void;
}

// ─── Threat badge colors ──────────────────────────────────────────────────────

const THREAT_COLORS: Record<string, string> = {
  minion: "text-(--foreground-muted) border-(--foreground-muted)/40 bg-(--foreground-muted)/5",
  standard: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  elite: "text-(--error) border-(--error)/40 bg-(--error)/5",
  boss: "text-(--destructive) border-(--destructive)/60 bg-(--destructive)/10",
};

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * MonsterPage — Sourcebook-style display for a monster/enemy.
 * Shows threat badge, HP/armor header, attack table, and lore in two columns.
 */
export function MonsterPage({ entity }: MonsterPageProps) {
  const data = entity as MonsterData;

  const name = data.name ?? "Unknown Monster";
  const description = data.description ?? "";
  const lore = data.lore ?? "";
  const encounterText = data.encounterText ?? "";
  const deathText = data.deathText ?? "";
  const hp = data.hp ?? 0;
  const armor = data.armor ?? 0;
  const threat = data.threat ?? "standard";
  const abilities = data.abilities;
  const attacks = Array.isArray(data.attacks) ? data.attacks : [];
  const specialAbilities = Array.isArray(data.specialAbilities) ? data.specialAbilities : [];
  const firstAction = data.firstAction ?? "";
  const morale = data.morale ?? {};
  const visualDescription = data.visualDescription ?? "";
  const tactics = data.tactics ?? {};
  const portrait = data.images?.portrait?.url;

  const threatColor = THREAT_COLORS[threat] ?? THREAT_COLORS.standard;

  // Render "—" instead of "0" when abilities are absent. The schema marks
  // abilities optional precisely so minions and simple creatures can omit
  // them — fabricating zeros makes "no stats" indistinguishable from "all
  // zeros". This is the visibility-over-silent-failure pattern from Tier 1.
  const fmtAbility = (n: number | undefined): string =>
    n == null ? "—" : `${n >= 0 ? "+" : ""}${n}`;

  const statEntries = [
    { label: "HP", value: String(hp) },
    { label: "Armor", value: String(armor) },
    { label: "STR", value: fmtAbility(abilities?.STR) },
    { label: "AGI", value: fmtAbility(abilities?.AGI) },
    { label: "WIT", value: fmtAbility(abilities?.WIT) },
    { label: "CON", value: fmtAbility(abilities?.CON) },
  ];

  if (morale.threshold != null) {
    statEntries.push({ label: "Morale", value: String(morale.threshold) });
  }
  if (morale.checkWhen) {
    statEntries.push({ label: "Check When", value: morale.checkWhen });
  }
  if (morale.fleesBelowHP != null) {
    statEntries.push({ label: "Flees Below", value: `${morale.fleesBelowHP} HP` });
  }

  return (
    <SourcebookPage>
      {/* Stat header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
              {name}
            </h1>
            <div className="flex items-center gap-3 mt-2">
              <span
                className={cn(
                  "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                  threatColor
                )}
              >
                {threat}
              </span>
              <span className="font-pixel text-[length:var(--typo-body)] text-(--success)">
                HP {hp}
              </span>
              {armor > 0 && (
                <span className="font-pixel text-[length:var(--typo-body)] text-(--info)">
                  Armor {armor}
                </span>
              )}
            </div>
          </div>
          <SourcebookPage.ImageSlot
            src={portrait}
            alt={`${name} portrait`}
            position="right"
            className="w-28"
          />
        </div>

        {description && (
          <p className="mt-3 text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
            {description}
          </p>
        )}
      </div>

      {/* Stats */}
      <SourcebookPage.StatBlock title="Combat Stats" entries={statEntries} />

      {/* Attacks table */}
      {attacks.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Attacks
          </p>
          <table className="w-full">
            <thead>
              <tr className="border-b border-(--accent)/20">
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1 pr-2">
                  Name
                </th>
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1 pr-2">
                  Ability
                </th>
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1 pr-2">
                  Damage
                </th>
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1">
                  Properties
                </th>
              </tr>
            </thead>
            <tbody>
              {attacks.map((attack, idx) => (
                <Fragment key={idx}>
                  <tr className={attack.flavor ? "" : "border-b border-(--accent)/10"}>
                    <td className="font-pixel text-[length:var(--typo-body)] text-(--foreground) py-1.5 pr-2">
                      {attack.name}
                    </td>
                    <td className="font-pixel text-[length:var(--typo-body)] text-(--foreground-muted) py-1.5 pr-2">
                      {attack.ability ?? "—"}
                    </td>
                    <td className="font-pixel text-[length:var(--typo-body)] text-(--accent) py-1.5 pr-2">
                      {attack.damage ?? "—"}
                    </td>
                    <td className="font-pixel text-[length:var(--typo-secondary)] text-(--foreground-muted) py-1.5">
                      {attack.properties?.join(", ") ?? "—"}
                    </td>
                  </tr>
                  {attack.flavor && (
                    <tr className="border-b border-(--accent)/10">
                      <td
                        colSpan={4}
                        className="font-pixel text-[length:var(--typo-secondary)] italic text-(--foreground-muted) pb-2 pl-2"
                      >
                        {attack.flavor}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* First action — what the monster does at T=0. */}
      {firstAction && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Opening Beat
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
            {firstAction}
          </p>
        </div>
      )}

      {/* Special abilities */}
      {specialAbilities.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Special Abilities
          </p>
          <ul className="space-y-1">
            {specialAbilities.map((ability, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">✦</span>
                <span className="text-[length:var(--typo-body)] text-(--foreground)">
                  {ability}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Visual description — physical appearance prose, useful at
          the table even though it's primarily there for image gen. */}
      {visualDescription && (
        <p className="mt-4 text-[length:var(--typo-secondary)] text-(--foreground-muted) italic leading-relaxed">
          <span className="font-pixel uppercase tracking-wider text-(--accent)/70 text-[8px] mr-1">
            Appearance:
          </span>
          {visualDescription}
        </p>
      )}

      {/* Lore — two columns */}
      {(lore || encounterText || deathText) && (
        <div className="mt-5 columns-2 gap-5">
          {lore && (
            <div className="break-inside-avoid mb-4">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Lore
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed">
                {lore}
              </p>
            </div>
          )}
          {encounterText && (
            <div className="break-inside-avoid mb-4">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Encounter
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed italic">
                {encounterText}
              </p>
            </div>
          )}
          {deathText && (
            <div className="break-inside-avoid">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Defeat
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed italic">
                {deathText}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tactics GM Only */}
      {(tactics.specialBehavior || tactics.preferredRange || tactics.targetPriority) && (
        <SourcebookPage.GmOnly label="Tactics">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {tactics.preferredRange && (
              <>
                <dt className="font-pixel text-[8px] uppercase text-(--foreground-muted)">Range</dt>
                <dd className="text-[length:var(--typo-body)]">{tactics.preferredRange}</dd>
              </>
            )}
            {tactics.targetPriority && (
              <>
                <dt className="font-pixel text-[8px] uppercase text-(--foreground-muted)">
                  Target
                </dt>
                <dd className="text-[length:var(--typo-body)]">{tactics.targetPriority}</dd>
              </>
            )}
            {tactics.specialBehavior && (
              <>
                <dt className="font-pixel text-[8px] uppercase text-(--foreground-muted)">
                  Behavior
                </dt>
                <dd className="text-[length:var(--typo-body)]">{tactics.specialBehavior}</dd>
              </>
            )}
          </dl>
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default MonsterPage;
