# MythxEngine — Status

> Living status doc. Reflects the **frame-loop pivot** as of 2026-06-10.
> Other workstreams (world-gen, design system) have their own handoffs
> under `handoffs/`.
>
> When you land a PR or change a decision, update this file.

## Current focus

**Frame-loop pivot (2026-06-10)** — the play surface moved from the
chat-stream SoloView to a composed retro screen per turn. Terminal
layout picked; chat SoloView is legacy-pending-parity behind the
`NEXT_PUBLIC_FEATURE_FRAME_LOOP` flag. Shipped today (#545–#558):

- **#545** `GameFrame` contract (`packages/types/src/frames.ts`), `GET /api/sessions/:id/frame` projection, `TerminalFrame` + bands/panels, `DELETE /api/sessions/:id`, beads tracker removed, `create_character` id auto-slug, `start_combat` name-only inline enemies
- **#546** frame turn executor + `POST /frame/turn`
- **#547/#548** `/frame/[sessionId]` page behind the flag; auto-run opening turn + GM-thinking state
- **#549/#550/#551/#552** band-tool error hardening, last-frame persistence + turn counter, exploration-phase band unlock, shop/inventory tool fixes
- **#553** solo wizard routes to `/frame` when flag on
- **#555/#556** live narration-delta streaming over the event bus; append-only + player-action echo
- **#557** frame history + ◀▶ turn navigation (`GET /frame/history`, 100-frame cap)
- **#558** wave-1 GM-context fixes: `onSessionStart` hook in frame path, full prompt kit (snapshot + world summary), `frameHistory` replay as memory, `set_party_location` surfaced

Ground truth: [`docs/frame-loop-design.md`](./docs/frame-loop-design.md)
(presentation model) +
[`docs/frame-loop-audit.md`](./docs/frame-loop-audit.md) (chat-vs-frame
gap analysis) + [`handoffs/035-frame-loop-pivot.md`](./handoffs/035-frame-loop-pivot.md).

**Next:**

- Extract a shared `runGMTurn` so `/api/chat` and the frame executor converge instead of duplicating context assembly (merge direction per the audit)
- Scene-image generation for frames (worldMedia fallback in projection; map `generate_scene_image` onto `frame.image`; audit P1)
- Tool ticker / visible tool activity in the frame UI
- Remaining audit gaps: frame-mode prompt variant (drop the `dispatch_subagent` doctrine), channel-marker stripping, turn spans/training events

Related direction: Claude-subscription (OAuth) connections are dead —
[#554](https://github.com/protoLabsAI/mythxengine/issues/554) tracks
going OpenAI-compatible-only. Runtime currently routes all tiers through
the protoLabs Gateway (orchestrator on `protolabs/fast`).

---

## Parked workstreams

### Monetization & distribution rollout (parked 2026-06-10; state as of 2026-05-04)

> Resumes after the frame-loop work stabilizes. Everything below is
> preserved from the pre-pivot status — treat as the pickup brief.

**Lifetime-license rollout** — turn the demo app into a paid product
with a $19 early-bird → $29 lifetime price, fully offline after
activation, all on user hardware. Spec docs:

- [`docs/desktop-release-setup.md`](./docs/desktop-release-setup.md) — sign + notarize + auto-update pipeline
- [`docs/license-system-spec.md`](./docs/license-system-spec.md) — issuance, validation, gating
- [`docs/telemetry-system-spec.md`](./docs/telemetry-system-spec.md) — anonymous product analytics
- [`handoffs/034-monetization-license-system.md`](./handoffs/034-monetization-license-system.md) — operational handoff for the next engineer

#### Shipped

##### Cross-cutting infra

- ✅ **`@protolabsai/release-tools` v1.0.0** — reusable Tauri sign+notarize+publish workflow + manifest CLI, published to npm with provenance, `v1` moving tag set. Consumer repos pin to `@v1`.
- ✅ **Storybook deploy pipeline** — wrangler dep + Node 24 opt-in; deploys reliably on every main push.
- ✅ **Tailwind v4 source scanning** for workspace packages — fixes mythx-theme classes not generating CSS in the published Storybook + production app.
- ✅ **Viewport sizing** — reverted to 1024×768 + `sm:` breakpoint so the 4:3 frame renders correctly inside the Tauri window's 960×720 minimum.

##### Monetization spec phase

- ✅ Distribution + monetization model **decided + saved to memory** (single tier $29 lifetime / $19 early-bird, no hosted inference, feature-locked + content-capped demo, no refunds, full anonymous telemetry).
- ✅ All 5 product-side decisions resolved (gates, email tone, pricing URL, refunds, telemetry yes/no).

##### Monetization implementation (full backend + activation UX shipped)

- ✅ **#330** `@mythxengine/license-kit` — Ed25519 sign + verify, canonical CBOR, `v1.<payload>.<sig>` wire format, storage adapters (Memory + WebStorage), `getLicenseStatus`/`activateLicense`/`isPaid`.
- ✅ **#331** `LicenseManager` + `licenses` SQLite table — UNIQUE on `checkout_session_id` for idempotent re-delivery, `COLLATE NOCASE` on email, audit-only (token never stored).
- ✅ **#332** `POST /api/license/issue` — Stripe Checkout webhook. Verifies sig, gates on `payment_status === "paid"` (also handles `async_payment_succeeded`), mints + persists + emails with anti-enumeration error handling.
- ✅ **#333** `LicenseActivationModal` + `UpsellTile` + `useLicense` hook — glyphkit-themed activation UX, ref-counted singleton refresh, `writeSeq`/`committedSeq` race guard, Zod env validation.
- ✅ **#334** First gate site — Generate-world button gated via `UpsellModal`, demo path renders upsell where the affordance would have been.
- ✅ **#335** STATUS + handoff 034 docs.
- ✅ **#341** `.claire/` gitignore + drop stray agent worktree.
- ✅ **#342** `POST /api/license/resend` — re-mint + re-email customer's license (deterministic CBOR means same payload → byte-identical token, no need to persist tokens). IP-rate-limited with periodic bucket sweep, masked-PII logs, full anti-enumeration parity (every error path returns the same 200 ok:true as the unknown-email path).
- ✅ **#343** `mythxengine://activate?token=...` URL-scheme handler — Tauri `tauri-plugin-deep-link`, web-side `LicenseDeepLinkProvider` + `LicenseDeepLinkActivationHost`, parser handles both URL forms, async-race-safe unmount, redacted logs.
- ✅ **#344** Server-side gate primitive — `requireLicense(req, gate)` for paid API routes. Reads `X-MythX-License` header, verifies via the kit (symmetric with the client), returns 402 with structured `{ error, gate, reason, upgrade }` body. `PaymentRequiredReason` discriminated union decoupled from the kit's internal error codes.

#### In flight (PRs)

None — all monetization PRs in this batch have landed.

#### Not yet started

##### Spec → implementation

These have specs but no PR yet. Each is a discrete chunk of work:

- **Tauri OS-keychain adapter** — replaces `WebStorageLicenseStorage` when running in the desktop shell. Needs `tauri-plugin-keyring` added to `apps/desktop/src-tauri/Cargo.toml` + a thin TS wrapper that picks itself when `window.__TAURI_INTERNALS__` is present. Mechanical; no design questions.
- **Desktop fetch wrapper** — attaches `X-MythX-License: <token>` to every request to a paid API route, so #344's `requireLicense` actually receives a header from real desktop clients. Pulls the token from the same storage adapter the activation modal uses.
- **Per-route opt-in for `requireLicense`** — wire #344's primitive on the actual paid endpoints (export, import, generate, image-gen). Each route is a 1-line opt-in following the pattern in `apps/web/src/lib/license/server.ts` JSDoc.
- **Remaining gate sites (UI)** — export-world-pack, import-world-pack, image-generation, multiplayer (when it ships), the two content caps. Each is a thin PR following the #334 pattern.
- **Email vendor wiring** — replace the stub in `apps/web/src/lib/license/email.ts` with a real backend. Currently throws `LicenseEmailConfigError` in production unless `LICENSE_EMAIL_ENABLED=true` is set, which both `/issue` and `/resend` already handle gracefully. **Not blocking current merge/train; requires vendor decision (Resend / Postmark / other) before production rollout — see Open product decisions.**
- **Email template** — warm-indie copy + HTML, vendor-agnostic since the stub falls through to console logging today.

##### Distribution

The runbook in `docs/desktop-release-setup.md` is comprehensive but hasn't been executed:

- **Apple Developer secrets** wired into the org's GitHub Actions secrets (cert + .p8 + Team ID — all in **Orbis** secret manager already, just needs piping).
- **Cloudflare R2 bucket** + custom domain `dl.mythxengine.com` mapped.
- **Tauri updater keypair** generated, public key embedded in `apps/desktop/src-tauri/tauri.conf.json`.
- **Replace `apps/desktop/.github/workflows/build-desktop.yml`** with the thin caller that uses the shared `release-tools/tauri-release.yml@v1` workflow.
- **First test tag** `v0.0.0-rc.1` to validate end-to-end.

##### Telemetry

`docs/telemetry-system-spec.md` is fully specced; no implementation yet:

- `packages/telemetry-schema/` (Zod allowlist, single source between client + relay)
- `packages/telemetry/` (client SDK with file-backed buffer)
- `apps/web/src/app/api/telemetry/route.ts` (relay route, IP stripping, PostHog forward)
- First-run consent screen
- 4 dashboards in PostHog
- Sentry integration via `tauri-plugin-sentry`

##### Multiplayer (deferred)

Multiplayer is a feature lock in the gate inventory but the actual
multiplayer UI hasn't shipped yet — gating it is moot until it
exists. The relay infrastructure decision (self-hosted vs P2P with
WebRTC) is also deferred per the project memory.

#### Open product decisions

None blocking current merge/train — all five questions from the spec §10 are answered.

The next batch of decisions is required before production rollout:

- Email vendor (Resend / Postmark / something else) — needed to activate `/issue` + `/resend` email delivery in prod
- Whether to gate "New Empty" world creation alongside "Generate" (currently only Generate is gated)
- Whether to ship telemetry consent in the first launch or wait for v0.2
- Stripe Product + Price setup (one product, two prices, `metadata.tier=lifetime`)

#### Operational reminders (monetization)

- Apple credentials live in **Orbis** secret manager (don't regenerate). See [`docs/desktop-release-setup.md`](./docs/desktop-release-setup.md) §3 for the in-repo retrieval path; the Orbis-specific paths/keys are mirrored in `handoffs/034-monetization-license-system.md` §"Things that will trip you up".
- Direct distribution only — no Mac App Store, no IAP wrapper.
- No hosted inference, ever. All LLM + image-gen runs on user hardware.
- Demo gates render the upsell where the gated affordance would have been, never just disable.
- License tokens are Ed25519-signed CBOR (~250 bytes), `v1.<payload>.<sig>`. **Never JWT.**
