import type { Rulebook } from "@mythxengine/rulebook";

/**
 * Build a `Map<entryId, href>` for the given rulebook so xref-style
 * `[label](entry-id)` links and nav components can resolve to the
 * canonical deep-link URL without re-walking the chapter tree.
 *
 * Memoize by passing the same `Rulebook` reference; downstream
 * components hold the map for their entire render.
 */
export function buildEntryHrefs(rulebook: Rulebook): Map<string, string> {
  const map = new Map<string, string>();
  for (const chapter of rulebook.chapters) {
    for (const section of chapter.sections) {
      for (const entry of section.entries) {
        map.set(entry.id, entryHref(chapter.id, entry.id));
      }
    }
  }
  return map;
}

/**
 * Canonical chapter URL. IDs are encoded defensively — the schema's
 * regex already constrains them to `[a-z0-9.-]`, but routing through
 * `encodeURIComponent` keeps the helper safe if the schema ever
 * widens.
 */
export function chapterHref(chapterId: string): string {
  return `/rulebook/${encodeURIComponent(chapterId)}`;
}

/** Canonical entry deep-link. */
export function entryHref(chapterId: string, entryId: string): string {
  return `/rulebook/${encodeURIComponent(chapterId)}/${encodeURIComponent(entryId)}`;
}
