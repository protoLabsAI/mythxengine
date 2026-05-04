# Handoff 034: Monetization & License System

## Context

The mythxengine app is being turned into a paid product. Pricing is **$29 lifetime** ($19 early-bird FOMO launch), single tier, fully offline after activation, runs on user hardware (no hosted inference). Direct distribution via signed/notarized desktop builds, no app stores. The whole thing is captured in three specs:

- [`docs/desktop-release-setup.md`](../docs/desktop-release-setup.md) — sign + notarize + auto-update CI pipeline
- [`docs/license-system-spec.md`](../docs/license-system-spec.md) — license issuance, validation, gating
- [`docs/telemetry-system-spec.md`](../docs/telemetry-system-spec.md) — anonymous product analytics

[`STATUS.md`](../STATUS.md) tracks live PR state — read it before doing anything else.

This handoff describes **what's left to do**, in dependency order, for the next engineer to take it from "stack of in-flight PRs" to "we can take a real $19 payment."

## Mental model

Three independent runtimes converge:

```text
┌─────────────────────────┐    ┌──────────────────────┐    ┌──────────────────────┐
│ Stripe Checkout         │───▶│ /api/license/issue   │───▶│ License email →      │
│ ($19 / $29 one-time)    │    │ (signs + persists +  │    │ user pastes / clicks │
│                         │    │  emails token)       │    │ deep-link            │
└─────────────────────────┘    └──────────────────────┘    └──────────┬───────────┘
                                                                       │
                                                                       ▼
                                                          ┌──────────────────────┐
                                                          │ Activation modal     │
                                                          │ verifies + persists  │
                                                          │ to OS keychain       │
                                                          └──────────┬───────────┘
                                                                     │
                                                                     ▼
                                                          ┌──────────────────────┐
                                                          │ useLicense() hook    │
                                                          │ → gate components    │
                                                          │ flip from upsell to  │
                                                          │ real affordances     │
                                                          └──────────────────────┘
```

The crypto is **asymmetric** Ed25519: the backend signs tokens with the
private key, the app verifies them with the matching public key embedded
at build time. Re-signing the same payload with the same key (via
canonical CBOR encoding) produces byte-identical token output, which is
what backs the resend flow without persisting tokens server-side.

## Where we are

**Use `STATUS.md` as the source of truth for which PRs are open vs
shipped** — the in-flight table there is updated as the stack lands.
This handoff documents the intended dependency shape; the PR-state
snapshot belongs in STATUS.

The intended dependency shape (regardless of which links are still
open at the time you read this):

```text
        ┌── #331 (storage)        ──┐
        │                            ├── #332 (webhook route)
#330 ───┤                           ┘
(kit)   │
        ├── #333 (modal + hook)    ──── #334 (first gate)
        │
        └── (used by everything below)

#335 (this handoff + STATUS.md) is docs-only and lands last so it can
reflect the final stack outcome.
```

The cascade pattern: when a parent merges, its dependents move to
BEHIND (or DIRTY if there are conflicts), need a manual rebase + push,
and only then does their auto-merge actually fire. GitHub does NOT
auto-rebase dependents.

**Specs are done.** All five product-side decisions from the original spec are answered (see `docs/license-system-spec.md` §10).

## What's left, in order

The work below assumes the in-flight PRs have all landed. Each step is a separate PR.

### 1. Bootstrap secrets (one-time, ~30 min)

You can't do this in code — it's account/dashboard setup.

**Apple credentials are already in Orbis secret manager.** Don't regenerate. Pipe them into GitHub org secrets per the table in `docs/desktop-release-setup.md` §3.

**License signing keypair:**

```bash
# In a temp Node REPL — never commit either output
node -e '
  import("@mythxengine/license-kit/sign").then(async (m) => {
    const kp = await m.generateKeypair();
    console.log("PRIVATE (backend env):", kp.privateKey);
    console.log("PUBLIC  (build env):  ", kp.publicKey);
  });
'
```

- `LICENSE_SIGNING_PRIVATE_KEY` → backend env (Vercel/Cloudflare Pages — wherever apps/web deploys). **Save the private key in Orbis** alongside the Apple stuff.
- `NEXT_PUBLIC_LICENSE_PUBLIC_KEY` → also backend env, will be inlined at build time into the desktop bundle.

**Stripe setup:**

- Create Stripe account, switch to test mode for now.
- Create a Product (`MythX Engine — Lifetime License`), `metadata.tier=lifetime`.
- Create two Prices: `$19 USD` (early-bird) and `$29 USD` (standard). Both one-time, `payment` mode (NOT subscription).
- Create webhook endpoint pointing at `https://mythxengine.com/api/license/issue`, subscribed to `checkout.session.completed`.
- Save `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` to Orbis + backend env.

**Cloudflare R2 setup** (for desktop releases, separate from license backend):

Per `docs/desktop-release-setup.md` §2.3: bucket `mythx-desktop-releases`, custom domain `dl.mythxengine.com`, API token with R2 Edit scope, save as `CLOUDFLARE_API_TOKEN` + `R2_ACCOUNT_ID` in the protoLabsAI org's GitHub Actions secrets.

### 2. Tauri OS-keychain adapter (1 PR)

The license-kit ships `WebStorageLicenseStorage` (localStorage). For production we need `tauri-plugin-keyring` so the token lives in the macOS Keychain / Windows Credential Manager — encrypted at rest, OS-level access controls.

**Files to create:**

- `apps/desktop/src-tauri/Cargo.toml` — add `tauri-plugin-keyring = "2"`
- `apps/desktop/src-tauri/src/main.rs` (or `lib.rs`) — register `tauri_plugin_keyring::init()`
- `apps/web/src/lib/license/tauri-keychain.ts` — `LicenseStorage` implementation that wraps `@tauri-apps/plugin-keyring`'s `setPassword` / `getPassword` / `deletePassword`
- Update `apps/web/src/lib/license/client.ts`:`getLicenseStorage()` to pick the Tauri adapter when `window.__TAURI_INTERNALS__` is present, fall back to WebStorage otherwise

**Test:** existing `useLicense.test.tsx` uses `MemoryLicenseStorage`, won't change. Add a `tauri-keychain.test.ts` that mocks `@tauri-apps/plugin-keyring` and exercises the adapter.

### 3. URL-scheme handler (1 PR, can stack on #2)

So clicking the link in the license email auto-activates instead of forcing the user to copy-paste.

**Files to touch:**

- `apps/desktop/src-tauri/tauri.conf.json` — register the `mythxengine` URL scheme
- `apps/desktop/src-tauri/src/main.rs` — add a deep-link handler that pipes the URL into the webview via Tauri's event system
- `apps/web/src/components/license/LicenseUrlSchemeListener.tsx` — client component that subscribes to the deep-link event, parses `?token=...`, opens the `LicenseActivationModal` with `initialToken` set
- Mount the listener in the root layout (`apps/web/src/app/(frontend)/layout.tsx`) so it's always live

**Test:** mock the Tauri event emitter and verify the modal opens with `initialToken`. The modal already auto-submits when `initialToken` is present (see `LicenseActivationModal.tsx`).

### 4. Wire remaining gate sites (4–6 small PRs)

`docs/license-system-spec.md` §6 inventory has 7 gate sites. PR #334 wires the first (Generate-world). The rest follow the same pattern:

```tsx
const license = useLicense();
const [upsellOpen, setUpsellOpen] = useState(false);
const allowed = isPaid(license);

return allowed ? (
  <RealAffordance onClick={doThing} />
) : (
  <PaidPillButton onClick={() => setUpsellOpen(true)} />
);

<UpsellModal open={upsellOpen} onClose={() => setUpsellOpen(false)} gate="..." />;
```

Per-gate PRs (one each, ~30 min):

- **`export_world_pack`** — `WorldCardActions.tsx` export menu item
- **`import_world_pack`** — drop target on `/worlds` page (need to find/build the dropzone)
- **`image_generation`** — every `generate_*_image` UI call site + the MCP tool boundary
- **`second_session_in_bundled_world`** + **`fifth_demo_session_total`** — content caps. These gate the API route (`/api/worlds/[worldId]/sessions/route.ts`), not just UI. Server side returns 402 with a JSON body the client uses to render the upsell.
- **`multiplayer`** — defer until multiplayer ships, then gate the lobby button

### 5. Server-side gate enforcement (1 PR)

Defense in depth. The UI gates are easy to bypass (open devtools, set a localStorage value, click). For the gates that hit network routes — generation, image-gen, the session caps — add a server-side check.

**Pattern:**

```ts
// apps/web/src/lib/license/gate-server.ts
export async function requirePaid(req: NextRequest): Promise<NextResponse | null> {
  const token = req.headers.get("x-license-token");
  if (!token) return NextResponse.json({ error: "license required", gate: "X" }, { status: 402 });
  try {
    const payload = await verifyLicense(token, getLicensePublicKey());
    return null; // allowed
  } catch {
    return NextResponse.json({ error: "invalid license" }, { status: 402 });
  }
}
```

The desktop client sends the stored token in `X-License-Token` on every request (intercept fetch in a thin wrapper, attach the header from `getLicenseStatus().payload`).

**Routes to wire:** `/api/generate`, `/api/worlds/[worldId]/sessions` (cap check), any image-gen route.

### 6. Email vendor + warm-indie copy (1 PR)

The webhook currently logs the token to stdout when `LICENSE_EMAIL_ENABLED` is unset (see `apps/web/src/lib/license/email.ts`). For production:

- Pick a vendor — Resend is a fine default (good DX, ~$20/mo for 50K emails). Postmark is the more conservative pick. **Both work; Resend's quickstart is shorter.**
- Add the vendor SDK to `apps/web/package.json`.
- Replace the `throw new Error(...)` branch with the real send call.
- Write the copy. **Warm-indie tone** — see project memory `project_distribution_monetization.md` for the locked decision. Two-three sentences of context, link to community Discord (when there is one), please-tell-me-what-you-think energy. Token in a `<code>` block. Updates-until date in plain English.
- Add a `Resend.from` / verified sender domain on `mythxengine.com`.

### 7. Distribution pipeline execution (1 PR)

Replace `apps/desktop/.github/workflows/build-desktop.yml` (currently broken Electron-era stub) with the thin caller:

```yaml
jobs:
  desktop:
    uses: protoLabsAI/release-tools/.github/workflows/tauri-release.yml@v1
    secrets: inherit
    with:
      project-path: apps/desktop
      app-identifier: studio.protolabs.mythx
      r2-bucket: mythx-desktop-releases
      r2-public-base-url: https://dl.mythxengine.com
      pre-build-command: pnpm build
```

Tauri config changes per `docs/desktop-release-setup.md` §4 (entitlements, updater plugin, public key, etc.). Tag `v0.0.0-rc.1` to test end-to-end.

### 8. Telemetry implementation (separate workstream, ~5 PRs)

Lower priority than the launch. `docs/telemetry-system-spec.md` is the
plan; build order in §8 of that doc. MVP is the relay route + 3
events flowing to PostHog Cloud.

## Things that will trip you up

- **`LICENSE_SIGNING_PRIVATE_KEY` is 64 hex chars** (raw 32-byte Ed25519 key), not a PEM. The kit's `signLicense` accepts either Uint8Array or hex string. If you accidentally paste the public key as the private key, signing will succeed but `verifyLicense` against the corresponding pubkey will fail — silent failure.
- **`@noble/ed25519` v2 sync API needs explicit sha512 wiring.** The kit only exports the async API for this reason. Don't add sync variants without thinking about the dep tree.
- **Stripe webhook signature verification needs the RAW body.** The route uses `req.text()` and `force-dynamic` so Next doesn't pre-parse. Don't switch to `req.json()`.
- **`tauri-action`'s `APPLE_API_KEY_PATH` expects a file path, not base64.** The reusable workflow in release-tools handles the decode-to-disk step automatically — that's why the org secret is `APPLE_API_KEY_BASE64`.
- **`bundle.targets` in `tauri.conf.json` MUST include `"updater"`** or the manifest builder fails because the `.sig` files don't exist.
- **Updater `endpoints` URL is the direct `latest.json`, not a templated path.** The templated form is for server-rendered manifests; we publish a single static file.
- **`pnpm dev` on this repo is fine to restart** (the "never restart" rule is from automaker — see project memory `feedback_dev_server_restart_ok.md`).
- **The license email log in dev** — when `LICENSE_EMAIL_ENABLED` is unset, the token is printed to stdout from the webhook. Use that to test activation locally without setting up email.

## How to verify the chain end-to-end

Once steps 1–7 are done, this should work:

1. Start the desktop app fresh (no token in keychain).
2. Click `Generate` on `/worlds` → upsell modal appears.
3. Click `Buy lifetime` → opens `mythxengine.com/pricing` in system browser.
4. Pay with Stripe test card `4242 4242 4242 4242`.
5. Webhook fires → token gets generated + emailed.
6. Click the activation link in the email → desktop app opens, modal pre-fills + auto-submits.
7. Modal shows success, `Generate` button on `/worlds` is now the regular Link.
8. Quit + reopen — license is still active (keychain persisted).

If any step doesn't work, the failure point names exactly which PR's
work needs to be debugged. Each piece has tests.

## Useful references

- Spec: `docs/license-system-spec.md` (§3 server, §4 client, §5 UX, §6 gates, §9 build order)
- Spec: `docs/desktop-release-setup.md` (§2 prereqs, §3 secrets, §4 Tauri config, §5 the workflow)
- Spec: `docs/telemetry-system-spec.md` (only relevant once you start telemetry)
- Live status: `STATUS.md`
- Secrets retrieval: [`docs/desktop-release-setup.md`](../docs/desktop-release-setup.md) §3 (Apple), §"Tauri updater keypair" (signing key), and `docs/license-system-spec.md` §3.4 (license signing key handling). Orbis vault paths for engineers with access are documented under `protolabs/mythxengine/secrets/*` — request access from the team lead if you don't already have it. The agent-memory entries (`project_distribution_monetization.md`, `reference_orbis_secrets.md`) mirror these but aren't reachable from the repo.

Good luck. Ship it.
