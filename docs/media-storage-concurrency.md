# Media storage concurrency

World media (`worlds/<packId>/media`) and session media
(`sessions/<sessionId>/media`) keep their metadata in `manifest.json` and
image bytes in adjacent files. Every mutation holds `withMediaLock` from
before its first file write or manifest read until the manifest commit.
This includes save, replace by role, stage preview, promote, discard, and delete.

The lock key is the media directory's canonical filesystem path. Managers
created separately, relative path aliases, and symlink aliases therefore
coordinate. Different storage roots, worlds, and sessions can proceed independently.
A shared in-process queue avoids contention between local callers. A dedicated
`.manifest-lock.sqlite` in each media directory coordinates across local
processes, including the web app and MCP server, using the existing Node/Bun
SQLite adapter. No dependencies or main database schema changes are required.

The SQLite connection holds `BEGIN IMMEDIATE` until the asynchronous mutation
settles, then closes. Busy acquisition retries yield to the event loop and
fail after 30 seconds without entering the mutation. Closing or killing the
owner releases its OS lock; there are no expiring leases that could let a
second writer enter while a stalled owner resumes. See SQLite's
[transaction semantics](https://www.sqlite.org/lang_transaction.html) and
[file locking](https://www.sqlite.org/lockingv3.html).

## Supported boundary

All cooperating writers must use these managers on one host with a local
filesystem that supports SQLite locking, atomic rename, and hard links. Network
filesystems, manual manifest edits, and external writers bypassing the lock are unsupported.
The lock database is a persistent identity: never unlink or replace it, or
remove its media directory, while writers are running. Stop writers before
whole-directory maintenance or deletion.

The lock serializes mutations; it is not a filesystem rollback transaction.
Manifest replacement publishes complete JSON. New assets publish complete bytes
with a hard link from a temporary file; an existing filename is never replaced.
A retry with identical bytes is harmless; different bytes at the same filename
fail before changing the manifest. Corrupt or unreadable manifests also fail
rather than being silently replaced with an empty manifest.

## Immutable assets and retention

Every generation and upload uses its full fresh media UUID in the filename.
Provider seeds (including Images API's default `0`), entity IDs, and event-bus
request IDs do not determine asset identity. The file-serving routes can keep
`Cache-Control: public, max-age=31536000, immutable` because successful writes
never change the bytes at a published URL.

`manifest.json` describes current selections and pending previews, not every
retained asset. Replacing a role or promoting a preview changes those selections.
Discard and delete remove manifest entries. **All published files are retained
indefinitely**, including superseded images and discarded previews, so persisted
frames, chat history, and cached URLs keep reading their original bytes. A
manager's `get`/`list` methods report only current manifest entries; an old public
URL remains directly readable after its entry is removed.

There is no automatic garbage collection or filename reuse. Disk usage grows
with each image. Reclaiming storage needs a separate explicit policy that accounts
for frame history, chat, compiled packs, and client caches; listing the current
manifest alone is not sufficient proof that a file is unreferenced. Whole-world
or whole-session deletion remains destructive and is outside asset replacement;
stop writers before directory maintenance as described above.

Canonical image resolution across compiled packs and the selected manifest
entry follows the [shared accepted-image policy](./accepted-world-images.md).
Retained files never appear as archived records in `listByEntity`, so retention
cannot accidentally select an older image.

## Verification

`pnpm --filter @mythxengine/storage test` includes concurrent writes across
multiple manager instances, canonical aliases, mixed world operations, session
save/delete, immutable collision rejection, and real child-process writers. A held
transaction checks that competing reads wait while unrelated identities proceed. A child holding the
OS lock is killed to verify crash recovery and nonblocking acquisition.

`apps/web/src/server/frames/__tests__/immutable-media.test.ts` exercises real
Images API responses with default seed 0, every generation writer, preview
replacement/discard/promotion, uploads, SQLite frame history, and public world
and session media responses. It checks both byte identity and immutable cache
headers after the selected image changes.
