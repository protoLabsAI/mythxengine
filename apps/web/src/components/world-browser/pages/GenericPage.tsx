"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GenericPageProps {
  entity: Record<string, unknown>;
  entityType: string;
  onFieldChange?: (field: string, value: unknown) => void;
}

// ─── Entity type labels ───────────────────────────────────────────────────────

const TYPE_LABELS: Record<string, string> = {
  factions: "Faction",
  situations: "Situation",
  arcs: "Arc",
  conditions: "Condition",
};

const TYPE_ACCENT_COLORS: Record<string, string> = {
  factions: "text-(--primary) border-(--primary)/40 bg-(--primary)/5",
  situations: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  arcs: "text-(--accent) border-(--accent)/40 bg-(--accent)/5",
  conditions: "text-(--error) border-(--error)/40 bg-(--error)/5",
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

// ─── Field renderer ───────────────────────────────────────────────────────────

/**
 * Renders a single entity field with appropriate display based on value type.
 */
function FieldView({
  fieldKey,
  value,
  onSave,
}: {
  fieldKey: string;
  value: unknown;
  onSave?: (field: string, value: unknown) => void;
}) {
  const label = fieldKey.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim();

  if (typeof value === "string") {
    const isLong = value.length > 80;
    return (
      <div>
        <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--foreground-muted) tracking-widest mb-1">
          {label}
        </p>
        <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
          <EditableText
            value={value}
            field={fieldKey}
            onSave={onSave}
            multiline={isLong}
          />
        </p>
      </div>
    );
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return (
      <div className="flex items-baseline gap-3">
        <span className="font-pixel text-[length:var(--typo-label)] uppercase text-(--foreground-muted) tracking-widest">
          {label}
        </span>
        <span className="text-[length:var(--typo-body)] text-(--foreground)">
          {String(value)}
        </span>
      </div>
    );
  }

  if (Array.isArray(value) && value.length > 0) {
    // Array of strings
    if (typeof value[0] === "string") {
      return (
        <div>
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--foreground-muted) tracking-widest mb-1">
            {label}
          </p>
          <ul className="space-y-1">
            {(value as string[]).map((item, idx) => (
              <li key={idx} className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)">
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">→</span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    // Array of objects — show as stat block
    return (
      <div>
        <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--foreground-muted) tracking-widest mb-1">
          {label}
        </p>
        <div className="space-y-1">
          {(value as unknown[]).map((item, idx) => (
            <div
              key={idx}
              className="text-[length:var(--typo-secondary)] font-pixel text-(--foreground-muted) p-1 border border-(--foreground-muted)/10"
            >
              {JSON.stringify(item)}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    // Object — show as nested stat block
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v != null && typeof v !== "object")
      .map(([k, v]) => ({ label: k.replace(/([A-Z])/g, " $1").trim(), value: String(v) }));

    if (entries.length > 0) {
      return <SourcebookPage.StatBlock title={label} entries={entries} />;
    }
    return null;
  }

  return null;
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * GenericPage — Fallback sourcebook-style page for any entity type.
 * Handles factions, situations, arcs, conditions and any other entity.
 * Renders fields dynamically, detecting strings, arrays, and nested objects.
 */
export function GenericPage({ entity, entityType, onFieldChange }: GenericPageProps) {
  const name = (entity.name as string) ?? (entity.id as string) ?? "Unknown";
  const description = (entity.description as string) ?? "";
  const status = entity.status as string | undefined;
  const typeLabel = TYPE_LABELS[entityType] ?? entityType;
  const accentColor = TYPE_ACCENT_COLORS[entityType] ?? "text-(--foreground-muted) border-(--foreground-muted)/30";

  // Skip these keys — handled separately or not useful to display
  const SKIP_KEYS = new Set(["id", "name", "description"]);
  const fieldEntries = Object.entries(entity).filter(([key]) => !SKIP_KEYS.has(key));

  // Separate top-level string fields from complex ones
  const simpleFields = fieldEntries.filter(([, v]) => typeof v === "string" || typeof v === "number" || typeof v === "boolean");
  const complexFields = fieldEntries.filter(([, v]) => typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean");

  return (
    <SourcebookPage>
      {/* Header */}
      <div className="mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
            <EditableText value={name} field="name" onSave={onFieldChange} />
          </h1>
          <span
            className={cn(
              "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
              accentColor
            )}
          >
            {typeLabel}
          </span>
          {status && (
            <span className="px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border border-(--foreground-muted)/30 text-(--foreground-muted)">
              {status}
            </span>
          )}
        </div>
      </div>

      {/* Description */}
      {description && (
        <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>
      )}

      {/* Simple scalar fields */}
      {simpleFields.length > 0 && (
        <SourcebookPage.StatBlock
          entries={simpleFields
            .filter(([key]) => key !== "status") // already shown in header
            .map(([key, value]) => ({
              label: key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim(),
              value: String(value),
            }))}
          className="mt-4"
        />
      )}

      {/* Complex fields */}
      {complexFields.length > 0 && (
        <div className="mt-4 space-y-4">
          {complexFields.map(([key, value]) => (
            <FieldView key={key} fieldKey={key} value={value} onSave={onFieldChange} />
          ))}
        </div>
      )}
    </SourcebookPage>
  );
}

export default GenericPage;
