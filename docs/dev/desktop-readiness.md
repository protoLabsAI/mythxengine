# Desktop owned-child startup

Issue #680, child of #655. This is private desktop startup plumbing, **not native
provider authorization or activation**. Capability provisioning and trusted
runtime registry/bootstrap remain #681. Startup/error presentation is a human
review gate: this change stays draft until that review is complete.

## Lifecycle and trust boundary

The launcher checks whether `127.0.0.1:3571` can bind before extraction or spawn.
A collision leaves the existing listener untouched and displays a fixed local
error. It no longer runs `lsof`, `kill`, or `curl`, nor trusts an arbitrary HTTP
status as readiness. An orphan is not adopted or automatically killed; the
operator must close the other server before reopening the app.

Tauri still resolves the bundled Bun executable to an absolute path. The launcher
converts that resolved command to an owned Rust `Child` so exit status can be
checked before navigation. Its `PORT`, `HOSTNAME`, and `MYTHX_DESKTOP_MODE=1`
settings override bundled config. Generic production startup does not read
stdin or publish desktop readiness unless explicitly in desktop mode.

1. The launcher creates a fresh random 64-hex-character nonce for this launch and
   writes `MYTHX_DESKTOP_START_V1 <nonce>\n` to the owned child's private stdin.
   It is never an argv/env value, URL, public route, log, or browser credential.
2. The wrapper accepts one strict ASCII record (128-byte limit, 10-second input
   deadline). Only its own successful loopback `server.listen` callback emits
   `MYTHX_DESKTOP_READY_V1 <nonce> <pid> <port>\n` on private stdout.
3. Rust validates the exact launch nonce, owned PID and requested port. No proof
   from a foreign HTTP listener can pass this pipe boundary. The preflight bind
   is advisory: a later port race makes the real child bind fail, so no proof is
   published and no server navigation occurs.
4. The launcher bounds child startup to 60 seconds from spawn, aggregate startup
   stdout/stderr to 256 KiB and each stdout line to 8 KiB. Direct nonblocking
   reads use one 4-KiB buffer and at most 64 reads per stream per poll, with no
   reader threads or queue. Fragmented records work; malformed/duplicate proofs,
   premature pipe termination, child exit, read failure, or exhausted bounds
   fail closed. Failure is latched. Neither stream is forwarded into logs/UI.
5. The ownership lock covers the final child exit check and navigation. Observed
   child death invalidates readiness; monitoring continues after navigation and
   returns to the local error screen if the server stops. Failure, normal quit,
   and state disposal kill/reap only the spawned child, never a port-selected PID.
   Owned read descriptors close even when a descendant inherits the write ends;
   no detached reader remains and no descendant PID is killed. This is Unix
   plumbing for the shipping macOS target; unsupported platforms fail startup
   instead of falling back to blocking readers.

This is not a claim of isolation from a malicious process with the same OS user,
nor an atomic guarantee between OS process exit and a later browser network
request. A child can die immediately after a liveness check; the monitor detects
that and revokes readiness. No native capability is delivered here. #681 must
preserve these lifecycle checks and independently authorize capability delivery;
the loopback/Host/Origin guard sibling #679 remains a separate boundary.

The existing bundled-config, cache extraction, keychain commands and install-ID
behavior are unchanged. This implementation's tests do not run those paths or
read app data, login profiles, credentials, or `runtime.env`.

## Build paths and synthetic checks

Both `scripts/build-desktop-local.sh` and `.github/workflows/build-desktop.yml`
bundle `apps/web/server-prod.ts` into `server-ws.js`, inlining the readiness
helper. Both now run the same synthetic fixture suite against Node and their
exact pinned Bun executable before packaging. They do not launch Next, Tauri,
Claude, Codex or another provider as part of this check.

```bash
pnpm --filter @mythxengine/web exec vitest run src/server/__tests__/desktop-readiness.test.ts
bash scripts/test-desktop-readiness.sh /absolute/path/to/bun
```

The script runs the desktop Cargo lifecycle tests with a bundled tiny HTTP
fixture. It requires Node, Bun, Cargo/Rust and the platform's Tauri build
prerequisites (present in the macOS packaging job); Cargo fetches only locked
dependencies if they are not cached. Child fixtures inherit only a restricted `/usr/bin:/bin` PATH;
Node/Bun are invoked by absolute path. Cases cover successful identity and owned
cleanup, preserved foreign listener/late bind race, forged nonce/PID/port,
fragmentation, duplicate proof, early exit, exit after proof, deadline, and output
bounds. An inherited-pipe descendant fixture remains alive briefly after its
parent exits; dropping the owned server stays prompt, and the test observes the
descendant's own bounded self-exit without killing it. No global port is used by
tests. `libc`, already in Cargo.lock, is now explicit for platform nonblocking
flags; no hand-written platform constants or FFI are used.

For source-only Rust checks when packaged resources are absent:

```bash
cd apps/desktop/src-tauri
TAURI_CONFIG='{"bundle":{"externalBin":[],"resources":[]}}' cargo check --locked --offline
```

Cargo checks can regenerate tracked Tauri schema files; those build-only changes
are not part of this implementation. This checks launcher source without
inventing release resources. It does **not**
verify a signed app bundle, shipping Bun version, or visible startup/error UX.
Human review should check normal load, port collision, child timeout/death, and
close/reopen wording in a built app before marking the PR ready.
