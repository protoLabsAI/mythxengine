/**
 * Solo new-game setup — the requests the wizard makes between "Start
 * Adventure" and the play surface, and what makes them safe to retry.
 *
 * Required operations. Every one must be confirmed, in order, before the
 * wizard redirects into play:
 *
 *   1. `session`   POST /api/sessions
 *   2. `character` POST /api/sessions/:id/characters — the player's
 *   3. `companion` POST /api/sessions/:id/characters — one per AI companion
 *                  the player asked for (they chose them; a game without
 *                  them is not the game they set up)
 *   4. `token`     POST /api/sessions/:id/token — the host cookie that makes
 *                  this browser the session's host
 *
 * Optional operations, whose failure never blocks play: name suggestions
 * (a blank name falls back to the class name) and the sessionStorage
 * display-name cache.
 *
 * "Confirmed" means the server answered 2xx with a body that names what
 * was asked for — the same session id, the same character id. A 2xx that
 * doesn't is `malformed`, not success.
 *
 * Retries are idempotent. An attempt picks every id up front — the session
 * id and one character id per character — and a retry replays the same
 * ids. Confirmed operations are skipped. An operation whose outcome is
 * unknown (no response, a 5xx, a malformed reply) is re-sent, and the
 * server's 409 for an id this attempt already sent means the earlier send
 * landed: nothing is created twice. Characters are created one at a time;
 * the characters route read-modify-writes the session.
 *
 * An attempt that will not be finished — the player changed their choices,
 * or left the wizard — is discarded with DELETE /api/sessions/:id, so an
 * unfinished game does not linger as a broken save.
 *
 * See docs/dev/new-game-setup.md.
 */

import { z } from "zod";
import type { PartyMember, PlaystyleOption } from "./types";

/** A required setup operation, as the player would name it. */
export type SoloSetupStep = "session" | "character" | "companion" | "token";

/**
 * Why a required operation was not confirmed. Fixed categories: the
 * server's own error text is never shown, and none of them is a claim
 * about quota, credentials or accounts.
 */
export type SoloSetupFailureReason =
  /** No response — the request never completed. */
  | "network"
  /** The server answered 5xx. */
  | "server"
  /** The server answered 4xx. */
  | "rejected"
  /** 2xx, but the body didn't confirm what was asked for. */
  | "malformed"
  /** A later step found the session gone; a retry starts a fresh game. */
  | "session-lost"
  /** A fault in the wizard itself, not a server answer. */
  | "unexpected";

/** What an attempt has confirmed so far — a retry keeps all of it. */
export interface SoloSetupSaved {
  session: boolean;
  character: boolean;
  /** Companions confirmed so far. */
  companions: number;
  /** Companions the plan asks for. */
  companionsPlanned: number;
}

/** Why the last "Start Adventure" did not reach play. */
export interface SoloSetupFailure {
  step: SoloSetupStep;
  reason: SoloSetupFailureReason;
  /** HTTP status, when the server answered. Safe to show; the body is not. */
  status: number | null;
  /** The companion's name, when `step` is `companion`. */
  companionName: string | null;
  saved: SoloSetupSaved;
}

/** One character the setup will create. */
export interface SoloSetupCharacterPlan {
  name: string;
  archetypeId: string;
}

/** One AI companion the setup will create. */
export interface SoloSetupCompanionPlan extends SoloSetupCharacterPlan {
  playstyle: PlaystyleOption;
}

/** Exactly what setup will create — every name already resolved. */
export interface SoloSetupPlan {
  worldPackId: string;
  sessionName: string;
  player: SoloSetupCharacterPlan;
  companions: SoloSetupCompanionPlan[];
}

/** One required operation within an attempt — each companion is its own. */
export type SoloSetupOperation = "session" | "character" | `companion:${number}` | "token";

/**
 * One run of setup against one session id: the plan, the ids it creates,
 * and which operations have been sent and confirmed. `runSoloSetup`
 * records progress on it in place, which is what lets a retry resume.
 */
export interface SoloSetupAttempt {
  readonly plan: SoloSetupPlan;
  readonly sessionId: string;
  readonly characterId: string;
  /** Parallel to `plan.companions`. */
  readonly companionIds: readonly string[];
  /** Operations sent at least once, whether or not an answer came back. */
  readonly sent: Set<SoloSetupOperation>;
  /** Operations the server has confirmed. */
  readonly confirmed: Set<SoloSetupOperation>;
  /** A later step found the session gone. Cannot be resumed. */
  sessionLost: boolean;
}

/**
 * Raised by `runSoloSetup` when a required operation is not confirmed.
 * Cancellation is not a failure: an aborted run rejects with the signal's
 * AbortError instead.
 */
export class SoloSetupError extends Error {
  constructor(readonly failure: SoloSetupFailure) {
    super(`Solo setup stopped at ${failure.step}: ${failure.reason}`);
    this.name = "SoloSetupError";
  }
}

/**
 * Resolve the wizard's choices into a plan. `playerName` is the name after
 * suggestions or fallback; a companion without a usable custom name is
 * called by its class.
 */
export function planSoloSetup(input: {
  worldPackId: string;
  playerName: string;
  playerArchetypeId: string;
  party: { enabled: boolean; members: readonly PartyMember[] };
}): SoloSetupPlan {
  const members = input.party.enabled ? input.party.members : [];
  return {
    worldPackId: input.worldPackId,
    sessionName: `${input.playerName}'s Adventure`,
    player: { name: input.playerName, archetypeId: input.playerArchetypeId },
    companions: members.map((member) => ({
      name: member.customName?.trim() || member.archetypeName,
      archetypeId: member.archetypeId,
      playstyle: member.playstyle ?? "tactical",
    })),
  };
}

function sameCharacter(a: SoloSetupCharacterPlan, b: SoloSetupCharacterPlan): boolean {
  return a.name === b.name && a.archetypeId === b.archetypeId;
}

/** Whether two plans would create the same game. */
export function sameSoloSetupPlan(a: SoloSetupPlan, b: SoloSetupPlan): boolean {
  return (
    a.worldPackId === b.worldPackId &&
    a.sessionName === b.sessionName &&
    sameCharacter(a.player, b.player) &&
    a.companions.length === b.companions.length &&
    a.companions.every(
      (companion, i) =>
        sameCharacter(companion, b.companions[i]) &&
        companion.playstyle === b.companions[i].playstyle
    )
  );
}

/**
 * A v4 UUID — the id format the session and character routes require.
 * `crypto.randomUUID` exists only in secure contexts (not plain http on a
 * LAN address), where `getRandomValues` still does.
 */
export function newSetupId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Start a fresh attempt at `plan`, choosing every id it will create. */
export function startSoloSetupAttempt(
  plan: SoloSetupPlan,
  newId: () => string = newSetupId
): SoloSetupAttempt {
  return {
    plan,
    sessionId: newId(),
    characterId: newId(),
    companionIds: plan.companions.map(() => newId()),
    sent: new Set(),
    confirmed: new Set(),
    sessionLost: false,
  };
}

/**
 * Whether a retry of `plan` can pick up `attempt` where it stopped. Only
 * the same plan against a session that still exists can — anything else
 * is a different game and needs a fresh attempt.
 */
export function canResumeSoloSetup(attempt: SoloSetupAttempt, plan: SoloSetupPlan): boolean {
  return !attempt.sessionLost && sameSoloSetupPlan(attempt.plan, plan);
}

export interface SoloSetupTransport {
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

interface Operation {
  key: SoloSetupOperation;
  step: SoloSetupStep;
  url: string;
  body: Record<string, unknown>;
  /** The 2xx body that confirms this operation. */
  confirms: z.ZodType<unknown>;
  /** Whether a 409 on a re-send means an earlier send landed. */
  exclusive: boolean;
  companionName: string | null;
}

function operations(attempt: SoloSetupAttempt): Operation[] {
  const { plan, sessionId, characterId } = attempt;
  const characters = `/api/sessions/${sessionId}/characters`;
  return [
    {
      key: "session",
      step: "session",
      url: "/api/sessions",
      body: { sessionId, name: plan.sessionName, worldPackId: plan.worldPackId },
      confirms: z.object({
        sessionId: z.literal(sessionId),
        worldPackId: z.literal(plan.worldPackId),
      }),
      exclusive: true,
      companionName: null,
    },
    {
      key: "character",
      step: "character",
      url: characters,
      body: {
        characterId,
        name: plan.player.name,
        archetypeId: plan.player.archetypeId,
        isPlayer: true,
      },
      confirms: z.object({ characterId: z.literal(characterId), sessionId: z.literal(sessionId) }),
      exclusive: true,
      companionName: null,
    },
    ...plan.companions.map((companion, i): Operation => {
      const companionId = attempt.companionIds[i];
      return {
        key: `companion:${i}`,
        step: "companion",
        url: characters,
        body: {
          characterId: companionId,
          name: companion.name,
          archetypeId: companion.archetypeId,
          isPlayer: false,
          playstyle: companion.playstyle,
        },
        confirms: z.object({
          characterId: z.literal(companionId),
          sessionId: z.literal(sessionId),
        }),
        exclusive: true,
        companionName: companion.name,
      };
    }),
    {
      key: "token",
      step: "token",
      url: `/api/sessions/${sessionId}/token`,
      body: { playerId: characterId },
      confirms: z.object({ ok: z.literal(true), playerId: z.literal(characterId) }),
      // Re-minting the host cookie is harmless; there is nothing to adopt.
      exclusive: false,
      companionName: null,
    },
  ];
}

/** What `attempt` has confirmed so far. */
function soloSetupSaved(attempt: SoloSetupAttempt): SoloSetupSaved {
  const companionsPlanned = attempt.plan.companions.length;
  if (attempt.sessionLost) {
    return { session: false, character: false, companions: 0, companionsPlanned };
  }
  return {
    session: attempt.confirmed.has("session"),
    character: attempt.confirmed.has("character"),
    companions: attempt.plan.companions.filter((_, i) => attempt.confirmed.has(`companion:${i}`))
      .length,
    companionsPlanned,
  };
}

function fail(
  attempt: SoloSetupAttempt,
  op: Operation,
  reason: SoloSetupFailureReason,
  status: number | null
): SoloSetupError {
  return new SoloSetupError({
    step: op.step,
    reason,
    status,
    companionName: op.companionName,
    saved: soloSetupSaved(attempt),
  });
}

async function perform(
  attempt: SoloSetupAttempt,
  op: Operation,
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined
): Promise<void> {
  if (attempt.confirmed.has(op.key)) return;
  signal?.throwIfAborted();

  const resend = attempt.sent.has(op.key);
  attempt.sent.add(op.key);

  let response: Response;
  try {
    response = await fetchImpl(op.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(op.body),
      signal,
    });
  } catch (err) {
    signal?.throwIfAborted();
    console.error(`[solo-setup] ${op.key} request failed:`, err);
    throw fail(attempt, op, "network", null);
  }

  // Our own earlier send of this id landed; the answer just never got back.
  if (response.status === 409 && resend && op.exclusive) {
    attempt.confirmed.add(op.key);
    return;
  }

  if (!response.ok) {
    // Past the first step, a 404 means the session this attempt built is
    // gone (deleted elsewhere). Nothing it confirmed can be trusted.
    if (response.status === 404 && op.step !== "session") {
      attempt.sessionLost = true;
      throw fail(attempt, op, "session-lost", 404);
    }
    throw fail(attempt, op, response.status >= 500 ? "server" : "rejected", response.status);
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    signal?.throwIfAborted();
    throw fail(attempt, op, "malformed", response.status);
  }
  if (!op.confirms.safeParse(body).success) {
    throw fail(attempt, op, "malformed", response.status);
  }
  attempt.confirmed.add(op.key);
}

/**
 * Run every required operation `attempt` has not yet confirmed, in order,
 * stopping at the first that is not confirmed. Resolves only when all of
 * them are. Rejects with `SoloSetupError`, or with the signal's AbortError
 * when aborted.
 */
export async function runSoloSetup(
  attempt: SoloSetupAttempt,
  { fetch: fetchImpl = fetch, signal }: SoloSetupTransport = {}
): Promise<void> {
  for (const op of operations(attempt)) {
    await perform(attempt, op, fetchImpl, signal);
  }
}

/** Whether `attempt` has confirmed every required operation. */
export function isSoloSetupComplete(attempt: SoloSetupAttempt): boolean {
  return operations(attempt).every((op) => attempt.confirmed.has(op.key));
}

/**
 * Best-effort removal of an attempt that will not be finished. Deletes
 * the session if one may exist — characters live inside it. Never throws;
 * a failed delete leaves an unfinished save, not a broken wizard. The
 * request is `keepalive` so it outlives the page that abandoned it.
 */
export async function discardSoloSetup(
  attempt: SoloSetupAttempt,
  { fetch: fetchImpl = fetch }: { fetch?: typeof fetch } = {}
): Promise<void> {
  if (!attempt.sent.has("session")) return;
  try {
    await fetchImpl(`/api/sessions/${attempt.sessionId}`, { method: "DELETE", keepalive: true });
  } catch (err) {
    console.error("[solo-setup] Could not discard unfinished session:", err);
  }
}

/**
 * The failure to show for anything `runSoloSetup` threw. A `SoloSetupError`
 * carries its own; anything else is a fault in the wizard, pinned to the
 * first operation that was still outstanding.
 */
export function soloSetupFailureFrom(
  err: unknown,
  attempt: SoloSetupAttempt | null
): SoloSetupFailure {
  if (err instanceof SoloSetupError) return err.failure;
  const pending = attempt ? operations(attempt).find((op) => !attempt.confirmed.has(op.key)) : null;
  return {
    step: pending?.step ?? "session",
    reason: "unexpected",
    status: null,
    companionName: pending?.companionName ?? null,
    saved: attempt
      ? soloSetupSaved(attempt)
      : { session: false, character: false, companions: 0, companionsPlanned: 0 },
  };
}

/** Player-facing copy for a setup failure. */
export interface SoloSetupFailureCopy {
  title: string;
  detail: string;
  /** What is kept, and what a retry will and won't do. */
  kept: string;
  /** Step, category and status — safe to show and useful to quote. */
  diagnostic: string;
}

const REASON_DETAIL: Record<SoloSetupFailureReason, string> = {
  network:
    "The game server didn't answer. Check that MythxEngine is still running, then try again.",
  server: "The game server ran into a problem saving it. Try again in a moment.",
  rejected: "The game server turned the request down. Check your choices, then try again.",
  malformed:
    "The game server's reply didn't confirm it, so setup stopped before starting play. Try again.",
  "session-lost":
    "The game session disappeared partway through setup. Try again to build a fresh one.",
  unexpected: "Something went wrong in the setup wizard. Try again.",
};

function failureTitle(failure: SoloSetupFailure): string {
  switch (failure.step) {
    case "session":
      return "Couldn't create the game session";
    case "character":
      return "Couldn't create your character";
    case "companion":
      return `Couldn't add ${failure.companionName ?? "a companion"} to your party`;
    case "token":
      return "Couldn't link this browser to the new game";
  }
}

function keptLine({ reason, saved }: SoloSetupFailure): string {
  if (reason === "session-lost") {
    return "Your choices are still here.";
  }
  if (!saved.session) {
    return "Nothing is saved yet. Your choices are still here.";
  }
  const parts = ["the game session"];
  if (saved.character) parts.push("your character");
  if (saved.companionsPlanned > 0 && saved.companions > 0) {
    parts.push(
      saved.companions === saved.companionsPlanned
        ? `your ${saved.companions === 1 ? "companion" : "companions"}`
        : `${saved.companions} of ${saved.companionsPlanned} companions`
    );
  }
  return (
    `Already saved: ${parts.join(", ")}. Try again finishes the rest without creating anything ` +
    "twice; leaving or changing your choices discards this unfinished game."
  );
}

function failureDetail(failure: SoloSetupFailure): string {
  const detail = REASON_DETAIL[failure.reason];
  // A companion is the one required operation the player can simply drop.
  if (failure.step === "companion" && failure.reason !== "session-lost") {
    return `${detail} Or leave ${failure.companionName ?? "them"} out of your party.`;
  }
  return detail;
}

export function describeSoloSetupFailure(failure: SoloSetupFailure): SoloSetupFailureCopy {
  const answer = failure.status === null ? "no answer" : `HTTP ${failure.status}`;
  return {
    title: failureTitle(failure),
    detail: failureDetail(failure),
    kept: keptLine(failure),
    diagnostic: `${failure.step} · ${failure.reason} · ${answer}`,
  };
}
