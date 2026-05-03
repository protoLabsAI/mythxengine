# Telemetry System — Anonymous Product Analytics

**Status:** Spec only. Nothing implemented yet.

**Audience:** The next engineer building the telemetry stack. Pairs with [`docs/license-system-spec.md`](./license-system-spec.md) — the license decision in §10 is "yes, full telemetry," and this is what that means.

**Decision context:**

- Local-first desktop app, runs on user hardware, no hosted inference.
- Lifetime license (no recurring revenue signal).
- "Going viral" is a stated goal — we need a real funnel and real cohort/retention measurement, not a pageview counter.
- Telemetry is **the only thing in the whole stack that phones home** (after license activation, which is one-shot). That fact shapes every privacy decision below.

The constraint that shapes everything: **the user must trust this, or they bounce.** TTRPG GMs running ML rigs are exactly the audience that will read your privacy page and check what packets leave their machine. Get the trust story right and the telemetry is a competitive advantage. Get it wrong and you're "that AI app that exfiltrates your campaign notes."

---

## 1. What we measure (and why)

Three categories. Every event must fall into one of these — if it doesn't, it doesn't ship.

### 1.1 Funnel + conversion

How does someone go from install → demo → paid?

- `app_installed` (first run, before any UI shown)
- `demo_started` (no license in keychain on boot)
- `bundled_world_opened` (with `world_slug` enum, e.g. `"the-drowned-cathedral"`)
- `demo_session_started`
- `gate_hit` (with `gate_id` enum from the license-spec §6 inventory)
- `pricing_page_opened` (Tauri intercepts the deep-link, can attribute the source)
- `license_activated`
- `paid_session_started`

Together these answer: where are people dropping off in the demo? Which gate converts highest? Which bundled world makes them pull out the credit card?

### 1.2 Feature adoption + engagement

What features get used, in what order, by what cohort?

- `world_generated` (with `genre` enum, `entity_count` bucketed)
- `image_generated` (with `kind` = `scene | portrait | item`, `latency_ms` bucketed)
- `tool_invoked` (with `tool_name` from the MCP tool catalog — no inputs, no outputs)
- `session_played` (with `duration_minutes` bucketed, `npc_interactions` bucketed)
- `multiplayer_session_started` (when it ships)
- `world_pack_exported` / `world_pack_imported`

Bucketing matters: send `60-90` not `73`, `5-10` not `7`. Bucketed numbers can't fingerprint individual users back to specific sessions.

### 1.3 Health + reliability

When does the app crash, when does it lag?

- `crash` (with `phase` enum: `boot`, `world_gen`, `session`, `image_gen`, `multiplayer`)
- `slow_operation` (with `operation` enum, `latency_ms` bucketed > 5s)
- `tool_failed` (with `tool_name`, `error_class` enum)
- `update_check_failed`, `update_install_failed`

Crash reporting belongs in **Sentry** (or equivalent), not the product-analytics pipeline — different storage shape, different aggregation needs. The product-analytics events above just count "did a crash happen" so we can see crash-rate cohorts in the funnel; the actual stack traces and breadcrumbs go to Sentry.

### What we never send

- Any user content. Worlds, sessions, prompts, character names, NPC dialogue, images. Nothing. Ever.
- Any unbucketed numeric field that could fingerprint a specific session.
- IP address (server strips before storage; see §3.3).
- File paths from the user's machine.
- LLM provider URLs or API keys (since users supply their own).
- The license token itself (the license `id` is a stable identifier we DO send — see §3.4 for the linkage rationale).

---

## 2. Architecture

```
┌────────────────────────────────────┐
│ Desktop app (Tauri)                │
│  - generate anon device id (1×)    │
│  - buffer events in memory         │
│  - flush on N events OR M minutes  │
│  - drop the buffer if user opts out│
└──────────────┬─────────────────────┘
               │ POST /api/telemetry (batched)
               ▼
┌────────────────────────────────────┐
│ apps/web /api/telemetry route      │
│  - validate shape (Zod)            │
│  - strip IP, drop on opt-out flag  │
│  - forward to PostHog (server-side)│
└──────────────┬─────────────────────┘
               │ PostHog client SDK
               ▼
┌────────────────────────────────────┐
│ PostHog (cloud or self-hosted)     │
│  - cohort analysis                 │
│  - funnel + retention queries      │
│  - dashboards                      │
└────────────────────────────────────┘

      Crashes get sent here instead:
┌────────────────────────────────────┐
│ Sentry (via tauri-plugin-sentry)   │
└────────────────────────────────────┘
```

### Why this shape

- **Server-side relay (`/api/telemetry`) instead of direct-from-client to PostHog.** Three reasons: (1) we strip IP at the relay so PostHog never sees it, (2) we can change vendor without shipping a new desktop binary, (3) we can rate-limit / drop abusive clients without exposing the analytics endpoint directly.
- **Batching.** Events buffer in memory and flush every 5 min or 50 events, whichever first. Reduces network chatter (important on metered connections) and groups bursts (e.g. world generation emits ~10 events; one HTTP call is plenty).
- **PostHog over Plausible/Mixpanel.** PostHog is open-source, self-hostable, strong on product-analytics queries (funnels, cohorts, retention) which is exactly the shape we need for "viral readiness." Plausible is web-page-focused; Mixpanel is great but proprietary + expensive at scale.
- **Sentry as a peer, not a parent.** Crashes have a fundamentally different storage shape (stack traces, source maps, deduplication by exception class) than product events. Don't try to pipe one into the other.

---

## 3. Privacy story

Three layers — each is non-negotiable.

### 3.1 Opt-out, with intentional friction

- **Default: opt-in to telemetry**, but with a **first-run consent screen** that's specifically not a click-through.
- The screen explains in plain English: what we collect (3 example events shown), what we don't (worlds, sessions, prompts), and why ("so we can see which features matter and which gates convert"). Two buttons of equal weight: "Help us improve" and "No thanks."
- Settings has a toggle that flips this any time, takes effect on next event flush.
- Opting out **wipes the in-memory buffer immediately** and stops generating new events at the source. No "send the queued ones first."

This pattern (opt-in but with a real explanation, equal-weight buttons) consistently produces ~70% opt-in rates in indie desktop apps and zero anti-tracking blowback. The dark-pattern alternative ("Telemetry is on. Disable it 6 menus deep.") gets you written up on Hacker News.

### 3.2 Anonymous device ID

- On first run, generate a UUID. Store in the app data dir (`~/Library/Application Support/studio.protolabs.mythx/device-id`), NOT the keychain.
- This ID is the only stable identifier we send. It's local, never seen by anyone outside the user's machine + our PostHog instance.
- Reinstalling the app generates a new ID — that's intentional. The cohort losing/regaining IDs is small enough not to bias funnel math, and the "wipe my data by reinstalling" guarantee is more valuable than perfect retention.
- The ID is **not** linked to the license `id` in PostHog by default — see §3.4 for the linkage tradeoff.

### 3.3 Server-side stripping

The `/api/telemetry` relay (apps/web Next.js route):

- Reads `X-Forwarded-For` only to enforce rate limits, **never** logs or stores it.
- Drops the request entirely if the `opt_out: true` flag is present in the body (defense in depth — even if a buggy client somehow sends events after opt-out).
- Validates the event shape with Zod against an explicit allowlist. Anything not in the allowlist is dropped silently with a warn log (so we notice if we forgot to update the allowlist after shipping a new event).
- Forwards to PostHog using the **server-side ingest API** with a fresh request. PostHog never sees the user's IP because Cloudflare-hosted Pages doesn't forward source IP to the PostHog SDK by default.

### 3.4 The license-link tradeoff (decide before shipping)

We **could** include `license_id` (UUID, not the token) in events from licensed installs. Lets us answer questions like "which features predict that someone activates within a week?" and "do paid users hit certain gates that demo users don't?"

We **could not** — keep paid + demo populations strictly separate at the analytics layer.

**Recommend: include `license_id`.** Reasoning: the license id is already a UUID with no PII (Stripe customer id is in our DB, not the analytics store), and the funnel math is dramatically more useful with the linkage. Document the linkage explicitly on the privacy page.

If we ever want to ship to EU / get a SOC 2 audit, this becomes a thing to revisit. Default to including it now; revisit when we have a reason to drop it.

---

## 4. Event schema

All events share an envelope. Vendor-specific properties (PostHog `$lib`, etc.) are added by the relay, not the client.

```typescript
interface TelemetryEvent {
  // Stable per-install UUID, generated on first run.
  device_id: string;
  // Optional — present iff licensed and license-link is enabled (see §3.4).
  license_id?: string;
  // App version.
  app_version: string; // e.g. "0.2.1"
  // Platform.
  platform: "darwin" | "win32" | "linux";
  // Monotonic clock at event creation, ISO. Server timestamps separately.
  occurred_at: string;
  // Event name from the §1 catalog.
  event: string;
  // Event-specific properties. Always typed via Zod schema in the relay.
  // Numeric fields MUST be bucketed — see §1.2.
  props: Record<string, string | number | boolean | null>;
}

interface TelemetryBatch {
  events: TelemetryEvent[];
  // True if user has opted out — we still send so the relay can confirm
  // the opt-out and drop the batch (gives us a "current opt-out rate"
  // signal without per-event tracking of opt-outs).
  opt_out: boolean;
  // Timestamp of the flush.
  flushed_at: string;
}
```

### Zod allowlist

Live next to the relay, exported from a single file the desktop app also consumes (so the schemas stay in sync):

```typescript
// packages/telemetry-schema/src/events.ts
import { z } from "zod";

export const eventSchemas = {
  app_installed: z.object({}),

  demo_started: z.object({}),

  bundled_world_opened: z.object({
    world_slug: z.enum([
      "the-drowned-cathedral",
      "station-arroyo",
      // ...the 4 bundled world slugs
    ]),
  }),

  demo_session_started: z.object({
    world_slug: z.string(), // bundled OR generated; we don't enum here
  }),

  gate_hit: z.object({
    gate_id: z.enum([
      "multiplayer",
      "export_world_pack",
      "import_world_pack",
      "generate_new_world",
      "image_generation",
      "second_session_in_bundled_world",
      "fifth_demo_session_total",
    ]),
  }),

  // ... etc for every event in §1
} as const;

export type EventName = keyof typeof eventSchemas;
```

The desktop app's emit function takes `(name: EventName, props: z.infer<typeof eventSchemas[name]>)` so misshapen events fail at compile time, not at runtime in the relay.

---

## 5. Backend

### 5.1 The relay route

`apps/web/src/app/api/telemetry/route.ts` — sketch:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { eventSchemas } from "@protolabsai/telemetry-schema";
import { posthog } from "@/lib/posthog-server";

const batchSchema = z.object({
  events: z.array(
    z.object({
      device_id: z.string().uuid(),
      license_id: z.string().uuid().optional(),
      app_version: z.string(),
      platform: z.enum(["darwin", "win32", "linux"]),
      occurred_at: z.string().datetime(),
      event: z.string(),
      props: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])),
    })
  ),
  opt_out: z.boolean(),
  flushed_at: z.string().datetime(),
});

export async function POST(req: NextRequest) {
  // Rate limit by IP (not stored). 100 batches / hour / IP is plenty.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  if (!(await rateLimit.check(`tlm:${ip}`))) {
    return new NextResponse("rate limited", { status: 429 });
  }

  const body = await req.json();
  const parsed = batchSchema.safeParse(body);
  if (!parsed.success) {
    return new NextResponse("bad shape", { status: 400 });
  }

  if (parsed.data.opt_out) {
    // Drop the batch entirely. Return 200 so the client doesn't retry.
    return NextResponse.json({ ok: true, dropped: "opt_out" });
  }

  const accepted: number[] = [];
  for (let i = 0; i < parsed.data.events.length; i++) {
    const evt = parsed.data.events[i];
    const schema = eventSchemas[evt.event as keyof typeof eventSchemas];
    if (!schema) continue; // unknown event — drop silently, log warn server-side
    const propsParsed = schema.safeParse(evt.props);
    if (!propsParsed.success) continue;

    posthog.capture({
      distinctId: evt.license_id ?? evt.device_id,
      event: evt.event,
      properties: {
        ...propsParsed.data,
        $set_once: { device_id: evt.device_id },
        app_version: evt.app_version,
        platform: evt.platform,
        $time: evt.occurred_at,
      },
    });
    accepted.push(i);
  }

  return NextResponse.json({ ok: true, accepted: accepted.length });
}
```

### 5.2 Vendor: PostHog

- **Self-hosted vs cloud.** Start with PostHog Cloud (~free up to 1M events/mo, then ~$0.0001/event). Migrate to self-hosted only if cost becomes a real signal. Self-hosting PostHog is non-trivial — it's a proper service with Postgres + ClickHouse + Kafka.
- The relay uses PostHog's Node SDK with a server-side API key (lives in `POSTHOG_API_KEY` env). Client never sees the key.

### 5.3 Sentry for crashes

Separate workstream:

- `tauri-plugin-sentry` in the Tauri app (registers a panic handler + native crash reporter)
- Sentry project per app (mythx-desktop, future apps get their own)
- DSN injected at build time (no secret — Sentry DSNs are public-ish)
- Source map upload from the release pipeline (release-tools workflow, after sign+notarize, before publish)

Crashes also emit a `crash` event to PostHog (§1.3) so the funnel can show crash-affected cohorts, but the actual stack traces stay in Sentry.

---

## 6. Client side

### 6.1 The emit API

```typescript
// packages/telemetry/src/index.ts (eventually @protolabsai/desktop-app-kit/telemetry)

import type { EventName, EventProps } from "@protolabsai/telemetry-schema";

export interface Telemetry {
  emit<N extends EventName>(name: N, props: EventProps<N>): void;
  flush(): Promise<void>;
  setLicenseId(id: string | null): void;
  setOptOut(optOut: boolean): void;
}

export function createTelemetry(opts: {
  endpoint: string;
  appVersion: string;
  platform: "darwin" | "win32" | "linux";
  initialOptOut?: boolean;
}): Telemetry;
```

Exposed to consumers as a singleton via React context (`useTelemetry`) and as a plain function for non-React call sites (MCP tool handlers, agent hooks).

### 6.2 Buffering + flush

- In-memory queue capped at 200 events (drop oldest if full — better than blocking the UI).
- Auto-flush triggers: every 5 minutes OR every 50 events OR on app shutdown (best-effort `beforeunload` style — we don't block exit on the network).
- Flush writes the batch to `~/Library/Application Support/studio.protolabs.mythx/telemetry-buffer.jsonl` first, then attempts the POST. On success, removes the file. On failure, keeps it for the next retry. Survives crashes + offline periods.
- Bounded retry: 3 attempts with exponential backoff, then drop the batch. We're not building a guaranteed-delivery analytics pipeline; missing 0.5% of events is fine.

### 6.3 First-run consent

Renders before any other UI. Component lives at `apps/web/src/components/onboarding/TelemetryConsent.tsx`:

```tsx
<OnboardingScreen>
  <h1>Help us improve MythX Engine?</h1>

  <p>
    We collect anonymous usage data so we can see which features matter and where people get stuck.
    Three example events:
  </p>

  <ul>
    <li>
      <code>bundled_world_opened</code> — which starter world you tried.
    </li>
    <li>
      <code>gate_hit</code> — which paid feature you ran into.
    </li>
    <li>
      <code>session_played</code> — how long the session was, bucketed (e.g. "30-60 min").
    </li>
  </ul>

  <p>
    We never send your worlds, your sessions, your character notes, or anything you've typed.{" "}
    <a href="/privacy">Full privacy details.</a>
  </p>

  <ButtonGroup>
    <PixelButton onClick={() => setConsent(true)}>Help us improve</PixelButton>
    <PixelButton variant="secondary" onClick={() => setConsent(false)}>
      No thanks
    </PixelButton>
  </ButtonGroup>
</OnboardingScreen>
```

Equal-weight buttons (same size, same prominence) — that's what makes this an honest opt-in instead of a dark pattern.

---

## 7. The dashboards we'll actually look at

Before we ship, sketch the PostHog dashboards we want to wake up to. Keeps the event design honest — if a dashboard can't be built from the events listed in §1, the event list is wrong.

### 7.1 Acquisition + funnel

- New installs / day, week, month
- Funnel: `app_installed` → `demo_started` → `bundled_world_opened` → `demo_session_started` → `gate_hit` → `pricing_page_opened` → `license_activated`
- Drop-off rate at each stage, broken by platform + by which bundled world they tried

### 7.2 Conversion

- Of `demo_started` users in cohort X (week of install), what % activated a license within 7 days? 30 days? 90 days?
- Which `gate_id` immediately precedes `pricing_page_opened` most often? (= our highest-converting gate)
- Which bundled world is most associated with conversion?

### 7.3 Engagement (paid users)

- Sessions per paid user per week
- Feature adoption: % of paid users who used image-gen / multiplayer / world-gen in the last 30 days
- Retention curve: paid users still active at day 7 / 30 / 90

### 7.4 Reliability

- Crash rate (crashes / session) by platform + version
- Tool failure rate by `tool_name`
- p95 latency for `image_generated`, `world_generated`

If all four dashboards exist on launch day, the funnel is observable end-to-end. If we can't answer question X about user behavior in the first month, the spec is wrong — go back to §1 and add the event we need.

---

## 8. Build order

1. **Vendor + secrets.** Sign up for PostHog Cloud, generate a server-side API key, store as `POSTHOG_API_KEY` (and `POSTHOG_HOST` for self-hosted later). Sign up for Sentry, create a project, store the DSN.
2. **`packages/telemetry-schema/`** — the Zod allowlist (§4). No deps except zod. Published nowhere yet; consumed by the desktop client + the relay route from the same monorepo.
3. **`/api/telemetry` relay route** (§5.1). Test with a synthetic batch via `curl`. Verify rate limiting. Verify opt-out drops the batch. Verify PostHog receives the events.
4. **`packages/telemetry/`** — client SDK (§6.1) with buffering, flush, file-backed queue. Test in isolation against a local relay.
5. **First-run consent screen** (§6.3). Plus settings toggle. Plus the privacy page (`/privacy` on the marketing site).
6. **Wire 3 events end-to-end**: `app_installed`, `demo_started`, `gate_hit`. Verify they land in PostHog with correct properties. **This is the MVP.**
7. **Wire the rest of the §1 catalog.**
8. **Build the §7 dashboards** in PostHog. If anything from §7.1-§7.4 isn't answerable, file a follow-up to add the missing event.
9. **Sentry integration** via `tauri-plugin-sentry`. Source-map upload added to the release-tools workflow.

Steps 1-6 are the MVP — the funnel works end-to-end, even if only 3 events flow. Adding more events after that is mechanical.

---

## 9. What we deliberately don't do

- **Session replay.** Don't even consider it. Crosses every privacy line we've drawn.
- **Heatmaps / interaction recording.** Same.
- **A/B testing infrastructure.** Out of scope until we have enough volume to A/B test anything meaningful (probably 10K+ MAU).
- **Real-time streaming dashboards.** PostHog updates within minutes; that's plenty for a desktop app's funnel cadence.
- **Cross-app correlation.** If we ship a second protoLabs desktop app later, it gets its own PostHog project. We don't try to track users across apps.
- **Marketing-site analytics in this spec.** Plausible / GA on `mythxengine.com` is a separate decision; this doc is desktop-app telemetry only.

---

## 10. Followups

- **Rate-limit infra in the relay.** Pseudo-coded above as `rateLimit.check(...)` — needs a real implementation. Cloudflare Workers KV or Upstash Redis. Cheap.
- **PostHog → exports.** Set up weekly CSV export to S3/R2 once event volume justifies it (defense against vendor lock-in + makes ad-hoc analysis easier).
- **Privacy page.** Markdown page on `mythxengine.com/privacy` that mirrors §1 + §3 verbatim. Should be human-readable, not legalese.
- **Migration path to self-hosted PostHog.** Document when we'd flip (cost > $X/mo) and what the migration steps would be.
- **Multi-app extraction.** When app #2 needs telemetry, lift `packages/telemetry-schema` and `packages/telemetry` into `@protolabsai/desktop-app-kit/telemetry`. The relay route stays per-app (different secrets, different PostHog projects).
