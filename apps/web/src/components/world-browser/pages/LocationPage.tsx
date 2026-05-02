"use client";

import { useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { SourcebookPage } from "../SourcebookPage";
import { EntityLink } from "../EntityLink";

// ─── Types ────────────────────────────────────────────────────────────────────

interface LocationData {
  id?: string;
  name?: string;
  description?: string;
  type?: string;
  atmosphere?: string;
  features?: string[];
  connections?: Array<
    string | { to: string; travel?: string; observation?: string; risk?: string }
  >;
  encounters?: string[];
  npcs?: string[];
  secrets?: string[];
  gmNotes?: string;
  images?: {
    scene?: { url?: string; alt?: string };
    banner?: { url?: string; alt?: string };
  };
}

export interface LocationPageProps {
  entity: Record<string, unknown>;
  onFieldChange?: (field: string, value: unknown) => void;
  /** Manifest lookup from useWorldManifest — enables cross-entity links. */
  lookup?: import("../useWorldManifest").ManifestLookup["lookup"];
  /** Navigation callback fired when a cross-entity link is clicked. */
  onNavigate?: (target: { type: import("@/lib/world-entities").EntityType; id: string }) => void;
}

// ─── Type badge colors ────────────────────────────────────────────────────────

const TYPE_COLORS: Record<string, string> = {
  settlement: "text-(--success) border-(--success)/40 bg-(--success)/5",
  dungeon: "text-(--error) border-(--error)/40 bg-(--error)/5",
  wilderness: "text-(--info) border-(--info)/40 bg-(--info)/5",
  landmark: "text-(--warning) border-(--warning)/40 bg-(--warning)/5",
  building: "text-(--accent) border-(--accent)/40 bg-(--accent)/5",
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

// ─── NPC thumbnail badge ──────────────────────────────────────────────────────

function NpcThumb({ npcId }: { npcId: string }) {
  return (
    <div className="flex items-center gap-2 p-1.5 border border-(--foreground-muted)/20 bg-(--surface-elevated)">
      <div className="w-8 h-8 border border-(--accent)/30 bg-(--accent)/5 flex items-center justify-center flex-shrink-0">
        <span className="font-pixel text-[8px] text-(--accent)">
          {npcId.charAt(0).toUpperCase()}
        </span>
      </div>
      <span className="font-pixel text-[8px] text-(--foreground) truncate">{npcId}</span>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * LocationPage — Sourcebook-style display for a location.
 * Shows banner image, type badge, description, features, NPC thumbnails, and encounter table.
 */
export function LocationPage({ entity, onFieldChange, lookup, onNavigate }: LocationPageProps) {
  const data = entity as LocationData;

  const name = data.name ?? "Unknown Location";
  const description = data.description ?? "";
  const type = data.type ?? "";
  const atmosphere = data.atmosphere ?? "";
  const features = Array.isArray(data.features) ? data.features : [];
  const connections = Array.isArray(data.connections) ? data.connections : [];
  const encounters = Array.isArray(data.encounters) ? data.encounters : [];
  const npcs = Array.isArray(data.npcs) ? data.npcs : [];
  const secrets = Array.isArray(data.secrets) ? data.secrets : [];
  const gmNotes = data.gmNotes ?? "";
  const bannerUrl = data.images?.banner?.url ?? data.images?.scene?.url;

  const typeColor = TYPE_COLORS[type] ?? "text-(--foreground-muted) border-(--foreground-muted)/30";

  return (
    <SourcebookPage>
      {/* Banner */}
      <SourcebookPage.ImageSlot
        src={bannerUrl}
        alt={`${name} scene`}
        position="full"
        caption={atmosphere || undefined}
      />

      {/* Header */}
      <div className="mt-4 mb-4 pb-3 border-b-2 border-(--accent)/40">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-wider">
            <EditableText value={name} field="name" onSave={onFieldChange} />
          </h1>
          {type && (
            <span
              className={cn(
                "px-2 py-0.5 text-[8px] font-pixel uppercase tracking-wider border",
                typeColor
              )}
            >
              {type}
            </span>
          )}
        </div>
      </div>

      {/* Description */}
      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Features */}
      {features.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Features
          </p>
          <ul className="space-y-1">
            {features.map((feature, idx) => (
              <li
                key={idx}
                className="flex gap-2 text-[length:var(--typo-body)] text-(--foreground)"
              >
                <span className="font-pixel text-(--accent) text-[8px] mt-1 select-none">→</span>
                {feature}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Connections — structured form renders travel narrative; flat
          IDs render as compact badges for backwards compat. */}
      {connections.length > 0 && (
        <div className="mt-4">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Connections
          </p>
          {connections.every((c): c is string => typeof c === "string") ? (
            <div className="flex flex-wrap gap-2">
              {connections.map((conn, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 text-[8px] font-pixel border border-(--info)/30 text-(--info) bg-(--info)/5"
                >
                  {lookup ? <EntityLink id={conn} lookup={lookup} onNavigate={onNavigate} /> : conn}
                </span>
              ))}
            </div>
          ) : (
            <ul className="space-y-3">
              {connections.map((conn, idx) => {
                const obj = typeof conn === "string" ? { to: conn } : conn;
                return (
                  <li key={idx} className="border-l-2 border-(--info)/40 pl-3">
                    <p className="font-pixel text-[length:var(--typo-body)] text-(--info) mb-1">
                      →{" "}
                      {lookup ? (
                        <EntityLink id={obj.to} lookup={lookup} onNavigate={onNavigate} />
                      ) : (
                        obj.to
                      )}
                    </p>
                    {obj.travel && (
                      <p className="text-[length:var(--typo-body)] text-(--foreground) leading-relaxed">
                        {obj.travel}
                      </p>
                    )}
                    {obj.observation && (
                      <p className="mt-1 text-[length:var(--typo-secondary)] italic text-(--foreground-muted) leading-relaxed">
                        {obj.observation}
                      </p>
                    )}
                    {obj.risk && (
                      <p className="mt-1 text-[length:var(--typo-secondary)] text-(--warning) leading-relaxed">
                        Risk: {obj.risk}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* NPCs present */}
      {npcs.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            NPCs Present
          </p>
          <div className="grid grid-cols-2 gap-2">
            {npcs.map((npcId, idx) => (
              <NpcThumb key={idx} npcId={npcId} />
            ))}
          </div>
        </div>
      )}

      {/* Encounter table */}
      {encounters.length > 0 && (
        <div className="mt-5">
          <p className="font-pixel text-[length:var(--typo-label)] uppercase text-(--accent) tracking-widest mb-2 pb-1 border-b border-(--accent)/30">
            Encounter Table
          </p>
          <table className="w-full">
            <thead>
              <tr className="border-b border-(--accent)/20">
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1 pr-2 w-12">
                  d{encounters.length}
                </th>
                <th className="text-left font-pixel text-[8px] uppercase text-(--foreground-muted) pb-1">
                  Encounter
                </th>
              </tr>
            </thead>
            <tbody>
              {encounters.map((encId, idx) => (
                <tr key={idx} className="border-b border-(--accent)/10">
                  <td className="font-pixel text-[length:var(--typo-body)] text-(--accent) py-1.5 pr-2">
                    {idx + 1}
                  </td>
                  <td className="font-pixel text-[length:var(--typo-body)] text-(--foreground) py-1.5">
                    {lookup ? (
                      <EntityLink id={encId} lookup={lookup} onNavigate={onNavigate} />
                    ) : (
                      encId
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* GM Only: secrets + notes */}
      {(secrets.length > 0 || gmNotes) && (
        <SourcebookPage.GmOnly>
          {secrets.length > 0 && (
            <div className="mb-3">
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                Secrets
              </p>
              <ul className="space-y-1">
                {secrets.map((secret, idx) => (
                  <li key={idx} className="flex gap-2 text-[length:var(--typo-body)]">
                    <span className="text-(--error) select-none">⚠</span>
                    {secret}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gmNotes && (
            <div>
              <p className="font-pixel text-[8px] uppercase text-(--foreground-muted) mb-1">
                GM Notes
              </p>
              <p className="text-[length:var(--typo-body)] leading-relaxed">
                <EditableText value={gmNotes} field="gmNotes" onSave={onFieldChange} multiline />
              </p>
            </div>
          )}
        </SourcebookPage.GmOnly>
      )}
    </SourcebookPage>
  );
}

export default LocationPage;
