# License System — Issuance, Validation, Gating

**Status:** Spec only. Nothing implemented yet.

**Audience:** The next engineer building the runtime side of the lifetime-license rollout. Pairs with [`docs/desktop-release-setup.md`](./desktop-release-setup.md), which covers the build/sign/distribute pipeline. This doc covers what happens after the user pays.

**Decision context** (from [project_distribution_monetization](../README.md) memory):

- Direct-distributed signed/notarized desktop, no app stores.
- $29 lifetime / $19 early-bird, single tier.
- Lifetime = perpetual use of the version they bought + 1 year of updates included (Sketch / Tower pattern).
- No hosted inference — runs on user hardware (GPU rig, ML rig, Apple Silicon). Only ongoing infra is the marketing site, the Stripe webhook, and the eventual multiplayer relay.
- Demo gating = same binary, license check unlocks features.

The constraint that shapes everything: **fully offline after activation.** The app must be usable on a plane, in a basement, on a rig with no network. Phoning home for license validation is non-negotiable in the wrong direction — write once, verify offline.

---

## 1. Architecture overview

```
                       ┌──────────────────────┐
                       │ Stripe Checkout      │
                       │ ($19 / $29, one-time)│
                       └──────────┬───────────┘
                                  │ webhook
                                  ▼
            ┌──────────────────────────────────────────┐
            │ /api/license/issue (Next.js route)       │
            │  - verify Stripe signature               │
            │  - generate license id                   │
            │  - sign Ed25519 token (private key)      │
            │  - persist row to D1/Postgres            │
            │  - email token to customer               │
            └──────────────────────────────────────────┘
                                  │
                                  ▼
                 ┌────────────────────────────┐
                 │ User pastes token into     │
                 │ LicenseActivationModal     │
                 │ (or deep-link from email)  │
                 └──────────────┬─────────────┘
                                │
                                ▼
            ┌──────────────────────────────────────────┐
            │ Validation (kit, in-app)                 │
            │  - verify Ed25519 signature              │
            │    against embedded public key           │
            │  - check `updates_until` vs build date   │
            │  - store in OS keychain                  │
            └──────────────────────────────────────────┘
                                │
                                ▼
            ┌──────────────────────────────────────────┐
            │ App boot                                 │
            │  - read keychain                         │
            │  - re-verify signature (cheap)           │
            │  - publish licenseStatus() to UI gates   │
            └──────────────────────────────────────────┘
```

Server side is a single Next.js route + a database row. Client side is a small library that wraps Ed25519 verify + the OS keychain. Everything else is plain feature-gating against `licenseStatus()`.

---

## 2. Token format

**Format:** Compact, signed token. **Not JWT.** JWT brings a 200KB+ dependency tree, JSON parsing surface, and footguns (alg=none, weak HMAC defaults). Ed25519-signed binary payload is ~150 bytes, has zero parsing ambiguity, and the verification fits in 50 lines.

### Wire format (base64url, single line — emailable, paste-able)

```
v1.<base64url(payload)>.<base64url(signature)>
```

- `v1.` — version prefix. Lets us evolve the format later (`v2.` etc.) without making old tokens silently fail with a confusing error.
- `payload` — CBOR-encoded (compact, deterministic) record. CBOR over JSON because CBOR has canonical encoding and no whitespace ambiguity, which matters for signature stability.
- `signature` — Ed25519 signature over the raw payload bytes (not the base64url string).

### Payload schema

```typescript
interface LicensePayload {
  // Stable identifier for this license. UUIDv7 — lets us sort + revoke by ID.
  id: string;
  // Stripe customer ID — for support resends + audit trail.
  cust: string;
  // ISO date the customer paid.
  iat: string;
  // Tier slug. v1 has only "lifetime", but the field future-proofs tiering.
  tier: "lifetime";
  // Inclusive ISO date — versions built on or before this get free updates.
  // For "1 year of updates" lifetime: iat + 365d.
  updates_until: string;
  // Stripe Checkout session ID — debug aid, not load-bearing.
  ck: string;
}
```

Total signed payload is ~120 bytes. Whole token after base64 + signature is ~250 bytes.

### What the token does NOT contain

- **No machine ID, no hardware fingerprint.** We're not building activation-server hell. If we need anti-piracy later, add a periodic online recheck — don't make the offline path worse.
- **No customer email.** Stripe has it; the license record has it; the token doesn't need to leak it to anyone who happens to see the user's keychain entry.
- **No "feature flags" list.** Tier slug is the entitlement; the app maps tier → features. Keeps the token forward-compatible — adding a feature doesn't require reissuing tokens.

---

## 3. Server side — issuance

### 3.1 Stripe setup

- Create a Stripe Product + two Prices ($19 early-bird, $29 standard). Use a `metadata.tier=lifetime` on the product.
- Stripe Checkout configured in payment mode (one-time, not subscription).
- Webhook endpoint: `POST /api/license/issue` listening for `checkout.session.completed`.

### 3.2 The route (Next.js, App Router)

`apps/web/src/app/api/license/issue/route.ts` — sketch:

```typescript
import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { signLicense } from "@/lib/license/sign";
import { sendLicenseEmail } from "@/lib/license/email";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig!, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new NextResponse("bad signature", { status: 400 });
  }

  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  const session = event.data.object as Stripe.Checkout.Session;

  // Idempotency — Stripe re-delivers webhooks. The unique index on
  // checkout_session_id catches this; we return 200 to acknowledge.
  const existing = await db.license.findUnique({
    where: { checkoutSessionId: session.id },
  });
  if (existing) {
    return NextResponse.json({ ok: true, deduped: true });
  }

  const id = crypto.randomUUID(); // upgrade to UUIDv7 once Node's built-in lands
  const iat = new Date().toISOString();
  const updatesUntil = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

  const token = await signLicense({
    id,
    cust: session.customer as string,
    iat,
    tier: "lifetime",
    updates_until: updatesUntil,
    ck: session.id,
  });

  await db.license.create({
    data: {
      id,
      stripeCustomerId: session.customer as string,
      checkoutSessionId: session.id,
      email: session.customer_details?.email ?? null,
      tier: "lifetime",
      issuedAt: iat,
      updatesUntil,
      tokenLast4: token.slice(-8), // debug aid; we never store the full token
    },
  });

  await sendLicenseEmail({
    to: session.customer_details!.email!,
    token,
    customerName: session.customer_details?.name ?? null,
  });

  return NextResponse.json({ ok: true });
}
```

### 3.3 Signing

`apps/web/src/lib/license/sign.ts` — uses `crypto.sign('ed25519', ...)` from Node's built-in `crypto`. No npm dep.

```typescript
import { createPrivateKey, sign as cryptoSign } from "node:crypto";
import { encode as cborEncode } from "cbor2";

const privateKey = createPrivateKey({
  key: process.env.LICENSE_SIGNING_PRIVATE_KEY!, // PEM, multi-line
  format: "pem",
});

export async function signLicense(payload: LicensePayload): Promise<string> {
  const payloadBytes = cborEncode(payload);
  const signature = cryptoSign(null, payloadBytes, privateKey); // null algo = Ed25519
  return ["v1", base64url(payloadBytes), base64url(signature)].join(".");
}
```

### 3.4 Database row

Single table, no complex joins. Postgres or Cloudflare D1 — pick whatever the deploy target uses.

```sql
CREATE TABLE license (
  id                   TEXT PRIMARY KEY,         -- UUID
  stripe_customer_id   TEXT NOT NULL,
  checkout_session_id  TEXT NOT NULL UNIQUE,     -- idempotency guard
  email                TEXT,                     -- support resend
  tier                 TEXT NOT NULL,            -- 'lifetime'
  issued_at            TIMESTAMPTZ NOT NULL,
  updates_until        TIMESTAMPTZ NOT NULL,
  token_last4          TEXT NOT NULL,            -- debug aid
  revoked_at           TIMESTAMPTZ,              -- nullable, future use
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX license_email_idx ON license (email);
CREATE INDEX license_customer_idx ON license (stripe_customer_id);
```

> **The full token is never persisted.** If we needed to reissue we'd re-sign from the row, not look up the original. `token_last4` is just for "the customer says their token starts with X" support cases.

### 3.5 Resend endpoint

`POST /api/license/resend` — admin only or rate-limited public:

- Looks up by email
- Re-signs the same payload (deterministic CBOR + same key = identical token)
- Re-sends the email

This is what makes "I lost my license" support take 30 seconds.

---

## 4. Client side — the kit

Lives in `packages/license-kit/` initially (mythx-internal). When the second consumer needs it, lift to `@protolabsai/desktop-app-kit`. Shape the API now so extraction is mechanical.

### 4.1 Module surface

```typescript
// @protolabsai/desktop-app-kit/license

export type LicenseTier = "lifetime" | "demo";

export interface LicenseStatus {
  tier: LicenseTier;
  // null when tier === 'demo'
  id: string | null;
  // ISO date — versions BUILT after this no longer get free updates,
  // but the user can still RUN the version they have.
  updatesUntil: string | null;
  // True when the running app version was built after `updatesUntil`.
  // Demo mode is NOT "expired" — that's tier === 'demo'.
  expired: boolean;
  // Raw payload, for support / debug.
  payload: LicensePayload | null;
}

/** Read + verify the license from the OS keychain. Sync-safe to call repeatedly. */
export function getLicenseStatus(): Promise<LicenseStatus>;

/** Verify a token and write it to the keychain. Called by the activation modal. */
export function activateLicense(token: string): Promise<LicenseStatus>;

/** Wipe the keychain entry (for "deactivate this device" or testing). */
export function deactivateLicense(): Promise<void>;

/** Convenience for feature gates: returns true iff tier === 'lifetime' and !expired. */
export function isPaid(status: LicenseStatus): boolean;
```

### 4.2 Verification (the only crypto consumers see)

```typescript
import { verify as cryptoVerify, createPublicKey } from "node:crypto";
import { decode as cborDecode } from "cbor2";

// Embedded at build time. The build script reads the public key from
// LICENSE_PUBLIC_KEY env and inlines it as a constant — not loaded
// from disk at runtime, not fetchable, not patchable without a rebuild.
const PUBLIC_KEY_PEM = "__LICENSE_PUBLIC_KEY__"; // replaced by build

const publicKey = createPublicKey({ key: PUBLIC_KEY_PEM, format: "pem" });

export async function verifyLicense(token: string): Promise<LicensePayload> {
  if (!token.startsWith("v1.")) {
    throw new LicenseError("UNSUPPORTED_VERSION");
  }
  const [, payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) throw new LicenseError("MALFORMED");

  const payloadBytes = base64urlDecode(payloadB64);
  const signature = base64urlDecode(sigB64);

  if (!cryptoVerify(null, payloadBytes, publicKey, signature)) {
    throw new LicenseError("BAD_SIGNATURE");
  }

  return cborDecode(payloadBytes) as LicensePayload;
}
```

The only npm dep is `cbor2` (~30KB, no transitive deps). Everything else is Node built-ins or Tauri APIs.

### 4.3 Keychain storage (Tauri 2)

Use `tauri-plugin-stronghold` (the Tauri-blessed encrypted store) OR `tauri-plugin-keyring` (thin wrapper around macOS Keychain + Windows Credential Manager + Linux Secret Service). **Keyring is the right pick** — Stronghold is overkill for one ~250-byte token, and keyring uses platform-native secure storage that survives backups, syncs across devices via iCloud Keychain, etc.

```typescript
import { Store } from "tauri-plugin-keyring";

const KEYCHAIN_KEY = "studio.protolabs.mythx.license.v1";

async function readToken(): Promise<string | null> {
  return Store.get(KEYCHAIN_KEY);
}

async function writeToken(token: string): Promise<void> {
  await Store.set(KEYCHAIN_KEY, token);
}
```

Versioning the key (`...v1`) means a future format change can write to `...v2` without colliding, and a tiny migration step can move data forward.

### 4.4 Boot-time verification

```typescript
export async function getLicenseStatus(): Promise<LicenseStatus> {
  const token = await readToken();
  if (!token) return demoStatus();

  try {
    const payload = await verifyLicense(token);
    const buildDate = process.env.NEXT_PUBLIC_BUILD_DATE!; // injected at build
    const expired = new Date(buildDate) > new Date(payload.updates_until);
    return {
      tier: payload.tier,
      id: payload.id,
      updatesUntil: payload.updates_until,
      expired,
      payload,
    };
  } catch (err) {
    // Token in keychain but no longer verifies — treat as demo, log
    // (not throw) so the app still launches. User can re-activate.
    console.warn("[license] keychain token failed verification:", err);
    return demoStatus();
  }
}

function demoStatus(): LicenseStatus {
  return {
    tier: "demo",
    id: null,
    updatesUntil: null,
    expired: false,
    payload: null,
  };
}
```

---

## 5. Activation UX

Three entry paths, all calling `activateLicense(token)`:

1. **Email link.** The license email contains `mythxengine://activate?token=v1...` — Tauri 2 supports custom URL scheme registration via `tauri.conf.json`. Clicking opens the app, the URL handler grabs the token, calls `activateLicense`, shows a success toast.
2. **Paste modal.** "Already have a license?" link in the demo upsell shows a paste box. User pastes, click Activate, validate, store, success.
3. **First-run wizard.** New install → if no token in keychain → show the activation modal once, with "Try the demo" as the secondary action.

UI conventions for the modal:

- Token is a single line; show it in a monospace `<input>` — no "first 8 chars / last 8 chars" split, that's anti-paste.
- On verify failure show the error code (`BAD_SIGNATURE`, `MALFORMED`, etc.) so support tickets are debuggable.
- On verify success show a 1-line summary: "Lifetime license · updates included until <date>."

---

## 6. Demo gating contract

The whole point of this is feature gates being trivial to write. Pattern:

```typescript
// In any client component
import { useLicense } from '@/hooks/useLicense';
import { isPaid } from '@protolabsai/desktop-app-kit/license';

function MultiplayerLobbyButton() {
  const license = useLicense();
  if (!isPaid(license)) {
    return <UpsellTile feature="multiplayer" />;
  }
  return <PixelButton onClick={openLobby}>Open Lobby</PixelButton>;
}
```

`useLicense` is a `useSyncExternalStore` hook that reads the cached status (refreshed on `activateLicense` / `deactivateLicense` / app focus).

### Gate categories

Two flavors, applied differently:

**Feature locks** — render the upsell where the feature would have been. Demo cannot use:

- **Multiplayer** — lobby button shows an upsell tile, relay endpoints reject demo tokens.
- **World pack export / import** — export tiles + import drag-target both upsell.
- **World generation** — gated, but every install gets **one free custom-generated world** as a conversion lever (see "Free-tier quota" below). After that single bespoke world has been created, the "Generate World" CTA upsells.
- **Image generation** — every `generate_*_image` UI affordance upsells. This is the headline feature so the upsell needs to feel honest, not bait-and-switch — show it prominently in the demo onboarding so people know what they'd be paying for.

**Free-tier quota** — every install gets a small per-gate allowance before the upsell takes over. Currently:

- `generate_new_world` → **1 alive custom-generated world per install** (deleting the resulting pack refunds the slot — see "delete refunds" below).
- `create_blank_world`, `duplicate_world` → 0 (license-only; demos cannot create blank packs or duplicate existing ones, so they can't accidentally burn their generation slot on either).

The "consumed" count is derived from `world_packs.quota_gate` — each alive pack stamped with the gate id counts as one used slot. There's no separate counter table; the pack itself is the receipt. `requireLicenseOrQuota` in `apps/web/src/lib/license/server.ts` reads the count via `countQuotaConsumed` from `@mythxengine/license-store`. The free-tier rationale: the headline feature is bespoke world generation, and the demo's value prop is "you get to actually try it once" — not "you watch an upsell where the feature would have been."

**Delete refunds the slot.** When the demo user deletes their quota-backed pack, the `world_packs` row goes away and the count drops, so they can claim a fresh slot for a different generation. This is intentional — bad first attempts shouldn't lock a demo user out of the headline feature forever. The trade-off is that "alive" is the unit, not "ever generated" — but offline single-install installs don't need lifetime caps to prevent abuse (the marginal demo user isn't deleting + regenerating dozens of times for fun).

**Demo regen lockdown.** `/api/generate/start` hashes the (campaignSeed, tier, settings) tuple at quota-consume time and stores it on `world_packs.start_input_hash`. `/api/generate/run` validates incoming inputs against this hash for unlicensed callers — same inputs allow retries (legitimate failure recovery), different inputs 402. This blocks the "burn one slot, then regenerate forever with new seeds" loophole. Paid users always pass the license check first and aren't input-restricted.

The lockdown only works if the client sends the same tuple to both routes. The World Forge (`apps/web/src/app/(frontend)/generate/GeneratePageClient.tsx`) builds the `/start` body once, at submit, and replays that exact object plus `packId` as the `/run` body — it never re-reads the form in between. When the two bodies were assembled separately (#699), `/start` could send the default size and no style while `/run` sent the player's actual selections, so a demo player who changed either control got a 402 from `/run` — after `/start` had already consumed their one slot.

`image_generation` stays at quota=0: the demo can use generated images during the one free world IF the user has already configured their own image-gen backend (the engine just calls it), but the in-app image-gen UI controls (entity-image edit modal, regenerate buttons) stay paywalled.

**Content cap** — limit on what the demo can do with what's already there.

The app **ships with 4 bundled world packs** (selected to showcase the range — different genres / tones). Demo users can play **a maximum of 1 session per bundled world**, for 4 demo sessions total before they hit the wall. After 4 sessions (plus their one custom world) they're either bought in or bounced.

Treat the cap as a **hard cap with a friendly upsell at the boundary**, not a meter ticking down. Don't surface "1 session remaining" reminders during play. When the user tries to create a 2nd session in a bundled world (or starts a 5th session anywhere), show the upsell modal with the bundled-worlds reasoning ("you've played each starter world once, the full version unlocks unlimited play").

### Concrete gate inventory

| Gate site                             | Type    | Demo behavior                                                           | Where                                                                    |
| ------------------------------------- | ------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Multiplayer lobby + join              | feature | upsell tile in place of the lobby UI; join links 410 with a message     | components/multiplayer/Lobby.tsx                                         |
| Export world pack (JSON / archive)    | feature | upsell modal on click                                                   | components/world-browser/Export.tsx                                      |
| Import world pack                     | feature | upsell modal on file drop / picker                                      | components/world-library/ImportButton.tsx                                |
| Generate new world                    | feature | one alive generated pack FREE per install; deleting it refunds the slot | app/(frontend)/worlds/page.tsx                                           |
| Create blank world (POST /api/worlds) | feature | upsell modal on click — does NOT consume the demo's generation slot     | components/world-library/CreateWorldDialog.tsx                           |
| Duplicate world                       | feature | upsell modal on click — does NOT consume the demo's generation slot     | components/world-library/WorldCardActions.tsx                            |
| Image gen — scene / portrait / item   | feature | upsell on every `show*Image` button + `generate_*_image` MCP call       | components/world-browser/EntityImageEditModal.tsx + image-gen call sites |
| Session creation, 2nd in same world   | content | upsell on the 2nd `create_session` for any bundled world                | api/worlds/[id]/sessions/route.ts                                        |
| Session creation, demo total > 4      | content | belt-and-suspenders cap: 5th session anywhere also upsells              | same route                                                               |

The app ships with the 4 bundled worlds plus a free quota of one custom generation. After the free generation has been claimed, `Generate new world` 402s and the front-end shows the upsell.

> Marketing copy should mirror this list verbatim. The "what does the demo NOT include" page on `mythxengine.com/pricing` is just the right column above.

---

## 7. Key generation + management

### 7.1 Generate the keypair (one-time)

```bash
# Outside any repo. Store the private key in 1Password / Bitwarden vault.
openssl genpkey -algorithm Ed25519 -out license-private.pem
openssl pkey -in license-private.pem -pubout -out license-public.pem

cat license-public.pem
# -----BEGIN PUBLIC KEY-----
# MCowBQYDK2VwAyEA...
# -----END PUBLIC KEY-----
```

### 7.2 Where each key lives

| Key           | Lives                                                           | Rotation                 |
| ------------- | --------------------------------------------------------------- | ------------------------ |
| Private (PEM) | `LICENSE_SIGNING_PRIVATE_KEY` env on web backend                | Multi-step — see §7.3    |
| Public (PEM)  | `LICENSE_PUBLIC_KEY` env at app build time, inlined into bundle | Tied to private rotation |

### 7.3 Key rotation (rare, but plan for it)

Hopefully never, but if the private key ever leaks:

1. Generate a new keypair.
2. Backend: keep the old private key around to **re-sign** existing customers' tokens with the new key (so we don't lock anyone out).
3. App side: ship a new build whose embedded public key supports BOTH the old and new keys (verify against either).
4. Wait until 95% of installs are on the new build (3-6 months).
5. Drop the old key from new builds.

The `v1.` token prefix gives us room to introduce a `v2.` format that includes a key ID, so future rotations don't require dual-verification logic. Worth implementing now if rotation feels likely.

---

## 8. What we deliberately don't do

- **Hardware-bound activation.** No machine UUID hashing, no "transfer license to new computer" support flow. The audience (TTRPG GMs running ML rigs) self-selects against piracy effort, and lifetime + reasonable price kills the marginal pirate.
- **Online recheck.** First version verifies offline only. If churn from leaked keys becomes a real signal, add an opt-in periodic recheck.
- **Subscription complexity.** No Stripe Subscriptions, no proration, no dunning. Lifetime + 1 year of updates only.
- **In-app purchase wrapper.** Direct distribution = direct Stripe; no Apple/Google IAP.
- **Refund automation.** Stripe dashboard refund + manual revoke (set `revoked_at` on the row + ship the revocation list in the next build, if/when needed).

---

## 9. Build order for implementation

1. **Generate keypair, store private key as `LICENSE_SIGNING_PRIVATE_KEY` env** on the deploy target. Public key as `LICENSE_PUBLIC_KEY`.
2. **`packages/license-kit/`** with the verify + keychain + status surface (§4). Add a `tauri-plugin-keyring` dependency to `apps/desktop`. Test in isolation with hand-signed tokens.
3. **Backend signing helper + Stripe webhook route** (§3). Test with Stripe CLI replay events; verify a synthetic token can round-trip through the kit.
4. **One real gate.** Pick the easiest (probably `ExportWorldButton`) and gate it. Verify the upsell tile renders correctly in demo mode.
5. **Activation modal + URL scheme handler** (§5). Test the email flow end-to-end with a sandbox Stripe payment.
6. **One-page gate inventory** (§6) — write the list, decide each one.
7. **Wire the rest of the gates** against the inventory.
8. **Email template** for the license delivery — plain HTML, doesn't need much.
9. **Resend endpoint + admin tooling** (§3.5).

Steps 1-4 are the MVP — once those work, you can take a real $19 payment from a real Stripe account and have a real license activate a real feature in a real build.

---

## 10. Resolved product decisions

All five open questions from the original draft have answers; recording them here so the next engineer doesn't reopen them.

| Question         | Decision                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gate boundaries  | Feature locks: multiplayer, world pack export/import, world generation, image generation. Content cap: 4 bundled worlds × 1 session each = 4 demo sessions total. See §6 inventory.                                                                                                                                                             |
| Email tone       | **Warm-indie.** A couple of sentences of context + a community link, not Linear/Sublime terse-pro. Template lives at `apps/web/src/lib/license/email-template.tsx` (TODO).                                                                                                                                                                      |
| Pricing-page URL | `https://mythxengine.com/pricing` — upsell tiles deep-link here.                                                                                                                                                                                                                                                                                |
| Refund policy    | **No refunds.** Reason: offline-verifiable lifetime tokens can't be cleanly revoked post-purchase without a phone-home enforcement layer the local-first design explicitly avoids. State this on the pricing page + license email; build trust through transparency, not policy. (14-day window was considered + rejected for the same reason.) |
| Demo telemetry   | **Yes — full telemetry.** Production-ready, expansion-ready, viral-ready. Anonymous, opt-out-able, no user content. **This is the only thing in the whole stack that phones home**, so it gets its own spec — see [`docs/telemetry-system-spec.md`](./telemetry-system-spec.md) (TODO).                                                         |

The §9 build order is now fully unblocked except step 8 (email template) which depends on the warm-indie copy being written. Steps 1-4 can begin immediately.
