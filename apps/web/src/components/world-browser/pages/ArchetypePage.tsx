"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";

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
  images?: {
    portrait?: { url?: string; alt?: string };
  };
}

export interface ArchetypePageProps {
  entity: Record<string, unknown>;
  onFieldChange?: (field: string, value: unknown) => void;
}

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
      onClick={() => { setDraft(value); setEditing(true); }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDraft(value); setEditing(true); }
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
 * ArchetypePage — Sourcebook-style display for a playable archetype.
 * Shows portrait, stat block (abilities + HP), features list, and equipment.
 */
export function ArchetypePage({ entity, onFieldChange }: ArchetypePageProps) {
  const data = entity as ArchetypeData;

  const name = data.name ?? "Unknown Archetype";
  const tagline = data.tagline ?? "";
  const description = data.description ?? "";
  const playstyle = data.playstyle ?? "";
  const background = data.background ?? "";
  const flavor = data.flavor ?? "";
  const starting = data.starting ?? {};
  const hp = starting.hp ?? 0;
  const maxHp = starting.maxHp ?? hp;
  const abilities = starting.abilities ?? {};
  const features = Array.isArray(data.features) ? data.features : [];
  const startingItems = Array.isArray(data.startingItems) ? data.startingItems : [];
  const portrait = data.images?.portrait?.url;

  const statEntries = [
    { label: "HP", value: `${hp} / ${maxHp}` },
    { label: "STR", value: abilities.STR != null ? `${abilities.STR > 0 ? "+" : ""}${abilities.STR}` : "0" },
    { label: "AGI", value: abilities.AGI != null ? `${abilities.AGI > 0 ? "+" : ""}${abilities.AGI}` : "0" },
    { label: "WIT", value: abilities.WIT != null ? `${abilities.WIT > 0 ? "+" : ""}${abilities.WIT}` : "0" },
    { label: "CON", value: abilities.CON != null ? `${abilities.CON > 0 ? "+" : ""}${abilities.CON}` : "0" },
  ];

  return (
    <SourcebookPage>
      {/* Page header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
          <EditableText value={name} field="name" onSave={onFieldChange} />
        </h1>
        {tagline && (
          <p className="font-pixel text-[length:var(--typo-secondary)] text-(--foreground-muted) italic mt-1">
            <EditableText value={tagline} field="tagline" onSave={onFieldChange} />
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
          <SourcebookPage.StatBlock
            title="Starting Stats"
            entries={statEntries}
            className="mt-3"
          />
        </div>

        {/* Right column */}
        <div className="flex-1 min-w-0">
          {/* Description */}
          {description && (
            <SourcebookPage.DropCap>
              {description}
            </SourcebookPage.DropCap>
          )}

          {/* Background */}
          {background && (
            <div className="mt-3">
              <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1">
                Background
              </p>
              <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
                <EditableText value={background} field="background" onSave={onFieldChange} multiline />
              </p>
            </div>
          )}

          {/* Flavor text */}
          {flavor && (
            <blockquote className="mt-3 pl-3 border-l-2 border-(--accent)/40 italic text-[length:var(--typo-body)] text-(--foreground-muted)">
              <EditableText value={flavor} field="flavor" onSave={onFieldChange} multiline />
            </blockquote>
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
                  {itemId}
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
