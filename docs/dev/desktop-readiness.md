# Desktop owned-child startup

Issue #680, child of #655. This is private desktop startup plumbing, **not native
provider activation**. The stacked [#681 integration](./native-bootstrap.md)
adds scoped control capability provisioning and an inert host registry.
Startup/error presentation is a human
review gate: this change stays draft until that review is complete.

## Lifecycle and trust boundary

The launcher checks whether `127.0.0.1:3571` can bind before extraction or spawn.
A collision leaves the existing listener untouched and displays a fixed local
error. It no longer runs `lsof`, `kill`, or `curl`, nor trusts an arbitrary HTTP
status as readiness. A foreign or legacy orphan is not adopted or automatically
killed; the operator must close that server before reopening the app. A V2 child
from this launcher exits when its private lifetime pipe closes, including when
the desktop parent is force-quit.

Tauri still resolves the bundled Bun executable to an absolute path. The launcher
converts that resolved command to an owned Rust `Child` so exit status can be
checked before navigation. Its `PORT`, `HOSTNAME`, and `MYTHX_NATIVE_MODE=desktop`
settings override bundled config. Generic production startup does not read
stdin or publish desktop readiness unless explicitly in desktop mode.

1. The launcher creates a fresh random 64-hex-character nonce, separate 32-byte
   capability and 24-byte launch ID. It writes the strict V2 JSON frame described
   in [Scoped Native Bootstrap](./native-bootstrap.md) over owned private stdin.
   These values are never argv/env values, URLs, public readiness routes or logs.
2. The wrapper accepts one strict ASCII record (512-byte limit, 10-second input
   deadline). Only its own successful loopback `server.listen` callback emits
   `MYTHX_NATIVE_READY_V2 <nonce> <pid> <port>\n` on private stdout, after the
   control guard is installed. Stdin remains an open lifetime channel; EOF/error
   or further input revokes child authority. The earlier V1 protocol is removed.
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
   and state disposal close the lifetime writer and kill/reap only the spawned
   child, never a port-selected PID.
   Owned read descriptors close even when a descendant inherits the write ends;
   no detached reader remains and no descendant PID is killed. This is Unix
   plumbing for the shipping macOS target; unsupported platforms fail startup
   instead of falling back to blocking readers.

This is not a claim of isolation from a malicious process with the same OS user,
nor an atomic guarantee between OS process exit and a later browser network
request. A child can die immediately after a liveness check; the monitor detects
that and revokes readiness. #681 preserves these checks and separately authorizes
capability delivery to the exact live main webview; the loopback/Host/Origin guard
remains another independent boundary. Control authority is not provider isolation
or permission to run inference.

The existing bundled-config, cache extraction and install-ID behavior are
unchanged. #681 explicitly scopes app-command ACLs while preserving expected
license behavior. These tests do not run those paths or
read app data, login profiles, credentials, or `runtime.env`.

## Build paths and synthetic checks

Both `scripts/build-desktop-local.sh` and `.github/workflows/build-desktop.yml`
bundle `apps/web/server-prod.ts` into `server-ws.js`, inlining the readiness
helper. Both now run the same synthetic fixture suite against Node and their
exact pinned Bun 1.3.11 executable before packaging; the shared check rejects a
different version. The previous 1.2.13 runtime buffered Rust-owned stdin until
EOF and cannot satisfy the V2 open lifetime-pipe contract. This is an exact
tested pin, not a general supported-version range. They do not launch Next, Tauri,
Claude, Codex or another provider as part of this check.

For an existing local checkout, refresh the architecture-matching binary under
`apps/desktop/src-tauri/binaries/` from the official `oven-sh/bun` GitHub release
`bun-v1.3.11` (the workflow documents the exact arm64/x64 asset names) before
running local packaging. A previously downloaded 1.2.13 sidecar is rejected
before application build or resource staging; updating a global Bun install
does not replace that sidecar.

```bash
pnpm --filter @mythxengine/web exec vitest run src/server/native/__tests__/bootstrap.test.ts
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
tests. The V2 suite also proves lifetime EOF shutdown and live-only bootstrap,
plus pure Rust URL/navigation predicates. `libc`, already in Cargo.lock, is
explicit for platform nonblocking flags; no hand-written platform constants or
FFI are used. `getrandom` and `base64` are now direct dependencies from the
existing lockfile for independent native launch secrets.

For source-only Rust checks when packaged resources are absent:

```bash
cd apps/desktop/src-tauri
TAURI_CONFIG='{"bundle":{"externalBin":[],"resources":[]}}' cargo check --locked --offline
```

Cargo checks regenerate tracked Tauri ACL/schema files; #681 includes the
material command/capability outputs in normal repository formatting. This checks launcher source without
inventing release resources. It does **not**
verify a signed app bundle, shipping Bun version, or visible startup/error UX.
Human review should check normal load, port collision, child timeout/death, and
close/reopen wording in a built app before marking the PR ready.

Force-quit recovery uses the private lifetime pipe rather than port-selected
process killing. The desktop parent retains the pipe writer for exactly the
owned child's lifetime. Normal close, parent exit, and force-quit/SIGKILL close
that descriptor; the child revokes its launch authority and begins bounded
shutdown on EOF before either wrapper finishes startup preparation. One Rust
test closes only the lifetime writer after readiness, observes the actual child
exit, and requires its previously bound port to become reusable. A second test
closes the writer while preparation is deliberately stuck before bind and
requires actual child exit well before the startup deadline. A foreign listener
has no matching lifetime channel and is never adopted or terminated.

Raw child stdout/stderr is intentionally not forwarded. Startup consumes a
bounded private readiness frame and counts stderr only toward the output limit;
the desktop logs a fixed failure category (`Spawn`, `Proof`, `OutputLimit`,
`Deadline`, or `Exited`). This preserves actionable lifecycle diagnostics
without copying prompts, tokens, paths, or provider output into a parent log.
