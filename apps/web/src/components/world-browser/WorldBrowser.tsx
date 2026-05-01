"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Icon } from "@mythxengine/mythx-theme";
import { PixelButton, PixelSpinner } from "@mythxengine/mythx-theme/motion";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface, typo } from "@/lib/styles";
import { SourcebookPage } from "./SourcebookPage";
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

// ─── Entity page renderer ──────────────────────────────────────────────────────

interface StatEntry {
  label: string;
  value: string | number;
}

function buildStatEntries(entity: Record<string, unknown>, entityType: string): StatEntry[] {
  const SKIP_FIELDS = new Set(["id", "name", "description", "tagline", "briefDescription"]);
  const entries: StatEntry[] = [];

  // Type-specific priority fields first
  const priorityFields: Record<string, string[]> = {
    archetypes: ["playstyle", "hp", "mp", "speed", "primaryStat"],
    monsters: ["threatLevel", "hp", "ac", "speed", "cr"],
    npcs: ["attitude", "personality", "role", "faction"],
    locations: ["type", "region", "danger", "climate"],
    items: ["kind", "rarity", "damage", "effect"],
    encounters: ["type", "difficulty", "participants", "reward"],
    conditions: ["effect", "duration", "stackable"],
    factions: ["alignment", "influence", "goals"],
    situations: ["trigger", "outcome", "participants"],
    arcs: ["theme", "phases", "resolution"],
  };

  const priority = priorityFields[entityType] ?? [];

  for (const key of priority) {
    if (key in entity && !SKIP_FIELDS.has(key)) {
      const val = entity[key];
      if (val !== null && val !== undefined && val !== "") {
        const display = Array.isArray(val)
          ? (val as unknown[]).join(", ")
          : typeof val === "object"
            ? JSON.stringify(val)
            : String(val);
        entries.push({ label: key.replace(/([A-Z])/g, " $1").trim(), value: display });
      }
    }
  }

  // Remaining fields not already shown
  const shown = new Set(priority);
  for (const [key, val] of Object.entries(entity)) {
    if (SKIP_FIELDS.has(key) || shown.has(key)) continue;
    if (val === null || val === undefined || val === "") continue;
    const display = Array.isArray(val)
      ? (val as unknown[]).join(", ")
      : typeof val === "object"
        ? JSON.stringify(val)
        : String(val);
    entries.push({ label: key.replace(/([A-Z])/g, " $1").trim(), value: display });
  }

  return entries;
}

function EntityPage({
  entity,
  entityType,
}: {
  entity: Record<string, unknown>;
  entityType: string;
}) {
  const name = (entity.name as string) ?? (entity.id as string) ?? "Unknown";
  const description =
    (entity.description as string) ??
    (entity.tagline as string) ??
    (entity.briefDescription as string) ??
    "";

  const statEntries = buildStatEntries(entity, entityType);

  return (
    <SourcebookPage>
      {/* Title */}
      <h2
        className={cn(
          "font-pixel text-[length:var(--typo-title)] text-(--accent) uppercase tracking-widest",
          "pb-2 mb-4 border-b-2 border-(--accent)/40"
        )}
      >
        {name}
      </h2>

      {/* Description */}
      {description && <SourcebookPage.DropCap>{description}</SourcebookPage.DropCap>}

      {/* Stat block */}
      {statEntries.length > 0 && <SourcebookPage.StatBlock title="Details" entries={statEntries} />}
    </SourcebookPage>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────

/**
 * WorldBrowser — Sourcebook-style world browser with TOC sidebar and page navigation.
 *
 * Layout:
 *   Left: TOC sidebar — chapters (entity types) + entries (entity names)
 *   Right: Sourcebook page render of the selected entity
 *
 * Features:
 *   - Chapter/entry navigation via sidebar
 *   - Prev/Next page navigation within a chapter
 *   - Search filters entry list across all entity text
 *   - Edit/delete/add via existing CRUD API
 */
export function WorldBrowser({ worldId, worldName: _worldName }: WorldBrowserProps) {
  const [activeType, setActiveType] = useState<EntityType>("archetypes");
  const [entities, setEntities] = useState<Record<string, unknown>>({});
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tocCollapsed, setTocCollapsed] = useState(false);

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
    fetchEntities(activeType);
  }, [activeType, fetchEntities]);

  const handleRefresh = useCallback(() => {
    setEditingId(null);
    setSelectedId(null);
    fetchEntities(activeType);
  }, [activeType, fetchEntities]);

  // All entity entries (unfiltered) — needed for prev/next navigation
  const allEntityEntries = useMemo(() => Object.entries(entities), [entities]);

  // Filtered entries for TOC list and navigation
  const filteredEntries = useMemo(
    () =>
      allEntityEntries.filter(([, value]) => {
        if (!search) return true;
        const entity = value as Record<string, unknown>;
        const q = search.toLowerCase();
        return Object.values(entity).some((v) => {
          if (typeof v === "string") return v.toLowerCase().includes(q);
          if (typeof v === "number") return String(v).includes(q);
          return false;
        });
      }),
    [allEntityEntries, search]
  );

  const activeTypeInfo = ENTITY_TYPES.find((t) => t.key === activeType);

  // Selected entity (use filtered list for navigation, but allow any selected ID)
  const selectedEntity = selectedId
    ? (entities[selectedId] as Record<string, unknown> | undefined)
    : null;

  const selectedIndex = filteredEntries.findIndex(([id]) => id === selectedId);

  const handlePrev = useCallback(() => {
    if (selectedIndex <= 0) return;
    setSelectedId(filteredEntries[selectedIndex - 1][0]);
    setEditingId(null);
  }, [selectedIndex, filteredEntries]);

  const handleNext = useCallback(() => {
    if (selectedIndex >= filteredEntries.length - 1) return;
    setSelectedId(filteredEntries[selectedIndex + 1][0]);
    setEditingId(null);
  }, [selectedIndex, filteredEntries]);

  // Auto-select first entry when type changes and entries load
  useEffect(() => {
    if (!loading && filteredEntries.length > 0 && !selectedId) {
      setSelectedId(filteredEntries[0][0]);
    }
  }, [loading, filteredEntries, selectedId]);

  const handleAddNew = useCallback(() => {
    const newId = `new-${Date.now()}`;
    const blankEntity: Record<string, unknown> = { id: newId, name: "" };
    setEntities((prev) => ({ ...prev, [newId]: blankEntity }));
    setSelectedId(newId);
    setEditingId(newId);
  }, []);

  return (
    <div className="flex h-full min-h-0 gap-0" style={{ height: "600px" }}>
      {/* ── TOC Sidebar ─────────────────────────────────────────────────────── */}
      <aside
        className={cn(
          "flex flex-col border-r-2 border-(--foreground-muted)/20 bg-(--surface) transition-none",
          tocCollapsed ? "w-10" : "w-56 flex-shrink-0"
        )}
      >
        {/* Sidebar toggle */}
        <button
          onClick={() => setTocCollapsed((v) => !v)}
          className={cn(
            "flex items-center justify-center p-2 border-b-2 border-(--foreground-muted)/20",
            "hover:bg-(--primary)/10 transition-none",
            tocCollapsed ? "h-10" : "h-10"
          )}
          title={tocCollapsed ? "Expand table of contents" : "Collapse table of contents"}
        >
          <Icon
            name={tocCollapsed ? "ui-chevron-right" : "ui-chevron-left"}
            size="xs"
            className="text-(--foreground-muted)"
          />
        </button>

        {!tocCollapsed && (
          <>
            {/* Search */}
            <div className="p-2 border-b border-(--foreground-muted)/20">
              <div className="relative">
                <Icon
                  name="ui-search"
                  size="xs"
                  className="absolute left-1.5 top-1/2 -translate-y-1/2 text-(--foreground-muted)"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className={cn(
                    "bg-(--surface) border border-(--foreground-muted)/30 rounded-none",
                    "w-full pl-5 pr-5 py-1",
                    "font-pixel text-[9px] text-(--foreground)",
                    "focus:outline-none focus:border-(--primary)/50",
                    "placeholder:text-(--foreground-muted)/50"
                  )}
                />
                {search && (
                  <button
                    onClick={() => setSearch("")}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2"
                  >
                    <Icon name="ui-x" size="xs" className="text-(--foreground-muted)" />
                  </button>
                )}
              </div>
            </div>

            {/* Chapter + entry list */}
            <nav className="flex-1 overflow-y-auto">
              {ENTITY_TYPES.map((typeInfo) => {
                const isActiveChapter = typeInfo.key === activeType;
                return (
                  <div key={typeInfo.key}>
                    {/* Chapter heading */}
                    <button
                      onClick={() => setActiveType(typeInfo.key)}
                      className={cn(
                        "w-full flex items-center gap-1.5 px-2 py-2",
                        "font-pixel text-[9px] uppercase tracking-wider text-left",
                        "border-b border-(--foreground-muted)/10 transition-none",
                        isActiveChapter
                          ? "bg-(--primary)/10 text-(--primary) border-b-0"
                          : "text-(--foreground-muted) hover:bg-(--primary)/5 hover:text-(--foreground)"
                      )}
                    >
                      <Icon name={typeInfo.icon} size="xs" className="flex-shrink-0" />
                      <span className="truncate">{typeInfo.label}</span>
                    </button>

                    {/* Entries for active chapter */}
                    {isActiveChapter && (
                      <div className="bg-(--surface)">
                        {loading && (
                          <div className="flex justify-center py-3">
                            <PixelSpinner className="w-4 h-4 text-(--primary)" />
                          </div>
                        )}

                        {!loading && filteredEntries.length === 0 && (
                          <p className="px-3 py-2 font-pixel text-[8px] text-(--foreground-muted)/60 italic">
                            {search ? "No matches" : "Empty"}
                          </p>
                        )}

                        {!loading &&
                          filteredEntries.map(([id, value]) => {
                            const entity = value as Record<string, unknown>;
                            const name = (entity.name as string) ?? (entity.id as string) ?? id;
                            const isSelected = selectedId === id;
                            return (
                              <button
                                key={id}
                                onClick={() => {
                                  setSelectedId(id);
                                  setEditingId(null);
                                }}
                                className={cn(
                                  "w-full text-left px-3 py-1.5",
                                  "font-pixel text-[8px] truncate transition-none",
                                  "border-b border-(--foreground-muted)/10",
                                  isSelected
                                    ? "bg-(--primary)/20 text-(--primary)"
                                    : "text-(--foreground-muted) hover:bg-(--primary)/5 hover:text-(--foreground)"
                                )}
                              >
                                {name}
                              </button>
                            );
                          })}

                        {/* Add new entry */}
                        {!loading && (
                          <button
                            onClick={handleAddNew}
                            className={cn(
                              "w-full flex items-center gap-1.5 px-3 py-1.5",
                              "font-pixel text-[8px] text-(--foreground-muted)/60",
                              "hover:text-(--primary) hover:bg-(--primary)/5 transition-none",
                              "border-b border-(--foreground-muted)/10"
                            )}
                          >
                            <Icon name="ui-plus" size="xs" />
                            <span>Add new</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </>
        )}
      </aside>

      {/* ── Main content area ───────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Nav bar: prev / entity count / next + edit/delete actions */}
        <div
          className={cn(
            "flex items-center justify-between px-3 py-1.5",
            "border-b-2 border-(--foreground-muted)/20 bg-(--surface)"
          )}
        >
          {/* Prev / page indicator / next */}
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrev}
              disabled={selectedIndex <= 0}
              className={cn(
                "p-1 rounded-none transition-none",
                selectedIndex <= 0 ? "opacity-30 cursor-not-allowed" : "hover:bg-(--primary)/10"
              )}
            >
              <Icon name="ui-chevron-left" size="xs" className="text-(--foreground-muted)" />
            </button>

            <span className="font-pixel text-[9px] text-(--foreground-muted) tabular-nums">
              {filteredEntries.length > 0
                ? `${Math.max(0, selectedIndex) + 1} / ${filteredEntries.length}`
                : "0 / 0"}
            </span>

            <button
              onClick={handleNext}
              disabled={selectedIndex >= filteredEntries.length - 1}
              className={cn(
                "p-1 rounded-none transition-none",
                selectedIndex >= filteredEntries.length - 1
                  ? "opacity-30 cursor-not-allowed"
                  : "hover:bg-(--primary)/10"
              )}
            >
              <Icon name="ui-chevron-right" size="xs" className="text-(--foreground-muted)" />
            </button>
          </div>

          {/* Chapter label */}
          <span className={cn(typo.label, "text-(--foreground-muted)/60 hidden sm:block")}>
            {activeTypeInfo?.label}
          </span>

          {/* Edit / delete actions (visible when entity is selected and not editing) */}
          {selectedId && !editingId && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setEditingId(selectedId)}
                className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10 rounded-none"
                title="Edit"
              >
                <Icon name="ui-pen" size="xs" />
                <span className="hidden sm:inline">Edit</span>
              </button>
              <button
                onClick={() => setEditingId(selectedId)}
                className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--destructive)/70 hover:text-(--destructive) hover:bg-(--destructive)/10 rounded-none"
                title="Delete"
              >
                <Icon name="ui-x" size="xs" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </div>
          )}

          {/* Placeholder when no entity selected */}
          {!selectedId && <div />}
        </div>

        {/* Page content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center h-full gap-3">
              <PixelSpinner className="w-6 h-6 text-(--primary)" />
              <p className={cn(typo.bodyPixel, "text-(--foreground-muted)")}>
                Loading {activeTypeInfo?.label.toLowerCase()}...
              </p>
            </div>
          )}

          {/* Error */}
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

          {/* Inline editor */}
          {!loading && !error && editingId && selectedEntity && (
            <EntityEditor
              worldId={worldId}
              entityType={activeType}
              entity={selectedEntity}
              onSave={handleRefresh}
              onCancel={() => setEditingId(null)}
            />
          )}

          {/* Sourcebook page */}
          {!loading && !error && !editingId && selectedEntity && (
            <EntityPage entity={selectedEntity} entityType={activeType} />
          )}

          {/* Empty state */}
          {!loading && !error && !editingId && !selectedEntity && filteredEntries.length === 0 && (
            <div
              className={cn(
                pixelSurface,
                "rounded-none p-8 text-center h-full flex flex-col items-center justify-center"
              )}
            >
              <Icon
                name={activeTypeInfo?.icon ?? "ui-folder"}
                size="lg"
                className="mx-auto mb-3 text-(--foreground-muted)/40"
              />
              <p className={cn(typo.heading, "text-(--foreground-muted) mb-2")}>
                {search
                  ? `No ${activeTypeInfo?.label.toLowerCase()} match "${search}"`
                  : `No ${activeTypeInfo?.label.toLowerCase()} yet`}
              </p>
              {!search && (
                <PixelButton
                  onClick={handleAddNew}
                  variant="pixel"
                  className="mt-4 px-3 py-1.5 font-pixel text-[9px]"
                >
                  <Icon name="ui-plus" size="xs" className="mr-1" />
                  Add First {activeTypeInfo?.label.slice(0, -1) ?? "Entity"}
                </PixelButton>
              )}
            </div>
          )}

          {/* No-selection placeholder (entries exist but none selected yet) */}
          {!loading && !error && !editingId && !selectedEntity && filteredEntries.length > 0 && (
            <div className="flex flex-col items-center justify-center h-full">
              <p className={cn(typo.bodyPixel, "text-(--foreground-muted)/60")}>
                Select an entry from the table of contents.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default WorldBrowser;
