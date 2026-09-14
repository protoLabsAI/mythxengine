# Accepted world image selection

`@mythxengine/worlds` exports the pure `resolveWorldImage` and
`resolveWorldImages` helpers. They combine a scoped list of world-media entries
with compiled image references without mutating either source.

For each requested role, the latest accepted manifest entry takes precedence
over the bundled reference. `pending: true` entries are always excluded, even
when no accepted or bundled art exists. Commit order in the manifest breaks ties
between accepted entries for the same role; provider timestamps and seeds do not
establish which image is current.

If the requested role is absent from both sources, fallback is:

| Requested role                    | Fallback order            |
| --------------------------------- | ------------------------- |
| Scene                             | scene → banner → portrait |
| Icon                              | icon → portrait           |
| Portrait, banner, fullBody, token | exact role only           |

Role preference comes before fallback source preference: an accepted banner does
not replace an existing scene image. A pending scene also does not hide a valid
banner fallback. Unrelated or untagged media never become accidental fallback art.
`resolveWorldImages` hydrates each explicit role without copying fallback images
into different role fields. Compiled references are checked against `ImageRefSchema`.

## Readers

- Entity lists hydrate accepted references over compiled image fields; previews
  never enter the normal entity response.
- The archetype endpoint used by character setup follows the same portrait rule,
  including a bundled portrait when no accepted override exists.
- Frame projection and opening scene cards use the shared scene fallback order.
  An accepted replacement refreshes the live frame's image on reload, even when
  `lastFrame` still holds the older URL. `/frame/history` keeps the exact original
  image reference for each beat.
- The persistent location scene, sourcebook, and image modal use the same role
  fallbacks when reading hydrated fields, so a compiled banner cannot hide an
  accepted scene.
- Shared image-tool cache reads and world-pack dialogue startup select the latest
  accepted role. Runtime subject identity and session-only dialogue portraits are
  separate work (#749).

Previews are read explicitly through `WorldMediaManager.getPending` or
`listByEntity(..., { includePending: true })`. Generation/upload preview responses
carry their own immutable asset URL for the preview pane. Normal image resolution
never opts into that selection.

Selection does not remove old files. The [immutable retention contract](./media-storage-concurrency.md)
keeps historical and preview URLs readable independently of the current manifest.

## Verification

`apps/web/src/server/frames/__tests__/accepted-images.test.ts` uses real
SQLite/world media and actual entity/archetype/history handlers. It checks
preview/approval/discard/refetch with and without bundled art, live frame reload
versus preserved history, opening scene agreement, latest accepted runtime cache
reads, role fallback rules, and the location sourcebook's rendered image source.
