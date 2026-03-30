"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";

// ─── Types ────────────────────────────────────────────────────────────────────

interface WeaponProps {
  damage?: string;
  ability?: string;
  properties?: string[];
}

interface ArmorProps {
  damageReduction?: number;
  properties?: string[];
}

interface ConsumableProps {
  uses?: number;
  effect?: string;
  effectDescription?: string;
}

interface ItemData {
  id?: string;
  name?: string;
  kind?: string;
  description?: string;
  flavor?: string;
  tags?: string[];
  slots?: number;
  weapon?: WeaponProps;
  armor?: ArmorProps;
  consumable?: ConsumableProps;
  images?: {
    icon?: { url?: string; alt?: string };
    portrait?: { url?: string; alt?: string };
  };
}

export interface ItemPageProps {
  entity: Record<string, unknown>;
  onFieldChange?: (field: string, value: unknown) => void;
}

// ─── Kind/rarity badge colors ─────────────────────────────────────────────────

const KIND_COLORS: Record<string, string> = {
  weapon: "text-(--error) border-(--error)/40 bg-(--error)/5",
  armor: "text-(--info) border-(--info)/40 bg-(--info)/5",
  consumable: "text-(--success) border-(--success)/40 bg-(--success)/5",
  special: "text-(--accent) border-(--accent)/60 bg-(--accent)/10",
  misc: "text-(--foreground-muted) border-(--foreground-muted)/30 bg-(--foreground-muted)/5",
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

  if (!onSave) return <span className={className}>{value || "—"}</span>;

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
 * ItemPage — Sourcebook-style display for an item.
 * Shows item art, rarity/kind badge, stat box, and flavor text.
 */
export function ItemPage({ entity, onFieldChange }: ItemPageProps) {
  const data = entity as ItemData;

  const name = data.name ?? "Unknown Item";
  const kind = data.kind ?? "misc";
  const description = data.description ?? "";
  const flavor = data.flavor ?? "";
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const slots = data.slots ?? 1;
  const weapon = data.weapon;
  const armor = data.armor;
  const consumable = data.consumable;
  const imageUrl = data.images?.icon?.url ?? data.images?.portrait?.url;

  const kindColor = KIND_COLORS[kind] ?? KIND_COLORS.misc;

  // Build stat entries based on item kind
  const statEntries: Array<{ label: string; value: string | number }> = [
    { label: "Type", value: kind },
    { label: "Slots", value: slots },
  ];

  if (weapon) {
    if (weapon.damage) statEntries.push({ label: "Damage", value: weapon.damage });
    if (weapon.ability) statEntries.push({ label: "Ability", value: weapon.ability });
    if (weapon.properties?.length) statEntries.push({ label: "Properties", value: weapon.properties.join(", ") });
  }

  if (armor) {
    if (armor.damageReduction != null) statEntries.push({ label: "DR", value: armor.damageReduction });
    if (armor.properties?.length) statEntries.push({ label: "Properties", value: armor.properties.join(", ") });
  }

  if (consumable) {
    if (consumable.uses != null) statEntries.push({ label: "Uses", value: consumable.uses });
    if (consumable.effect) statEntries.push({ label: "Effect", value: consumable.effect });
  }

  return (
    <SourcebookPage>
      {/* Header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-start gap-5">
          {/* Item art */}
          <SourcebookPage.ImageSlot
            src={imageUrl}
            alt={`${name} art`}
            position="left"
            className="w-28"
          />

          {/* Name and kind */}
          <div className="flex-1 min-w-0">
            <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
              <EditableText value={name} field="name" onSave={onFieldChange} />
            </h1>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span
                className={cn(
                  "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                  kindColor
                )}
              >
                {kind}
              </span>
              {tags.map((tag, idx) => (
                <span
                  key={idx}
                  className="px-1.5 py-0.5 text-[7px] font-pixel border border-(--foreground-muted)/20 text-(--foreground-muted)"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Description */}
      {description && (
        <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
          <EditableText value={description} field="description" onSave={onFieldChange} multiline />
        </p>
      )}

      {/* Stats */}
      <SourcebookPage.StatBlock title="Item Stats" entries={statEntries} className="mt-4" />

      {/* Consumable effect description */}
      {consumable?.effectDescription && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-1">
            Effect
          </p>
          <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
            {consumable.effectDescription}
          </p>
        </div>
      )}

      {/* Flavor text */}
      {flavor && (
        <blockquote className="mt-4 pl-3 border-l-2 border-(--accent)/40 italic text-[length:var(--typo-body)] text-(--foreground-muted)">
          <EditableText value={flavor} field="flavor" onSave={onFieldChange} multiline />
        </blockquote>
      )}
    </SourcebookPage>
  );
}

export default ItemPage;
