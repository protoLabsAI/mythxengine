# Media storage concurrency

World media (`worlds/<packId>/media`) and session media
(`sessions/<sessionId>/media`) keep their metadata in `manifest.json` and
image bytes in adjacent files. Every mutation holds `withMediaLock` from
before its first file write or manifest read until its last file cleanup.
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
filesystem that supports SQLite locking and atomic rename. Network filesystems,
manual manifest edits, and external writers bypassing the lock are unsupported.
The lock database is a persistent identity: never unlink or replace it, or
remove its media directory, while writers are running. Stop writers before
whole-directory maintenance or deletion.

The lock serializes mutations; it is not a filesystem rollback transaction.
Manifest replacement publishes complete JSON. Files are written before adding
references, and entries are removed before file cleanup, so interrupted cleanup
can leave orphan files. Cleanup preserves any filename still referenced by a
surviving manifest entry. Read-only lookups see a complete manifest snapshot,
but do not pin the returned file against a subsequent delete. Image immutability,
retention of historical frame URLs, and preview acceptance identity are separate
lifecycle work (#745). Corrupt or unreadable manifests fail rather than being
silently replaced with an empty manifest.

## Verification

`pnpm --filter @mythxengine/storage test` includes concurrent writes across
multiple manager instances, canonical aliases, mixed world operations, session
save/delete, and real child-process writers. A held transaction checks that
competing reads wait while unrelated identities proceed. A child holding the
OS lock is killed to verify crash recovery and nonblocking acquisition.
