/**
 * Server-side license enforcement primitive.
 *
 * Defense in depth on top of the UI gating: even if a demo client
 * spoofs its way past the upsell tiles (devtools, modified bundle,
 * outright fork), paid API routes refuse to do paid work without a
 * verified license header.
 *
 * Wire pattern:
 *
 *   import { requireLicense } from "@/lib/license/server";
 *
 *   export async function POST(req: NextRequest) {
 *     const gate = await requireLicense(req, "generate_new_world");
 *     if (gate instanceof NextResponse) return gate;  // 402 already filled in
 *     // gate is a verified LicenseStatus — proceed with paid work.
 *     return NextResponse.json({ ok: true });
 *   }
 *
 * Header contract:
 *
 *   X-MythX-License: v1.<base64-payload>.<base64-sig>
 *
 * The desktop app's fetch wrapper attaches this header on every
 * request to a paid route (see apps/desktop/... once the keychain
 * adapter lands). The web preview never has a license, so paid
 * routes 402 in browser previews — that's correct demo behavior.
 *
 * Security: the public key used here is the SAME key that the
 * desktop bundle inlines for client-side verify, so this is
 * symmetric. A token that activates the desktop app is the same
 * token that satisfies the server gate. No new key material.
 */

import type { Database } from "@mythxengine/storage";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { LicensePayload } from "@mythxengine/license-kit";
import { verifyLicense } from "@mythxengine/license-kit/verify";
import { countQuotaConsumed } from "@mythxengine/license-store";

/**
 * Reasons returned in the 402 body. Discriminated union — keeps the
 * public response contract stable independent of the kit's internal
 * `LicenseError.code` literals (those can change across kit versions
 * without breaking clients that switch on `reason`).
 */
export type PaymentRequiredReason =
  | "missing_license"
  | "unsupported_version"
  | "malformed"
  | "bad_signature"
  | "bad_payload"
  | "insufficient_tier"
  | "verify_failed";

/**
 * Translate the kit's LicenseError.code into our public reason. Any
 * unrecognized code falls through to "verify_failed" so a future
 * kit version that adds new codes degrades gracefully here rather
 * than leaking the new literal verbatim.
 */
const LICENSE_ERROR_REASON_MAP: Record<string, PaymentRequiredReason> = {
  UNSUPPORTED_VERSION: "unsupported_version",
  MALFORMED: "malformed",
  BAD_SIGNATURE: "bad_signature",
  BAD_PAYLOAD: "bad_payload",
};

/**
 * Zod schema for the public-key env var. Keeps env validation
 * consistent with the codebase pattern of "Zod at API boundaries"
 * and gives a structured error if the value is malformed (vs.
 * silently falling back to demo). 64 hex chars = Ed25519 raw key.
 */
const PublicKeySchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters (Ed25519 raw public key)");

/**
 * Duck-type check for `LicenseError`. Avoid `instanceof` here because
 * the test runner can resolve the kit's source AND its dist build to
 * two different class definitions in some configurations, which makes
 * the instanceof check silently fall through to the generic catch.
 * The shape (`.name === "LicenseError"` plus a known `code`) is
 * unambiguous and version-stable.
 */
function isLicenseError(err: unknown): err is { name: string; code: string; message: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { name?: unknown }).name === "LicenseError" &&
    typeof (err as { code?: unknown }).code === "string"
  );
}

/**
 * Outcome of `requireLicense`. Either the request is blessed (status
 * is a verified LicensePayload + the gate ID) or it's rejected with a
 * pre-filled `NextResponse` the route can `return` directly.
 */
export type LicenseGateResult = LicenseGatePass | NextResponse;

export interface LicenseGatePass {
  /** The verified LicensePayload from the request header. */
  readonly payload: LicensePayload;
  /** The gate ID this request was checked against (for downstream logging). */
  readonly gate: string;
}

/**
 * Gate IDs from the §6 inventory. Mirrored from the client-side
 * `GateId` union so the server + UI stay in lockstep. Kept as a
 * loose `string` at the function boundary so consumers can pass any
 * gate; the contract is "this is the reason we'd 402."
 */
export type ServerGateId =
  | "multiplayer"
  | "export_world_pack"
  | "import_world_pack"
  | "generate_new_world"
  | "create_blank_world"
  | "duplicate_world"
  | "edit_world_content"
  | "image_generation";

/**
 * Per-gate free-tier allowance for unlicensed installs. Demo users
 * get this many alive uses before the upsell takes over. The "alive"
 * count is derived from the `world_packs` table: each consumed slot
 * is represented by a row whose `quota_gate` column matches the gate
 * id, so deleting that pack naturally refunds the slot — see
 * packages/license-store/src/quota.ts and spec §6.
 *
 * `generate_new_world` is the only gate with a positive allowance:
 * one full bespoke generated world at any given time. Blank-world
 * creation and duplication are split off onto their own license-only
 * gates so a demo can't accidentally burn their generation slot on
 * an empty pack or a copy. Image gen / multiplayer / import / export
 * / edit_world_content all stay fully paid.
 */
export const FREE_QUOTAS = Object.freeze({
  multiplayer: 0,
  export_world_pack: 0,
  import_world_pack: 0,
  generate_new_world: 1,
  create_blank_world: 0,
  duplicate_world: 0,
  edit_world_content: 0,
  image_generation: 0,
} as const satisfies Record<ServerGateId, number>);

const HEADER_NAME = "x-mythx-license";

/**
 * Resolve the public key from env. Same env var the client uses
 * (NEXT_PUBLIC_LICENSE_PUBLIC_KEY) so the wire-format token verifies
 * symmetrically on both sides. Returns null on misconfig — the
 * caller must decide whether to fail open (demo allowed) or fail
 * closed (502/503).
 *
 * Cached per-process; rotate by redeploy.
 */
let cachedPublicKey: string | null | undefined = undefined;
function getPublicKey(): string | null {
  if (cachedPublicKey !== undefined) return cachedPublicKey;
  const raw = process.env.NEXT_PUBLIC_LICENSE_PUBLIC_KEY;
  if (!raw) {
    cachedPublicKey = null;
    return null;
  }
  const parsed = PublicKeySchema.safeParse(raw);
  if (!parsed.success) {
    console.error(
      `[license-server] NEXT_PUBLIC_LICENSE_PUBLIC_KEY is malformed (${
        parsed.error.issues[0]?.message ?? "invalid"
      }); treating as unset`
    );
    cachedPublicKey = null;
    return null;
  }
  cachedPublicKey = parsed.data;
  return cachedPublicKey;
}

/**
 * Read + verify the X-MythX-License header. Returns the verified
 * payload on success; returns a 402-filled NextResponse if the
 * request is unauthenticated or the token is invalid/expired.
 *
 * The 402 body explicitly names the gate so client error UI can
 * surface "this needs a paid license to <gate>" rather than just
 * "payment required."
 */
export async function requireLicense(
  // Accepts plain `Request` (Next route handlers receive this in some
  // shapes) as well as `NextRequest` (which extends Request) — we only
  // use `req.headers.get()`, so the broader type is sufficient and
  // keeps callers free of import-shuffling.
  req: Request,
  gate: ServerGateId
): Promise<LicenseGateResult> {
  const publicKey = getPublicKey();
  if (!publicKey) {
    // Misconfigured deploy: no public key means we can't verify
    // anything. Fail CLOSED — refuse to issue paid work — and 503
    // so the operator notices via Stripe-equivalent retries.
    console.error(`[license-server] gate=${gate}: public key unavailable`);
    return NextResponse.json({ error: "license_verifier_unavailable" }, { status: 503 });
  }

  const token = req.headers.get(HEADER_NAME);
  if (!token) {
    // No header means demo client (or browser preview, or bot probe).
    // 402 Payment Required is the correct semantic — this isn't an
    // auth bug, it's a tier gate.
    return paymentRequired(gate, "missing_license");
  }

  let payload: LicensePayload;
  try {
    payload = await verifyLicense(token.trim(), publicKey);
  } catch (err) {
    if (isLicenseError(err)) {
      // Specific verify failure — log code so support can correlate.
      console.warn(`[license-server] gate=${gate}: license invalid (${err.code})`);
      const reason = LICENSE_ERROR_REASON_MAP[err.code] ?? "verify_failed";
      return paymentRequired(gate, reason);
    }
    console.warn(`[license-server] gate=${gate}: verify threw unexpectedly:`, err);
    return paymentRequired(gate, "verify_failed");
  }

  // Defensive: the kit's verify already checks tier === "lifetime"
  // structurally, but multiplayer might gate at a higher tier later
  // and the server should be the source of truth on what each gate
  // requires. v1 has only "lifetime" — either you have it or you
  // don't, no per-gate differentiation yet.
  if (payload.tier !== "lifetime") {
    console.warn(`[license-server] gate=${gate}: license tier=${payload.tier} insufficient`);
    return paymentRequired(gate, "insufficient_tier");
  }

  return { payload, gate };
}

/**
 * "Quota pass" outcome — request was accepted because the install has
 * a free-tier slot left for this gate. The route handler is expected
 * to stamp `world_packs.quota_gate` (via `setPackQuotaGate` from
 * `@mythxengine/license-store`) inside the same SQLite transaction that
 * creates the new pack row. The pack itself is the receipt: a failed
 * write rolls back the stamp and refunds the slot, and deleting the
 * pack later naturally refunds it too. Don't burn quota
 * speculatively at gate-check time — a failed run would lock the
 * demo user out of their first impression.
 */
export interface LicenseGateQuotaPass {
  readonly viaQuota: true;
  readonly gate: ServerGateId;
  /** How many free uses remain AFTER this request (post-consume preview). */
  readonly remaining: number;
}

export type LicenseGateOrQuotaResult = LicenseGatePass | LicenseGateQuotaPass | NextResponse;

/**
 * Type guard — distinguishes a quota pass from a full license pass.
 * Callers use this to decide whether to call `consumeQuota` after
 * their gated work succeeds.
 */
export function isQuotaPass(
  result: LicenseGatePass | LicenseGateQuotaPass
): result is LicenseGateQuotaPass {
  return "viaQuota" in result && result.viaQuota === true;
}

/**
 * Like `requireLicense`, but also accepts requests that fall within
 * the install's free-tier quota for this gate (see `FREE_QUOTAS`).
 *
 * Decision tree:
 *   1. If a valid license header is present → full license pass.
 *   2. If no header AND `FREE_QUOTAS[gate] > 0` AND `usedCount < free`
 *      → quota pass (caller must consumeQuota on success).
 *   3. Otherwise → 402 Payment Required (same body as requireLicense).
 *
 * Other 402 reasons (`bad_signature`, `verify_failed`, etc.) bypass
 * the quota path entirely — only an honestly-unauthenticated demo
 * client gets a free slot. A spoofed/expired token doesn't.
 *
 * `db` is required so the quota counter can be read. Caller passes
 * the shared SQLite handle (see `getSharedDb` in apps/web).
 */
export async function requireLicenseOrQuota(
  req: Request,
  gate: ServerGateId,
  ctx: { db: Database }
): Promise<LicenseGateOrQuotaResult> {
  const result = await requireLicense(req, gate);
  if (!(result instanceof NextResponse)) {
    // Full license pass — quota irrelevant.
    return result;
  }

  const free = FREE_QUOTAS[gate] ?? 0;
  if (free <= 0) {
    return result;
  }

  // Only accept a quota fallback for the "honest demo" 402 — missing
  // license header. Bad signatures / verify failures stay rejected.
  const body = await peekResponseReason(result);
  if (body !== "missing_license") {
    return result;
  }

  let consumed: number;
  try {
    consumed = countQuotaConsumed(ctx.db, gate);
  } catch (err) {
    console.error(`[license-server] quota lookup failed for gate=${gate}:`, err);
    // Fail closed — if we can't read the count we can't enforce it,
    // and silently giving away free slots is worse than a transient 402.
    return result;
  }

  if (consumed >= free) {
    return result;
  }

  return {
    viaQuota: true,
    gate,
    remaining: Math.max(0, free - consumed - 1),
  };
}

/**
 * Read the structured `reason` from a 402 response we just produced.
 * The body is small JSON we own (see `paymentRequired`), so we can
 * safely re-parse it. Returns null if the response isn't shaped like
 * our 402 body — defensive in case of a future format change.
 */
async function peekResponseReason(res: NextResponse): Promise<string | null> {
  try {
    // .clone() so the original response body is still consumable by
    // the caller if they end up returning it.
    const cloned = res.clone();
    const json = (await cloned.json()) as { reason?: unknown };
    return typeof json.reason === "string" ? json.reason : null;
  } catch {
    return null;
  }
}

/**
 * Build a 402 Payment Required response with the same body shape as
 * the gate primitives. Exported for routes that detect a quota race
 * INSIDE their own transaction body (after the gate-time check has
 * already passed) and need to translate it into the same client-
 * facing error as a missing-license rejection.
 */
export function paymentRequiredResponse(
  gate: ServerGateId,
  reason: PaymentRequiredReason = "missing_license"
): NextResponse {
  return paymentRequired(gate, reason);
}

function paymentRequired(gate: ServerGateId, reason: PaymentRequiredReason): NextResponse {
  return NextResponse.json(
    {
      error: "payment_required",
      gate,
      reason,
      // Surface a structured upgrade hint so the desktop fetch wrapper
      // can pop the activation modal automatically, or the CLI client
      // can print a helpful "go here to buy" message.
      upgrade: {
        url: "https://mythxengine.com/pricing",
        scheme: "mythxengine://activate",
      },
    },
    { status: 402 }
  );
}

// ─── test helpers ───────────────────────────────────────────────────────────

/**
 * Test helper — reset the public-key cache so unit tests can swap
 * envs between cases. Production callers never need this.
 */
export function __resetServerGateCacheForTests(): void {
  cachedPublicKey = undefined;
}
