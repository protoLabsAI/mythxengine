# MythxEngine — Status

> Living status doc. Reflects the **monetization & distribution rollout**
> in flight as of 2026-05-03. Other workstreams (world-gen, gameplay,
> design system) have their own handoffs under `handoffs/`.
>
> When you land a PR or change a decision, update this file.

## Current focus

**Lifetime-license rollout** — turn the demo app into a paid product
with a $19 early-bird → $29 lifetime price, fully offline after
activation, all on user hardware. Spec docs:

- [`docs/desktop-release-setup.md`](./docs/desktop-release-setup.md) — sign + notarize + auto-update pipeline
- [`docs/license-system-spec.md`](./docs/license-system-spec.md) — issuance, validation, gating
- [`docs/telemetry-system-spec.md`](./docs/telemetry-system-spec.md) — anonymous product analytics
- [`handoffs/034-monetization-license-system.md`](./handoffs/034-monetization-license-system.md) — operational handoff for the next engineer

## Shipped

### Cross-cutting infra

- ✅ **`@protolabsai/release-tools` v1.0.0** — reusable Tauri sign+notarize+publish workflow + manifest CLI, published to npm with provenance, `v1` moving tag set. Consumer repos pin to `@v1`.
- ✅ **Storybook deploy pipeline** — wrangler dep + Node 24 opt-in; deploys reliably on every main push.
- ✅ **Tailwind v4 source scanning** for workspace packages — fixes mythx-theme classes not generating CSS in the published Storybook + production app.
- ✅ **Viewport sizing** — reverted to 1024×768 + `sm:` breakpoint so the 4:3 frame renders correctly inside the Tauri window's 960×720 minimum.

### Monetization spec phase

- ✅ Distribution + monetization model **decided + saved to memory** (single tier $29 lifetime / $19 early-bird, no hosted inference, feature-locked + content-capped demo, no refunds, full anonymous telemetry).
- ✅ All 5 product-side decisions resolved (gates, email tone, pricing URL, refunds, telemetry yes/no).

## In flight (PRs)

| PR   | Title                                                           | Auto-merge | Status                                                | Notes                                         |
| ---- | --------------------------------------------------------------- | ---------- | ----------------------------------------------------- | --------------------------------------------- |
| #328 | docs(license): record product answers + concrete gate inventory | ✅         | rebased, awaiting CI                                  | Locks the §6 gate inventory                   |
| #329 | docs(telemetry): system spec                                    | ✅         | rebased, awaiting CI                                  | PostHog + Sentry, opt-in with friction        |
| #330 | feat(license-kit): Ed25519 sign + verify + storage + status     | ✅         | CI green, addressing 5 CodeRabbit threads → re-pushed | Foundational kit                              |
| #331 | feat(storage): licenses table + LicenseManager                  | ✅         | rebased, awaiting CI                                  | SQLite audit trail; idempotent on re-delivery |
| #332 | feat(api): /api/license/issue Stripe webhook                    | ❌ (gated) | awaiting #330 + #331 to land                          | Mints + persists + emails                     |
| #333 | feat(license): glyphkit modal + UpsellTile + useLicense hook    | ❌ (gated) | awaiting #330                                         | Activation UX + gate components               |
| #334 | feat(license): gate Generate-world button + UpsellModal         | ❌ (gated) | awaiting #330 + #333                                  | First real gate site wired                    |

Stack flow: `#330 → (#331, #333) → (#332, #334)`. Once #330 lands,
#331 and #333 become CLEAN and auto-merge in parallel; #332 + #334
unlock once their respective parents land.

## Not yet started

### Spec → implementation

These have specs but no PR yet. Each is a discrete chunk of work:

- **Tauri OS-keychain adapter** — replaces `WebStorageLicenseStorage` when running in the desktop shell. Needs `tauri-plugin-keyring` added to `apps/desktop/src-tauri/Cargo.toml` + a thin TS wrapper that picks itself when `window.__TAURI_INTERNALS__` is present.
- **URL-scheme handler** — `mythxengine://activate?token=...` deep-link from email lands the user in the activation modal with `initialToken` pre-filled. Needs Tauri config (`tauri.conf.json` `protocol`) + a small JS handler that parses the URL and routes.
- **Remaining gate sites** — multiplayer (when it ships), export-world-pack, import-world-pack, image-generation, the two content caps. Each is a thin PR following the #334 pattern.
- **Server-side gate enforcement** — defense in depth. The `/generate` API routes should reject demo requests independently of the UI gate. Probably a small middleware that pulls the license header and falls through demo paths to a 402.
- **Email template** — warm-indie copy + HTML, vendor-agnostic since the stub falls through to console logging today.
- **Resend endpoint** — `POST /api/license/resend` for support tickets ("I lost my license").

### Distribution

The runbook in `docs/desktop-release-setup.md` is comprehensive but hasn't been executed:

- **Apple Developer secrets** wired into the org's GitHub Actions secrets (cert + .p8 + Team ID — all in **Orbis** secret manager already, just needs piping).
- **Cloudflare R2 bucket** + custom domain `dl.mythxengine.com` mapped.
- **Tauri updater keypair** generated, public key embedded in `apps/desktop/src-tauri/tauri.conf.json`.
- **Replace `apps/desktop/.github/workflows/build-desktop.yml`** with the thin caller that uses the shared `release-tools/tauri-release.yml@v1` workflow.
- **First test tag** `v0.0.0-rc.1` to validate end-to-end.

### Telemetry

`docs/telemetry-system-spec.md` is fully specced; no implementation yet:

- `packages/telemetry-schema/` (Zod allowlist, single source between client + relay)
- `packages/telemetry/` (client SDK with file-backed buffer)
- `apps/web/src/app/api/telemetry/route.ts` (relay route, IP stripping, PostHog forward)
- First-run consent screen
- 4 dashboards in PostHog
- Sentry integration via `tauri-plugin-sentry`

### Multiplayer (deferred)

Multiplayer is a feature lock in the gate inventory but the actual
multiplayer UI hasn't shipped yet — gating it is moot until it
exists. The relay infrastructure decision (self-hosted vs P2P with
WebRTC) is also deferred per the project memory.

## Open product decisions

None blocking — all five questions from the spec §10 are answered.

The next batch of decisions is implementation-time:

- Email vendor (Resend / Postmark / something else)
- Whether to gate "New Empty" world creation alongside "Generate" (currently only Generate is gated)
- Whether to ship telemetry consent in the first launch or wait for v0.2
- Stripe Product + Price setup (one product, two prices, `metadata.tier=lifetime`)

## Operational reminders

- Apple credentials live in **Orbis** secret manager (don't regenerate). See `reference_orbis_secrets.md` in agent memory.
- Direct distribution only — no Mac App Store, no IAP wrapper.
- No hosted inference, ever. All LLM + image-gen runs on user hardware.
- Demo gates render the upsell where the gated affordance would have been, never just disable.
- License tokens are Ed25519-signed CBOR (~250 bytes), `v1.<payload>.<sig>`. **Never JWT.**
