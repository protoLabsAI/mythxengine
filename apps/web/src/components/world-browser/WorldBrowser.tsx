"use client";

import { resolveWorldImage } from "@mythxengine/worlds";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLocalStorage } from "@uidotdev/usehooks";
import { Button, Icon } from "@mythxengine/glyphkit";
import { PixelSpinner } from "@mythxengine/glyphkit/motion";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface, typo } from "@/lib/styles";
import { EntityEditor } from "./EntityEditor";
import { EntityImageEditModal } from "./EntityImageEditModal";
import { EntityImageEditProvider } from "./EntityImageEditContext";
import { isImageBearingType } from "./image-bearing-types";
import { EntityRenderErrorBoundary } from "./EntityRenderErrorBoundary";
import { useWorldManifest, type ManifestLookup } from "./useWorldManifest";
import {
  ArchetypePage,
  LocationPage,
  NPCPage,
  MonsterPage,
  ItemPage,
  EncounterPage,
  ConditionPage,
  FactionPage,
  SituationPage,
  ArcPage,
  GenericPage,
} from "./pages";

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

/**
 * Canonical image role per image-bearing type. Mirrors the server-side
 * ENTITY_IMAGE_CONFIG. Used to pull the current image URL out of
 * `selectedEntity.images?.<role>?.url` for the edit modal's "Current"
 * pane. Non-image-bearing types (encounters/conditions/situations/arcs)
 * have no entry — gating happens via isImageBearingType before lookup.
 */
const IMAGE_ROLE_BY_TYPE: Partial<Record<EntityType, "portrait" | "scene" | "icon" | "banner">> = {
  archetypes: "portrait",
  npcs: "portrait",
  monsters: "portrait",
  locations: "scene",
  items: "icon",
  factions: "banner",
};

interface EntityWithImages {
  images?: Partial<Record<"portrait" | "scene" | "icon" | "banner", { url?: string }>>;
}

export interface WorldBrowserProps {
  worldId: string;
  worldName: string;
}

/**
 * Route an entity to its type-specific Sourcebook renderer. The 6 main
 * types (archetype, location, npc, monster, item, encounter) have hand-
 * crafted pages; the remaining 4 use GenericPage until specialized
 * versions land (audit task #9).
 *
 * `lookup` and `onNavigate` are forwarded so pages that render
 * cross-entity references (LocationPage's encounters/connections,
 * NPCPage's relationships/locations) can produce clickable links via
 * the EntityLink component. Pages that don't yet wire those props just
 * ignore them.
 */
function EntityPage({
  entity,
  entityType,
  lookup,
  onNavigate,
}: {
  entity: Record<string, unknown>;
  entityType: EntityType;
  lookup?: ManifestLookup["lookup"];
  onNavigate?: (target: { type: EntityType; id: string }) => void;
}) {
  // All pages now receive `lookup` + `onNavigate` so cross-entity
  // refs render as live links instead of bare `npc:tobias-grease`
  // strings. Pages that don't have ref-bearing fields ignore the
  // props — passing them uniformly is cheaper than feature-flagging
  // each call site.
  const linkProps = { lookup, onNavigate };
  switch (entityType) {
    case "archetypes":
      return <ArchetypePage entity={entity} {...linkProps} />;
    case "locations":
      return <LocationPage entity={entity} {...linkProps} />;
    case "npcs":
      return <NPCPage entity={entity} {...linkProps} />;
    case "monsters":
      return <MonsterPage entity={entity} {...linkProps} />;
    case "items":
      return <ItemPage entity={entity} {...linkProps} />;
    case "encounters":
      return <EncounterPage entity={entity} {...linkProps} />;
    case "conditions":
      return <ConditionPage entity={entity} {...linkProps} />;
    case "factions":
      return <FactionPage entity={entity} {...linkProps} />;
    case "situations":
      return <SituationPage entity={entity} {...linkProps} />;
    case "arcs":
      return <ArcPage entity={entity} {...linkProps} />;
    default:
      return <GenericPage entity={entity} entityType={entityType} />;
  }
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
 *   - Edit (modal) / Delete / Add via the entity CRUD API
 */
export function WorldBrowser({ worldId, worldName: _worldName }: WorldBrowserProps) {
  const [activeType, setActiveType] = useState<EntityType>("archetypes");
  const [entities, setEntities] = useState<Record<string, unknown>>({});
  /**
   * The type the `entities` bucket was fetched FOR. Used to suppress
   * stale renders during a tab switch — when activeType flips ahead
   * of the new fetch resolving, `entities` still holds the previous
   * type's bucket. Rendering the old entity through the new type's
   * page (eg. an archetype's `features: [{id,name,description}]`
   * through LocationPage's string-features renderer) would crash with
   * "Objects are not valid as a React child". Set this in lockstep
   * with setEntities — see fetchEntities below.
   */
  const [entitiesType, setEntitiesType] = useState<EntityType | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tocCollapsed, setTocCollapsed] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // Image edit modal — open state lives at the WorldBrowser level so the
  // dialog mounts once near the root rather than per-entity-row.
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Guards Add-new and Delete-confirm against double-submission. A second
  // click while the in-flight request is unresolved is a no-op until the
  // first request settles (success-or-error in finally).
  const [actionPending, setActionPending] = useState(false);
  // Inbound references blocking a delete (server returned 409). When set,
  // the delete confirm switches to a "force?" prompt that retries with
  // ?force=true, leaving dangling refs the user accepts responsibility for.
  const [deleteBlockedRefs, setDeleteBlockedRefs] = useState<
    { refType: string; refId: string; paths: string[] }[] | null
  >(null);
  // Editor dirty-state lifted from EntityEditor via onDirtyChange.
  // Drives the confirm-on-navigation UX so TOC clicks / prev-next /
  // chapter switches don't silently discard unsaved edits.
  const [editorIsDirty, setEditorIsDirty] = useState(false);
  // Pending navigation queued behind a "discard?" confirm. When set,
  // the action bar shows a confirm strip; running it clears the editor
  // and applies the deferred change.
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);

  // Read-only / Edit toggle. Lives in localStorage scoped to the
  // worldId so each world has its own lock state. Default = true:
  // open a world locked, force the user to explicitly toggle into
  // edit mode before any CRUD affordance appears. Prevents
  // accidental mutations when the user just wants to read.
  const [readOnly, setReadOnly] = useLocalStorage<boolean>(
    `world-browser:read-only:${worldId}`,
    true
  );

  // Locking mid-edit is destructive — discard the editor draft,
  // any pending delete confirm, and any deferred navigation
  // (otherwise the dirty-confirm banner can fire after the user
  // already locked the world). Wrapped in a callback so the toggle
  // button can call it without recreating each render.
  const enterReadOnly = useCallback(() => {
    setReadOnly(true);
    setEditingId(null);
    setEditorIsDirty(false);
    setPendingDeleteId(null);
    setDeleteBlockedRefs(null);
    setImageModalOpen(false);
    setPendingNavigation(null);
  }, [setReadOnly]);

  // Wrap a navigation action so it's gated by the dirty-confirm prompt.
  // Pass a stable function (or one that captures the right state) — the
  // ref pattern keeps the confirm prompt interactive while the original
  // closure executes once the user confirms.
  const requestNavigation = useCallback(
    (action: () => void) => {
      if (editorIsDirty && editingId !== null) {
        setPendingNavigation(() => action);
      } else {
        action();
      }
    },
    [editorIsDirty, editingId]
  );

  const confirmDiscardAndNavigate = useCallback(() => {
    const action = pendingNavigation;
    setPendingNavigation(null);
    setEditingId(null);
    setEditorIsDirty(false);
    action?.();
  }, [pendingNavigation]);

  const cancelDiscard = useCallback(() => {
    setPendingNavigation(null);
  }, []);

  // World-wide id index for cross-entity link resolution. Loaded once
  // per world; refresh after any CRUD mutation that adds/removes entities
  // so freshly-created entities become linkable immediately.
  const { lookup: manifestLookup, refresh: refreshManifest } = useWorldManifest(worldId);

  // Pending cross-entity navigation. When EntityLink fires onNavigate to
  // a different type, we set activeType — but the useEffect that watches
  // activeType resets selectedId to null and re-fetches the new bucket.
  // Setting selectedId synchronously gets overwritten. Instead we stash
  // the target in a ref and let the useEffect apply it after the bucket
  // change settles.
  const pendingNavigationRef = useRef<{ type: EntityType; id: string } | null>(null);

  // Cross-entity navigation: jump to a referenced entity in another type
  // bucket. Resets editor + delete state — the user is leaving the
  // current entity, so any in-flight UI on it should clear.
  const handleNavigateRef = useCallback(
    (target: { type: EntityType; id: string }) => {
      if (target.type === activeType) {
        // Same bucket — direct selection, no useEffect race.
        setSelectedId(target.id);
        setEditingId(null);
        setPendingDeleteId(null);
        setDeleteBlockedRefs(null);
        return;
      }
      // Cross-bucket — record intent so the activeType useEffect can
      // restore the selection after it resets state.
      pendingNavigationRef.current = target;
      setActiveType(target.type);
      setEditingId(null);
      setPendingDeleteId(null);
      setDeleteBlockedRefs(null);
    },
    [activeType]
  );

  // ─── Global search across all entity types ────────────────────────────────
  // Toggle is off by default — preserves per-chapter search behavior.
  const [globalSearch, setGlobalSearch] = useState(false);
  // All-types entity cache for global search. Lazy-loaded on first
  // toggle-on for THIS world. The hydration key (worldId) prevents a
  // partial fetch from being mistaken for "hydrated" and a stale cache
  // from leaking across worldId changes.
  const [allEntities, setAllEntities] = useState<Record<EntityType, Record<string, unknown>>>(
    {} as Record<EntityType, Record<string, unknown>>
  );
  const [globalLoading, setGlobalLoading] = useState(false);
  const [allEntitiesWorldId, setAllEntitiesWorldId] = useState<string | null>(null);

  // Fetch every type's bucket in parallel. Sub-second on a typical pack;
  // server-side batched endpoint can come later if needed. Only marks
  // the cache "hydrated" when ALL buckets fetched cleanly, so a partial
  // failure leaves room for retry.
  const fetchAllTypes = useCallback(async () => {
    setGlobalLoading(true);
    let allOk = true;
    try {
      const results = await Promise.all(
        ENTITY_TYPES.map(async (info) => {
          try {
            const res = await fetch(`/api/worlds/${worldId}/entities?type=${info.key}`);
            if (!res.ok) {
              allOk = false;
              return [info.key, {}] as const;
            }
            const data = await res.json();
            return [info.key, (data.entities as Record<string, unknown>) ?? {}] as const;
          } catch {
            allOk = false;
            return [info.key, {}] as const;
          }
        })
      );
      const next = {} as Record<EntityType, Record<string, unknown>>;
      for (const [key, entities] of results) {
        next[key] = entities;
      }
      setAllEntities(next);
      setAllEntitiesWorldId(allOk ? worldId : null);
    } finally {
      setGlobalLoading(false);
    }
  }, [worldId]);

  // Ref-mirror of allEntitiesWorldId so fetchEntities can read the
  // current hydration state without taking it as a dep — adding it to
  // deps would re-create fetchEntities on hydration and cascade through
  // the activeType useEffect, re-fetching + clobbering selection.
  const allEntitiesWorldIdRef = useRef<string | null>(null);
  useEffect(() => {
    allEntitiesWorldIdRef.current = allEntitiesWorldId;
  }, [allEntitiesWorldId]);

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
        const bucket = (data.entities as Record<string, unknown>) ?? {};
        setEntities(bucket);
        // Tag the bucket with the type it was fetched for. The
        // selectedEntity render gate uses this to drop stale
        // cross-type renders during a tab switch.
        setEntitiesType(type);
        // Mirror the freshly-fetched bucket into the cross-type cache so
        // the save → handleRefresh → fetchEntities path keeps global
        // search results current after a rename or content edit. Skipped
        // when the cache is hydrated for a different world (lazy refetch
        // will repopulate on next toggle-on).
        if (allEntitiesWorldIdRef.current === worldId) {
          setAllEntities((prev) => ({ ...prev, [type]: bucket }));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load entities");
        setEntities({});
        setEntitiesType(null);
      } finally {
        setLoading(false);
      }
    },
    [worldId]
  );

  useEffect(() => {
    // If handleNavigateRef just triggered a cross-bucket jump, restore
    // the target id INSTEAD of clearing — otherwise the user clicks a
    // link, the bucket flips, and they land on nothing.
    const pending = pendingNavigationRef.current;
    if (pending && pending.type === activeType) {
      setSelectedId(pending.id);
      pendingNavigationRef.current = null;
    } else {
      setSelectedId(null);
    }
    setEditingId(null);
    setSearch("");
    setActionError(null);
    setPendingDeleteId(null);
    fetchEntities(activeType);
  }, [activeType, fetchEntities]);

  const handleRefresh = useCallback(() => {
    setEditingId(null);
    setSelectedId(null);
    setActionError(null);
    setPendingDeleteId(null);
    // The editor is gone — any deferred-navigation callback referenced
    // it; let it go too so the confirm strip doesn't linger pointing
    // at stale state.
    setPendingNavigation(null);
    setEditorIsDirty(false);
    fetchEntities(activeType);
  }, [activeType, fetchEntities]);

  // All entity entries (unfiltered) — needed for prev/next navigation
  const allEntityEntries = useMemo(() => Object.entries(entities), [entities]);

  // Deep recursive walk — global search needs to match across nested
  // fields (locations.connections, npcs.disposition.toward, etc.) that
  // a shallow Object.values would miss. Capped depth (8) to avoid
  // pathological cycles in malformed data; lowercases the query once.
  const matchesQuery = useCallback((value: unknown, q: string, depth = 0): boolean => {
    if (depth > 8 || value == null) return false;
    if (typeof value === "string") return value.toLowerCase().includes(q);
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value).toLowerCase().includes(q);
    }
    if (Array.isArray(value)) return value.some((v) => matchesQuery(v, q, depth + 1));
    if (typeof value === "object") {
      return Object.values(value as Record<string, unknown>).some((v) =>
        matchesQuery(v, q, depth + 1)
      );
    }
    return false;
  }, []);

  // Filtered entries for TOC list and navigation (per-chapter search)
  const filteredEntries = useMemo(
    () =>
      allEntityEntries.filter(([, value]) => {
        if (!search) return true;
        return matchesQuery(value, search.toLowerCase());
      }),
    [allEntityEntries, search, matchesQuery]
  );

  // Lazy-hydrate the cross-type cache the first time global search is
  // toggled on for a given world. Re-fetches when the user switches to
  // a different worldId so we don't show stale matches from a prior world.
  useEffect(() => {
    if (globalSearch && allEntitiesWorldId !== worldId && !globalLoading) {
      void fetchAllTypes();
    }
  }, [globalSearch, worldId, allEntitiesWorldId, globalLoading, fetchAllTypes]);

  // True only once fetchAllTypes succeeded for THIS worldId. Gates the
  // global-results render so a worldId switch (or a partial prefetch
  // that left allEntitiesWorldId null) doesn't briefly surface stale
  // matches from the previous world.
  const globalSearchReady = allEntitiesWorldId === worldId;

  // Global search results grouped by entity type. Mirror the matchesQuery
  // walk over every bucket; an empty query short-circuits to nothing so
  // we don't render the whole world as "results".
  const globalResults = useMemo(() => {
    if (!globalSearch || !search || !globalSearchReady)
      return [] as { type: EntityType; id: string; entity: Record<string, unknown> }[];
    const q = search.toLowerCase();
    const out: { type: EntityType; id: string; entity: Record<string, unknown> }[] = [];
    for (const info of ENTITY_TYPES) {
      const bucket = allEntities[info.key] ?? {};
      for (const [id, value] of Object.entries(bucket)) {
        if (matchesQuery(value, q)) {
          out.push({ type: info.key, id, entity: value as Record<string, unknown> });
        }
      }
    }
    return out;
  }, [globalSearch, search, globalSearchReady, allEntities, matchesQuery]);

  const activeTypeInfo = ENTITY_TYPES.find((t) => t.key === activeType);

  // Only resolve selectedEntity when the entities bucket matches the
  // currently active type. Without this gate, switching tabs (e.g.
  // Classes → Locations) renders the previously-selected entity
  // through the new type's page during the brief window between the
  // activeType update and the new fetch resolving — eg. an archetype's
  // `features: [{id,name,description}]` flowing through LocationPage's
  // string-features renderer crashes with "Objects are not valid as a
  // React child". Returning null here defers the page render to the
  // first useEffect tick that lines bucket and type up.
  const selectedEntity =
    selectedId && entitiesType === activeType
      ? (entities[selectedId] as Record<string, unknown> | undefined)
      : null;

  const selectedIndex = filteredEntries.findIndex(([id]) => id === selectedId);

  const handlePrev = useCallback(() => {
    if (selectedIndex <= 0) return;
    requestNavigation(() => {
      setSelectedId(filteredEntries[selectedIndex - 1][0]);
      setEditingId(null);
      setPendingDeleteId(null);
    });
  }, [selectedIndex, filteredEntries, requestNavigation]);

  const handleNext = useCallback(() => {
    if (selectedIndex >= filteredEntries.length - 1) return;
    requestNavigation(() => {
      setSelectedId(filteredEntries[selectedIndex + 1][0]);
      setEditingId(null);
      setPendingDeleteId(null);
    });
  }, [selectedIndex, filteredEntries, requestNavigation]);

  // Auto-select first entry when type changes and entries load
  useEffect(() => {
    if (!loading && filteredEntries.length > 0 && !selectedId) {
      setSelectedId(filteredEntries[0][0]);
    }
  }, [loading, filteredEntries, selectedId]);

  /**
   * Create a stub entity on the server, then open the editor on the
   * server-assigned id. The server slugifies an empty name to a UUID,
   * which is fine — the user fills in the real name in the editor and
   * saves a PATCH. (Renaming after the slug is set is a separate flow.)
   */
  const handleAddNew = useCallback(async () => {
    if (actionPending) return;
    setActionPending(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entities/create?type=${activeType}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as Record<string, string>).error ?? "Create failed");
      }
      const created = (await res.json()) as Record<string, unknown>;
      const newId = created.id as string;
      setEntities((prev) => ({ ...prev, [newId]: created }));
      // Mirror the add into the cross-type cache so global-search picks
      // it up immediately. Skip when the cache is hydrated for a different
      // world (lazy refetch will repopulate on next toggle-on).
      if (allEntitiesWorldId === worldId) {
        setAllEntities((prev) => ({
          ...prev,
          [activeType]: { ...(prev[activeType] ?? {}), [newId]: created },
        }));
      }
      setSelectedId(newId);
      setEditingId(newId);
      // New entity exists — invalidate the manifest so cross-entity
      // links can resolve to it from other pages.
      void refreshManifest();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setActionPending(false);
    }
  }, [worldId, activeType, actionPending, refreshManifest, allEntitiesWorldId]);

  /**
   * Confirm-then-delete. First click arms `pendingDeleteId`; second click
   * (the inline confirm) issues DELETE and refreshes. Selection moves to
   * the next sibling on success so the user keeps context.
   */
  const handleDeleteRequest = useCallback((id: string) => {
    setPendingDeleteId(id);
    setDeleteBlockedRefs(null);
    setActionError(null);
  }, []);

  const handleDeleteCancel = useCallback(() => {
    setPendingDeleteId(null);
    setDeleteBlockedRefs(null);
  }, []);

  const performDelete = useCallback(
    async (idToDelete: string, force: boolean) => {
      if (actionPending) return;
      setActionPending(true);
      setActionError(null);
      try {
        const url = `/api/worlds/${worldId}/entities/${encodeURIComponent(idToDelete)}?type=${activeType}${force ? "&force=true" : ""}`;
        const res = await fetch(url, { method: "DELETE" });

        if (res.status === 409) {
          // Inbound references — surface them so the user can decide.
          const data = (await res.json().catch(() => ({}))) as {
            refs?: { refType: string; refId: string; paths: string[] }[];
          };
          setDeleteBlockedRefs(data.refs ?? []);
          return;
        }

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as Record<string, string>).error ?? "Delete failed");
        }

        // Pick a sensible next selection so the user doesn't lose context.
        const idx = filteredEntries.findIndex(([id]) => id === idToDelete);
        const nextEntry = filteredEntries[idx + 1] ?? filteredEntries[idx - 1];
        const nextId = nextEntry?.[0] ?? null;
        setEntities((prev) => {
          const copy = { ...prev };
          delete copy[idToDelete];
          return copy;
        });
        if (allEntitiesWorldId === worldId) {
          setAllEntities((prev) => {
            const bucket = { ...(prev[activeType] ?? {}) };
            delete bucket[idToDelete];
            return { ...prev, [activeType]: bucket };
          });
        }
        setPendingDeleteId(null);
        setDeleteBlockedRefs(null);
        setEditingId(null);
        setSelectedId(nextId);
        // Entity is gone — invalidate the manifest so any link to it
        // from another page now degrades to plain text.
        void refreshManifest();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Delete failed");
      } finally {
        setActionPending(false);
      }
    },
    [worldId, activeType, filteredEntries, actionPending, refreshManifest, allEntitiesWorldId]
  );

  const handleDeleteConfirm = useCallback(() => {
    if (!pendingDeleteId) return;
    void performDelete(pendingDeleteId, false);
  }, [pendingDeleteId, performDelete]);

  const handleDeleteForce = useCallback(() => {
    if (!pendingDeleteId) return;
    void performDelete(pendingDeleteId, true);
  }, [pendingDeleteId, performDelete]);

  return (
    <div className="flex h-full min-h-0 gap-0">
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
            <div className="p-2 border-b border-(--foreground-muted)/20 space-y-1">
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
                  placeholder={globalSearch ? "Search all types..." : "Search..."}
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
              <button
                onClick={() => setGlobalSearch((v) => !v)}
                aria-pressed={globalSearch}
                className={cn(
                  "w-full flex items-center justify-between px-1 py-0.5",
                  "font-pixel text-[8px] uppercase tracking-wider transition-none",
                  globalSearch
                    ? "text-(--primary)"
                    : "text-(--foreground-muted)/60 hover:text-(--foreground-muted)"
                )}
                title={
                  globalSearch
                    ? "Currently searching across all entity types"
                    : "Switch to searching across all entity types"
                }
              >
                <span>Search all types</span>
                <Icon name={globalSearch ? "ui-check" : "ui-chevron-right"} size="xs" />
              </button>
            </div>

            {/* Chapter + entry list (or global results when toggled) */}
            <nav className="flex-1 overflow-y-auto">
              {globalSearch && search ? (
                <div>
                  <div
                    className={cn(
                      "px-2 py-1.5 border-b-2 border-(--primary)/30",
                      "font-pixel text-[8px] uppercase tracking-wider text-(--primary)"
                    )}
                  >
                    All-types results
                    {!globalLoading && (
                      <span className="ml-2 opacity-60 tabular-nums">({globalResults.length})</span>
                    )}
                  </div>
                  {(globalLoading || !globalSearchReady) && (
                    <div className="flex justify-center py-3">
                      <PixelSpinner className="w-4 h-4 text-(--primary)" />
                    </div>
                  )}
                  {!globalLoading && globalSearchReady && globalResults.length === 0 && (
                    <p className="px-3 py-2 font-pixel text-[8px] text-(--foreground-muted)/60 italic">
                      No matches across any type
                    </p>
                  )}
                  {!globalLoading &&
                    ENTITY_TYPES.map((typeInfo) => {
                      const group = globalResults.filter((r) => r.type === typeInfo.key);
                      if (group.length === 0) return null;
                      return (
                        <div key={typeInfo.key}>
                          <div
                            className={cn(
                              "flex items-center gap-1.5 px-2 py-1.5",
                              "font-pixel text-[8px] uppercase tracking-wider text-(--foreground-muted)",
                              "border-b border-(--foreground-muted)/10 bg-(--surface)"
                            )}
                          >
                            <Icon name={typeInfo.icon} size="xs" className="flex-shrink-0" />
                            <span className="truncate">{typeInfo.label}</span>
                            <span className="ml-auto opacity-60 tabular-nums">{group.length}</span>
                          </div>
                          {group.map(({ id, entity }) => {
                            const name = (entity.name as string) ?? id;
                            const isSelected = selectedId === id && activeType === typeInfo.key;
                            return (
                              <button
                                key={`${typeInfo.key}:${id}`}
                                onClick={() =>
                                  requestNavigation(() =>
                                    handleNavigateRef({ type: typeInfo.key, id })
                                  )
                                }
                                className={cn(
                                  "w-full text-left px-3 py-1.5",
                                  "font-pixel text-[8px] truncate transition-none",
                                  "border-b border-(--foreground-muted)/10",
                                  isSelected
                                    ? "bg-(--primary)/20 text-(--primary)"
                                    : "text-(--foreground-muted) hover:bg-(--primary)/5 hover:text-(--foreground)"
                                )}
                              >
                                {name || <em>(unnamed)</em>}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                </div>
              ) : null}
              {!(globalSearch && search) &&
                ENTITY_TYPES.map((typeInfo) => {
                  const isActiveChapter = typeInfo.key === activeType;
                  return (
                    <div key={typeInfo.key}>
                      {/* Chapter heading */}
                      <button
                        onClick={() => requestNavigation(() => setActiveType(typeInfo.key))}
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
                                  onClick={() =>
                                    requestNavigation(() => {
                                      setSelectedId(id);
                                      setEditingId(null);
                                      setPendingDeleteId(null);
                                    })
                                  }
                                  className={cn(
                                    "w-full text-left px-3 py-1.5",
                                    "font-pixel text-[8px] truncate transition-none",
                                    "border-b border-(--foreground-muted)/10",
                                    isSelected
                                      ? "bg-(--primary)/20 text-(--primary)"
                                      : "text-(--foreground-muted) hover:bg-(--primary)/5 hover:text-(--foreground)"
                                  )}
                                >
                                  {name || <em>(unnamed)</em>}
                                </button>
                              );
                            })}

                          {/* Add new entry — hidden in read-only mode */}
                          {!loading && !readOnly && (
                            <button
                              onClick={() => requestNavigation(handleAddNew)}
                              disabled={actionPending}
                              className={cn(
                                "w-full flex items-center gap-1.5 px-3 py-1.5",
                                "font-pixel text-[8px] text-(--foreground-muted)/60",
                                "hover:text-(--primary) hover:bg-(--primary)/5 transition-none",
                                "border-b border-(--foreground-muted)/10",
                                "disabled:opacity-50 disabled:cursor-not-allowed"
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

          {/* Right-side controls: lock/edit toggle + (when unlocked
              and an entity is selected) the Image / Edit / Delete
              buttons. Toggle is always visible so the user can see
              and change the current mode at a glance. */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={readOnly ? () => setReadOnly(false) : enterReadOnly}
              className={cn(
                "flex items-center gap-1 px-2 py-1 font-pixel text-[8px] rounded-none",
                readOnly
                  ? "text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10"
                  : "text-(--accent) hover:bg-(--accent)/10"
              )}
              title={
                readOnly ? "Read-only mode. Click to enable editing." : "Edit mode. Click to lock."
              }
              aria-pressed={!readOnly}
            >
              <Icon name={readOnly ? "ui-lock" : "ui-pen"} size="xs" />
              <span className="hidden sm:inline">{readOnly ? "Read-only" : "Editing"}</span>
            </button>

            {/* Edit / delete actions — only when unlocked AND an
                entity is selected. */}
            {!readOnly && selectedId && !editingId && (
              <>
                {pendingDeleteId === selectedId ? (
                  deleteBlockedRefs ? (
                    <>
                      <span
                        className="font-pixel text-[8px] text-(--destructive) px-1"
                        title={deleteBlockedRefs
                          .map((r) => `${r.refType}/${r.refId}: ${r.paths.join(", ")}`)
                          .join("\n")}
                      >
                        {deleteBlockedRefs.length} reference
                        {deleteBlockedRefs.length === 1 ? "" : "s"} — force?
                      </span>
                      <button
                        onClick={handleDeleteForce}
                        disabled={actionPending}
                        className="px-2 py-1 font-pixel text-[8px] text-white bg-(--destructive) hover:opacity-90 rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Delete anyway, leaving dangling references"
                      >
                        Force
                      </button>
                      <button
                        onClick={handleDeleteCancel}
                        disabled={actionPending}
                        className="px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:bg-(--primary)/10 rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="font-pixel text-[8px] text-(--destructive) px-1">
                        Delete &ldquo;{(selectedEntity?.name as string) || selectedId}&rdquo;?
                      </span>
                      <button
                        onClick={handleDeleteConfirm}
                        disabled={actionPending}
                        className="px-2 py-1 font-pixel text-[8px] text-white bg-(--destructive) hover:opacity-90 rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Delete
                      </button>
                      <button
                        onClick={handleDeleteCancel}
                        disabled={actionPending}
                        className="px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:bg-(--primary)/10 rounded-none disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Cancel
                      </button>
                    </>
                  )
                ) : (
                  <>
                    {isImageBearingType(activeType) && (
                      <button
                        onClick={() => setImageModalOpen(true)}
                        className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10 rounded-none"
                        title="Edit image — generate, upload, preview before approving"
                      >
                        <Icon name="ui-upload" size="xs" />
                        <span className="hidden sm:inline">Image</span>
                      </button>
                    )}
                    <button
                      onClick={() => setEditingId(selectedId)}
                      className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:text-(--foreground) hover:bg-(--primary)/10 rounded-none"
                      title="Edit"
                    >
                      <Icon name="ui-pen" size="xs" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                    <button
                      onClick={() => handleDeleteRequest(selectedId)}
                      className="flex items-center gap-1 px-2 py-1 font-pixel text-[8px] text-(--destructive)/70 hover:text-(--destructive) hover:bg-(--destructive)/10 rounded-none"
                      title="Delete"
                    >
                      <Icon name="ui-x" size="xs" />
                      <span className="hidden sm:inline">Delete</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Action error (delete/create failures surface here). Live region
            so screen readers announce the failure immediately rather than
            requiring focus to land on it. */}
        {actionError && (
          <div
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className="px-3 py-1 bg-(--destructive)/10 border-b border-(--destructive)/30"
          >
            <p className="font-pixel text-[9px] text-(--destructive)">{actionError}</p>
          </div>
        )}

        {/* Dirty-state navigation confirm. Triggered when the user clicks
            another TOC entry / chapter / prev-next while the editor has
            unsaved changes. Confirm runs the deferred navigation and
            discards the in-progress edit. */}
        {pendingNavigation && (
          <div
            role="alertdialog"
            aria-live="assertive"
            className="flex items-center gap-3 px-3 py-2 bg-(--warning)/10 border-b border-(--warning)/30"
          >
            <span className="font-pixel text-[9px] text-(--warning) flex-1">
              Unsaved changes — discard and navigate?
            </span>
            <button
              type="button"
              onClick={confirmDiscardAndNavigate}
              className="px-2 py-1 font-pixel text-[8px] text-white bg-(--destructive) hover:opacity-90 rounded-none"
            >
              Discard & go
            </button>
            <button
              type="button"
              onClick={cancelDiscard}
              className="px-2 py-1 font-pixel text-[8px] text-(--foreground-muted) hover:bg-(--primary)/10 rounded-none"
            >
              Stay
            </button>
          </div>
        )}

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
              <Button
                onClick={handleRefresh}
                variant="pixel"
                size="sm"
                className="font-pixel text-[9px]"
              >
                Retry
              </Button>
            </div>
          )}

          {/* Inline editor */}
          {!loading && !error && editingId && selectedEntity && (
            <EntityEditor
              worldId={worldId}
              entityType={activeType}
              entity={selectedEntity}
              onSave={handleRefresh}
              onCancel={() => {
                setEditingId(null);
                setEditorIsDirty(false);
                // Editor closed — any deferred-navigation callback is
                // now stale, drop it so the confirm strip doesn't
                // hang around.
                setPendingNavigation(null);
              }}
              onDirtyChange={setEditorIsDirty}
            />
          )}

          {/* Sourcebook page — wrapped in an error boundary so a single
              malformed entity doesn't take down the whole WorldBrowser
              and so we get the full entity payload + per-field shape
              summary in the console next time something breaks.

              EntityImageEditProvider makes SourcebookPage.ImageSlot
              click-to-edit when the active type has a canonical image
              role: the slot opens the same modal the toolbar Image
              button drives. Provider value is null for non-image-bearing
              types so those pages stay click-static. */}
          {!loading && !error && !editingId && selectedEntity && (
            <EntityRenderErrorBoundary
              entityType={activeType}
              entityId={selectedId ?? undefined}
              entity={selectedEntity}
            >
              <EntityImageEditProvider
                openEditModal={
                  !readOnly && isImageBearingType(activeType) ? () => setImageModalOpen(true) : null
                }
              >
                <EntityPage
                  entity={selectedEntity}
                  entityType={activeType}
                  lookup={manifestLookup}
                  onNavigate={handleNavigateRef}
                />
              </EntityImageEditProvider>
            </EntityRenderErrorBoundary>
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
              {!search && !readOnly && (
                <Button
                  onClick={() => requestNavigation(handleAddNew)}
                  disabled={actionPending}
                  variant="pixel"
                  size="sm"
                  className="mt-4 font-pixel text-[9px]"
                >
                  <Icon name="ui-plus" size="xs" className="mr-1" />
                  Add First {activeTypeInfo?.label.slice(0, -1) ?? "Entity"}
                </Button>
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

      {/* Image edit modal — single instance, opens for the currently
          selected entity. Mounted under the browser root so it overlays
          regardless of which pane has focus. */}
      {selectedId && isImageBearingType(activeType) && (
        <EntityImageEditModal
          open={imageModalOpen}
          onClose={() => setImageModalOpen(false)}
          worldId={worldId}
          entityType={activeType}
          entityId={selectedId}
          entityName={(selectedEntity?.name as string | undefined) ?? selectedId}
          currentImageUrl={(() => {
            const role = IMAGE_ROLE_BY_TYPE[activeType];
            if (!role) return undefined;
            return resolveWorldImage({
              images: (selectedEntity as EntityWithImages | null)?.images,
              role,
            })?.image.url;
          })()}
          onCommit={handleRefresh}
        />
      )}
    </div>
  );
}

export default WorldBrowser;
