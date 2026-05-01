"use client";

import { Fragment, useState, useCallback } from "react";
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
  images?: {
    portrait?: { url?: string; alt?: string };
    token?: { url?: string };
  };
}

export interface MonsterPageProps {
  entity: Record<string, unknown>;
  onFieldChange?: (field: string, value: unknown) => void;
}

// ─── Threat badge colors ──────────────────────────────────────────────────────

const THREAT_COLORS: Record<string, string> = {
  minion: "text-(--foreground-muted) border-(--foreground-muted)/40 bg-(--foreground-muted)/5",
  standard: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  elite: "text-(--error) border-(--error)/40 bg-(--error)/5",
  boss: "text-(--destructive) border-(--destructive)/60 bg-(--destructive)/10",
};

// ─── Inline editable text block ───────────────────────────────────────────────

function EditableText({
  value,
  field,
  onSave,
  multiline = false,
  className,
}: {
  value: string;
  field: string;
  onSave?: (field: string, value: string) => void;
  multiline?: boolean;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const handleCommit = useCallback(() => {
    setEditing(false);
    onSave?.(field, draft);
  }, [field, draft, onSave]);

  if (!onSave) {
    return <span className={className}>{value || "—"}</span>;
  }

  if (editing) {
    if (multiline) {
      return (
        <textarea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={handleCommit}
          rows={4}
          className={cn(
            "w-full bg-(--surface) border-2 border-(--primary)/50 text-(--foreground)",
            "font-inherit text-inherit leading-inherit resize-y p-1 focus:outline-none",
            className
          )}
        />
      );
    }
    return (
      <input
        autoFocus
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={handleCommit}
        className={cn(
          "w-full bg-(--surface) border-2 border-(--primary)/50 text-(--foreground)",
          "font-inherit text-inherit leading-inherit p-0.5 focus:outline-none",
          className
        )}
      />
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setDraft(value);
          setEditing(true);
        }
      }}
      title="Click to edit"
      className={cn(
        "cursor-text hover:bg-(--primary)/5 hover:outline hover:outline-1 hover:outline-(--primary)/30",
        "transition-none",
        className
      )}
    >
      {value || <span className="text-(--foreground-muted)/40 italic">empty</span>}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * MonsterPage — Sourcebook-style display for a monster/enemy.
 * Shows threat badge, HP/armor header, attack table, and lore in two columns.
 */
export function MonsterPage({ entity, onFieldChange }: MonsterPageProps) {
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

  return (
    <SourcebookPage>
      {/* Stat header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
              <EditableText value={name} field="name" onSave={onFieldChange} />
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
            <EditableText
              value={description}
              field="description"
              onSave={onFieldChange}
              multiline
            />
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

      {/* First action — what the monster does at T=0. Render the editor
          even when empty IF an onFieldChange handler is wired, so users
          can fix the exact case the validator flags. */}
      {(firstAction || onFieldChange) && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Opening Beat
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
            <EditableText
              value={firstAction}
              field="firstAction"
              onSave={onFieldChange}
              multiline
            />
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

      {/* Lore — two columns */}
      {(lore || encounterText || deathText) && (
        <div className="mt-5 columns-2 gap-5">
          {lore && (
            <div className="break-inside-avoid mb-4">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Lore
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed">
                <EditableText value={lore} field="lore" onSave={onFieldChange} multiline />
              </p>
            </div>
          )}
          {encounterText && (
            <div className="break-inside-avoid mb-4">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Encounter
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed italic">
                <EditableText
                  value={encounterText}
                  field="encounterText"
                  onSave={onFieldChange}
                  multiline
                />
              </p>
            </div>
          )}
          {deathText && (
            <div className="break-inside-avoid">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
                Defeat
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground-muted) leading-relaxed italic">
                <EditableText
                  value={deathText}
                  field="deathText"
                  onSave={onFieldChange}
                  multiline
                />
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
