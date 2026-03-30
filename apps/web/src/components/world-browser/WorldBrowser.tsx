"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Icon } from "@rpg-mcp/mythx-theme";
import { PixelButton, PixelSpinner } from "@rpg-mcp/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface, typo } from "@/lib/styles";
import { EntityCard } from "./EntityCard";
import { EntityEditor } from "./EntityEditor";

const ENTITY_TYPES = [
  { key: "archetypes", label: "Classes", icon: "ui-user" },
  { key: "locations", label: "Locations", icon: "ui-map" },
  { key: "npcs", label: "NPCs", icon: "ui-users" },
  { key: "monsters", label: "Monsters", icon: "ui-skull" },
  { key: "items", label: "Items", icon: "ui-star" },
  { key: "encounters", label: "Encounters", icon: "ui-swords" },
  { key: "conditions", label: "Conditions", icon: "ui-heart" },
  { key: "factions", label: "Factions", icon: "ui-flag" },
  { key: "situations", label: "Situations", icon: "ui-puzzle" },
  { key: "arcs", label: "Arcs", icon: "ui-book" },
] as const;

type EntityType = (typeof ENTITY_TYPES)[number]["key"];

export interface WorldBrowserProps {
  worldId: string;
  worldName: string;
}

/**
 * WorldBrowser - Tabbed entity browser for exploring and editing world pack contents
 */
export function WorldBrowser({ worldId, worldName }: WorldBrowserProps) {
  const [activeTab, setActiveTab] = useState<EntityType>("archetypes");
  const [entities, setEntities] = useState<Record<string, unknown>>({});
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tabScrollRef = useRef<HTMLDivElement>(null);

  const fetchEntities = useCallback(
    async (type: EntityType) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/worlds/${worldId}/entities?type=${type}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as Record<string, string>).error ?? `Failed to load ${type}`);
        }
        const data = await res.json();
        setEntities((data.entities as Record<string, unknown>) ?? {});
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load entities");
        setEntities({});
      } finally {
        setLoading(false);
      }
    },
    [worldId]
  );

  useEffect(() => {
    setSelectedId(null);
    setEditingId(null);
    setSearch("");
    fetchEntities(activeTab);
  }, [activeTab, fetchEntities]);

  const handleRefresh = useCallback(() => {
    setEditingId(null);
    setSelectedId(null);
    fetchEntities(activeTab);
  }, [activeTab, fetchEntities]);

  // Filter entities by search
  const entityEntries = Object.entries(entities).filter(([, value]) => {
    if (!search) return true;
    const entity = value as Record<string, unknown>;
    const name = ((entity.name as string) ?? "").toLowerCase();
    const desc = ((entity.description as string) ?? "").toLowerCase();
    const q = search.toLowerCase();
    return name.includes(q) || desc.includes(q);
  });

  const activeTabInfo = ENTITY_TYPES.find((t) => t.key === activeTab);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className={cn(typo.heading, "text-(--foreground)")}>
          <Icon
            name="ui-book"
            size="sm"
            className="text-(--primary) mr-2 inline-block align-middle"
          />
          {worldName}
        </h2>
      </div>

      {/* Tab bar */}
      <div
        ref={tabScrollRef}
        className="flex gap-1 overflow-x-auto pb-2 mb-4 scrollbar-none"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {ENTITY_TYPES.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-none whitespace-nowrap",
              "font-pixel text-[9px] uppercase tracking-wider",
              "border-2 transition-none flex-shrink-0",
              activeTab === tab.key
                ? "border-(--primary) bg-(--primary)/10 text-(--primary)"
                : "border-(--foreground-muted)/20 bg-(--surface) text-(--foreground-muted) hover:border-(--foreground-muted)/40"
            )}
          >
            <Icon name={tab.icon} size="xs" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search bar */}
      <div className="relative mb-4">
        <Icon
          name="ui-search"
          size="xs"
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-(--foreground-muted)"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${activeTabInfo?.label.toLowerCase() ?? "entities"}...`}
          className={cn(
            pixelSurface,
            "rounded-none w-full pl-8 pr-3 py-2",
            "font-pixel text-[length:var(--typo-body)] text-(--foreground)",
            "focus:outline-none focus:border-(--primary)/50",
            "placeholder:text-(--foreground-muted)/50"
          )}
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            className="absolute right-2.5 top-1/2 -translate-y-1/2"
          >
            <Icon name="ui-x" size="xs" className="text-(--foreground-muted)" />
          </button>
        )}
      </div>

      {/* Content area */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Loading state */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <PixelSpinner className="w-6 h-6 text-(--primary)" />
            <p className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
              Loading {activeTabInfo?.label.toLowerCase()}...
            </p>
          </div>
        )}

        {/* Error state */}
        {!loading && error && (
          <div
            className={cn(pixelSurface, "rounded-none p-6 text-center border-(--destructive)/30")}
          >
            <Icon name="ui-warning" size="md" className="mx-auto mb-2 text-(--destructive)" />
            <p className="font-pixel text-[length:var(--typo-heading)] text-(--destructive) mb-2">
              Failed to Load
            </p>
            <p className="text-[10px] text-(--foreground-muted) mb-3">{error}</p>
            <PixelButton
              onClick={handleRefresh}
              variant="pixel"
              className="px-3 py-1.5 font-pixel text-[9px]"
            >
              Retry
            </PixelButton>
          </div>
        )}

        {/* Empty state */}
        {!loading && !error && entityEntries.length === 0 && (
          <div className={cn(pixelSurface, "rounded-none p-6 text-center")}>
            <Icon
              name={activeTabInfo?.icon ?? "ui-folder"}
              size="lg"
              className="mx-auto mb-3 text-(--foreground-muted)/50"
            />
            <p className="font-pixel text-[length:var(--typo-heading)] text-(--foreground-muted)">
              {search
                ? `No ${activeTabInfo?.label.toLowerCase()} match "${search}"`
                : `No ${activeTabInfo?.label.toLowerCase()} found`}
            </p>
            <p className={cn(typo.bodyPixel, "text-(--foreground-muted)/70 mt-2")}>
              {search
                ? "Try a different search term."
                : "This world pack has no entities of this type yet."}
            </p>
          </div>
        )}

        {/* Entity list */}
        {!loading && !error && entityEntries.length > 0 && (
          <div className="space-y-2">
            {/* Count badge */}
            <div className="flex items-center justify-between mb-1">
              <span className="text-[9px] font-pixel text-(--foreground-muted) uppercase">
                {entityEntries.length} {activeTabInfo?.label.toLowerCase()}
                {search && ` matching "${search}"`}
              </span>
            </div>

            {entityEntries.map(([id, value]) => {
              const entity = value as Record<string, unknown>;

              // Inline editor for this entity
              if (editingId === id) {
                return (
                  <EntityEditor
                    key={`edit-${id}`}
                    worldId={worldId}
                    entityType={activeTab}
                    entity={entity}
                    onSave={handleRefresh}
                    onCancel={() => setEditingId(null)}
                  />
                );
              }

              return (
                <EntityCard
                  key={id}
                  entity={entity}
                  entityType={activeTab}
                  isSelected={selectedId === id}
                  onClick={() => setSelectedId((prev) => (prev === id ? null : id))}
                  onEdit={() => setEditingId(id)}
                  onDelete={() => {
                    // Quick delete — set editing and immediately show confirm in editor
                    setEditingId(id);
                  }}
                />
              );
            })}

            {/* Add New button */}
            <button
              onClick={() => {
                // Placeholder: create a blank entity shell for editing
                const newId = `new-${Date.now()}`;
                const blankEntity: Record<string, unknown> = { id: newId, name: "" };
                setEntities((prev) => ({ ...prev, [newId]: blankEntity }));
                setEditingId(newId);
              }}
              className={cn(
                "w-full p-4 rounded-none",
                "border-2 border-dashed border-(--foreground-muted)/30",
                "hover:border-(--primary)/50 hover:bg-(--primary)/5",
                "flex items-center justify-center gap-2",
                "font-pixel text-[9px] text-(--foreground-muted) uppercase tracking-wider",
                "transition-none cursor-pointer"
              )}
            >
              <Icon name="ui-plus" size="xs" />
              Add New {activeTabInfo?.label.slice(0, -1) ?? "Entity"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default WorldBrowser;
