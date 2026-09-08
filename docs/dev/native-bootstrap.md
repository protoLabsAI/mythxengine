# Scoped native control bootstrap

Issue #681 integrates the loopback guard (#679) and owned desktop child (#680).
This is **control status and explicit pairing only**. Native model execution,
runtime discovery, account/login operations, isolation certification and live
verification remain disabled. The PR stays draft for human desktop/setup review.

## Private launch and lifetime

The desktop launcher and explicit development launcher mint independent random
values: a 32-byte readiness nonce, 32-byte request capability, and 24-byte opaque
launch ID. Development also mints a separate 32-byte one-time pairing code.
Secrets never enter argv, environment, URLs, framework logs, persistent settings
or campaign data. JavaScript strings are not guaranteed zeroizable; the contract
is memory-only ownership, not protection against an attacker reading host memory.

Both launchers write one ASCII line, at most 512 bytes, over owned child stdin:

```text
MYTHX_NATIVE_START_V2 <strict JSON>\n
```

The object contains `mode` (`desktop` or `dev`), `nonce` (64 lowercase hex),
`capability` (43 base64url), and `launchId` (32 base64url). Only dev mode requires
`pairingCode` (43 base64url); desktop forbids it. `MYTHX_NATIVE_MODE` selects the
matching mode but supplies no authority. No V1 fallback remains.

The child accepts the frame within ten seconds and retains stdin as a lifetime
channel. EOF, error, or any further bytes immediately abort its authority,
including events before an awaiting caller resumes. The wrapper installs its
guard and activates it only after its actual loopback socket binds. Private
stdout then emits `MYTHX_NATIVE_READY_V2 <nonce> <owned PID> <port>\n`—never a
capability or pairing code. Launchers check exact correlation and child liveness;
a foreign listener cannot supply readiness. Normal startup neither reads this
pipe nor offers pairing.

Lifetime shutdown ownership is installed immediately after private bootstrap,
before either wrapper awaits application/configuration preparation. EOF starts
the five-second force deadline even if preparation never settles and no server
or cleanup callback exists yet. An already-aborted launch does not prepare,
bind or publish readiness. Cleanup attaches later and runs at most once if
shutdown has already begun.

Shutdown revokes guard, pairing and registry before cleanup. Native-mode dev and
production shutdown have a five-second bound even if preparation or non-native cleanup stalls.
The desktop closes stdin before owned-child kill/reap. The dev launcher retains
its private writer, owns its detached POSIX process group, and stops it on terminal
EOF/error, Ctrl-C, deadline, protocol failure or child exit. It never kills a
port-selected process. No provider child is launched by this slice.

## Desktop browser authority

`native_control_bootstrap` is a no-argument command. It checks the exact main
window and webview labels, `http://127.0.0.1:3571` origin, live authenticated owned
child, and unrevoked navigation state. Other platforms fail this command closed;
the shipping acceptance target is macOS. A busy ownership lock returns a fixed
unavailable error instead of blocking the GUI thread.

App command permissions are explicitly generated with `AppManifest::commands`.
The separate remote native capability grants **only** bootstrap to that exact
origin/main webview, not shell or license commands. Existing license commands
have their own local and desktop-server grants. No wildcard remote grant is
added to the broad default capability.

Source evidence: locked Tauri **2.10.3** `src/webview/mod.rs` constructs
`Origin::Remote { url: request.url.clone() }` and passes it, the window label and
webview label to `resolve_access` before dispatch. Defining an app manifest
enables that ACL check for custom commands. This complements, not replaces, the
command's top-level URL/ownership check. See official
[capability rules](https://v2.tauri.app/security/capabilities/) and
[runtime authority](https://v2.tauri.app/security/runtime-authority/).
Actual macOS requesting-frame behavior still needs the human fixture below;
pure Rust predicates do not prove webview IPC enforcement. In particular, this
does not claim Linux/Android iframe isolation.

After entering the expected origin, foreign navigation permanently revokes IPC
for that launch using atomics; page-load callbacks never wait on the child mutex.
The owner observes revocation on its next 20-ms polling cycle and closes the
lifetime pipe. Scheduling can delay that poll: HTTP revocation follows actual
EOF, not an asserted atomic navigation/network boundary. A new launch is required
to regain desktop authority after foreign navigation.

## Explicit development pairing

Prepare dependencies/builds normally, then in your own foreground terminal run:

```bash
pnpm dev:native
```

The entry requires Node22, POSIX, and real stdin/stderr TTYs. It launches only the
fixed web wrapper on `127.0.0.1:3001`; it does not accept executable/path/env launch
arguments. Only after authenticated private readiness does the operator terminal
display `http://127.0.0.1:3001/native-setup` and a one-time secret. Enter the secret
manually in that page. Do not paste it into a URL or ordinary dev configuration.
Default `pnpm dev`, direct Next startup and hosted non-loopback bindings remain
native-unavailable. The launcher does not silently build missing artifacts.

`POST /api/native/pair` exists only for that explicit dev launch. Actual socket,
exact Host/Origin, method/media and bounded body checks precede secret inspection.
Its strict body is `{ code }`, at most 256 bytes within one second. Pairing expires
five minutes after activation, permits five bad-code attempts, and consumes the
code exactly once. It returns only `{ launchId, capability }`, with `no-store`.
Wrong-origin requests do not consume code attempts. Replay, expiration, exhausted
attempts or a lost one-time response require restarting the launcher for a new
code; there is no automatic reissue endpoint.

`POST /api/native/status` requires the distinct launch capability header and a
strict empty object. It returns a launch ID, `nativeExecution: "disabled"`, and
an empty runtime list. All other native endpoints and native upgrades remain
unavailable. Direct Next's fallback remains 503. Native paths are network-only
before service-worker asset/HTML cache matching; all control responses are
`no-store`. No cookie, query token, proxy-header or public bootstrap fallback exists.

The page client holds authority in a private closure, never persisted settings.
IPC/fetch deadlines are five seconds, streamed responses are capped at 16 KiB,
and pagehide/unmount clears pending operations and the unsubmitted code field.
Late responses cannot restore authority. Setup reports a **last check**, not
continuous health. Refresh/navigation loses dev pairing; this is deliberate.

## Trusted registry and remaining proof

The in-memory host registry is empty in production. Its internal registration
seam accepts a trusted canonical `profileKey` plus explicit executable/cwd/env,
mints opaque runtime/profile IDs, and returns only safe unsupported descriptors.
Repeating the same provider/profile/config returns the same IDs; changing config
under that identity fails closed. Registry size is bounded, host inputs are
copied/frozen, and revocation discards all records. Browser input cannot register,
resolve or change launch options. An explicit environment allowlist excludes
launch capabilities, pairing codes and API credentials.

The trusted canonical profile resolver and real runtime discovery remain
unimplemented. No identity is guessed from cwd/PATH and no fixture record proves
two real profiles are isolated. Registration is not launch admission; descriptors
cannot become available/ready here. Provider-specific isolation and explicit
budgeted live verification are still separate gates before GM/player/generation
integration. Same-origin XSS or a same-user process reading memory is outside
the capability boundary's protection.

## Verification and human gate

Automated checks use synthetic HTTP/stdio children only: Node22 and direct Bun,
the existing guard/path/SW suite, strict V2 framing/lifetime races, one-use pairing,
replay/TTL/attempt/body limits, shutdown bounds, registry identity, bounded browser
client/UI cleanup, and Rust owned-child/URL predicates. No Next app, Tauri app,
provider CLI, profile, keychain or live account is started by these tests.

```bash
pnpm --filter @mythxengine/web test src/server/native/__tests__ src/lib/__tests__/native-control.test.ts src/components/settings/__tests__/NativeSetup.test.tsx src/__tests__/native-sw.test.ts
bash scripts/test-desktop-readiness.sh /absolute/path/to/bun
pnpm exec tsx apps/web/src/server/native/__tests__/control-smoke.ts
bun apps/web/src/server/native/__tests__/control-smoke.ts
```

The packaging scripts run the synthetic child suite using their exact bundled
Bun **1.3.11** executable; the shared check rejects other versions. This is an
exact tested shipping pin, not a claimed minimum-compatible semver range.
The prior 1.2.13 pin buffered Rust-owned anonymous-pipe stdin until EOF: a
dependency-free Rust child probe wrote a line while retaining stdin, but Bun's
`data` callback ran only after the writer closed (explicit `resume()` did not
change that). The same probe delivered immediately on 1.3.11. Node-spawned
stdio smokes alone did not expose this transport difference. Retaining the
private lifetime pipe therefore requires the aligned pin; existing actual
Rust-owned readiness and acknowledged stalled-preparation tests guard it.
Local Bun results do not certify an untested shipping version or a
signed app bundle. Required full workspace/build/typecheck/lint/format/audit gates
still apply.

Human acceptance before this draft can be readied: built macOS normal load,
collision/timeout/death/reopen; setup copy/focus/password handling; separate
webview and foreign iframe IPC attempts; foreign navigation then return;
development terminal-only code delivery, expiry/replay/reload and terminal death.
Verify no capabilities in URLs, storage, logs or cached network responses. No
provider account or inference is needed for these control-surface checks.
