import { generateUniqueJoinCode } from "./join-code";
/** Durable, owner-scoped solo setup. No asynchronous work runs inside a transaction. */
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createEmptySession, type SessionState } from "@mythxengine/types";
import { getDb, type Database } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { issueSessionToken, setSessionCookie } from "@/lib/session-token";
import { addSessionCharacter, SetupCharacterSchema } from "./character";

const OWNER_HEADER = "x-mythx-setup-owner";
const Id = z.string().uuid();
const Plan = z
  .object({
    sessionId: Id,
    name: z.string().min(1).max(100),
    worldPackId: z.string().min(1),
    setupCharacters: z.array(SetupCharacterSchema).min(1).max(20),
  })
  .strict()
  .refine(
    ({ setupCharacters }) =>
      setupCharacters[0].isPlayer &&
      setupCharacters.slice(1).every((c) => !c.isPlayer) &&
      new Set(setupCharacters.map((c) => c.characterId)).size === setupCharacters.length
  );
type SetupPlan = z.infer<typeof Plan>;
interface SetupRow {
  owner_hash: string;
  status: "pending" | "canceled" | "completed";
  plan: string | null;
  state: string | null;
}
class SetupRejected extends Error {
  constructor(readonly status: number) {
    super("Setup unavailable");
  }
}
export function hasSetupOwner(request: Request): boolean {
  return request.headers.has(OWNER_HEADER);
}
function owner(request: Request): string {
  const parsed = Id.safeParse(request.headers.get(OWNER_HEADER));
  if (!parsed.success) throw new SetupRejected(400);
  return createHash("sha256").update(parsed.data).digest("hex");
}
function row(db: Database, sessionId: string): SetupRow | undefined {
  return db
    .prepare("SELECT owner_hash, status, plan, state FROM session_setups WHERE session_id = ?")
    .get(sessionId) as SetupRow | undefined;
}
function exists(db: Database, sessionId: string): boolean {
  return db.prepare("SELECT id FROM sessions WHERE id = ?").get(sessionId) != null;
}
function owned(db: Database, sessionId: string, ownerHash: string): SetupRow {
  const setup = row(db, sessionId);
  if (!setup) throw new SetupRejected(404);
  if (setup.owner_hash !== ownerHash) throw new SetupRejected(409);
  if (setup.status === "canceled") throw new SetupRejected(404);
  if (setup.status === "completed") {
    // IDs may be reused by normal APIs after deletion. An old setup must not
    // issue authority for a different incarnation that happens to share its ID.
    const published = db
      .prepare(
        "SELECT json_extract(state, '$.worldState.soloSetupId') AS setup_id FROM sessions WHERE id = ?"
      )
      .get(sessionId) as { setup_id: string | null } | undefined;
    const staged = JSON.parse(setup.state!) as SessionState;
    if (!published || published.setup_id !== staged.worldState?.soloSetupId)
      throw new SetupRejected(404);
  }
  return setup;
}
function responseError(error: unknown): NextResponse {
  if (!(error instanceof SetupRejected)) throw error;
  return NextResponse.json({ error: "Setup unavailable" }, { status: error.status });
}

export function setupSessionResponse(request: Request, body: unknown): NextResponse {
  try {
    const ownerHash = owner(request);
    const result = Plan.safeParse(body);
    if (!result.success) throw new SetupRejected(400);
    const plan = result.data;
    const db = getDb(DB_PATH);
    db.transaction(() => {
      const existing = row(db, plan.sessionId);
      if (existing) {
        const setup = owned(db, plan.sessionId, ownerHash);
        if (setup.plan !== JSON.stringify(plan)) throw new SetupRejected(409);
        return;
      }
      if (exists(db, plan.sessionId)) throw new SetupRejected(409);
      const state = createEmptySession(plan.sessionId, plan.name);
      state.worldPackId = plan.worldPackId;
      state.worldState = { ...state.worldState, soloSetupId: randomUUID() };
      db.prepare(
        "INSERT INTO session_setups (session_id, owner_hash, status, plan, state, created_at) VALUES (?, ?, 'pending', ?, ?, ?)"
      ).run(
        plan.sessionId,
        ownerHash,
        JSON.stringify(plan),
        JSON.stringify(state),
        new Date().toISOString()
      );
    })();
    return NextResponse.json({ sessionId: plan.sessionId, worldPackId: plan.worldPackId });
  } catch (error) {
    return responseError(error);
  }
}

export function setupCharacterResponse(
  request: Request,
  sessionId: string,
  body: unknown
): NextResponse {
  try {
    const ownerHash = owner(request);
    const result = SetupCharacterSchema.safeParse(body);
    if (!result.success) throw new SetupRejected(400);
    const character = result.data;
    const db = getDb(DB_PATH);
    db.transaction(() => {
      const setup = owned(db, sessionId, ownerHash);
      const plan = JSON.parse(setup.plan!) as SetupPlan;
      const expected = plan.setupCharacters.find((c) => c.characterId === character.characterId);
      if (!expected || JSON.stringify(expected) !== JSON.stringify(character))
        throw new SetupRejected(409);
      const state = JSON.parse(setup.state!) as SessionState;
      if (state.characters[character.characterId]) return;
      if (setup.status !== "pending") throw new SetupRejected(409);
      const updated = addSessionCharacter(db, state, character);
      db.prepare("UPDATE session_setups SET state = ? WHERE session_id = ?").run(
        JSON.stringify(updated),
        sessionId
      );
    })();
    return NextResponse.json({ characterId: character.characterId, sessionId });
  } catch (error) {
    return responseError(error);
  }
}

export async function setupTokenResponse(
  request: Request,
  sessionId: string,
  body: unknown
): Promise<NextResponse> {
  try {
    const ownerHash = owner(request);
    const result = z.object({ playerId: Id }).strict().safeParse(body);
    if (!result.success) throw new SetupRejected(400);
    const { playerId } = result.data;
    const db = getDb(DB_PATH);
    function ready(): SetupRow {
      const setup = owned(db, sessionId, ownerHash);
      const plan = JSON.parse(setup.plan!) as SetupPlan;
      const state = JSON.parse(setup.state!) as SessionState;
      if (
        plan.setupCharacters[0].characterId !== playerId ||
        plan.setupCharacters.some((c) => !state.characters[c.characterId])
      )
        throw new SetupRejected(409);
      return setup;
    }
    ready();
    // Minting may await crypto. Cancellation can win here; recheck under the
    // transaction before publishing anything or sending the cookie.
    const token = await issueSessionToken({
      sessionId,
      playerId,
      characterId: playerId,
      isHost: true,
      role: "pc",
    });
    const response = NextResponse.json({ ok: true, playerId, isHost: true, claimed: false });
    setSessionCookie(response, token, request);
    db.transaction(() => {
      const setup = ready();
      if (setup.status === "completed") return;
      if (exists(db, sessionId)) throw new SetupRejected(409);
      const state = JSON.parse(setup.state!) as SessionState;
      state.metadata.updatedAt = new Date().toISOString();
      state.worldState = { ...state.worldState, joinCode: generateUniqueJoinCode(db) };
      db.prepare(
        "INSERT INTO sessions (id, name, world_pack_id, state, revision, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)"
      ).run(
        sessionId,
        state.metadata.name,
        state.worldPackId!,
        JSON.stringify(state),
        state.metadata.createdAt,
        state.metadata.updatedAt
      );
      db.prepare("UPDATE session_setups SET status = 'completed' WHERE session_id = ?").run(
        sessionId
      );
    })();
    return response;
  } catch (error) {
    return responseError(error);
  }
}

export function cancelSetupResponse(request: Request, sessionId: string): NextResponse {
  try {
    const ownerHash = owner(request);
    if (!Id.safeParse(sessionId).success) throw new SetupRejected(400);
    const db = getDb(DB_PATH);
    db.transaction(() => {
      const setup = row(db, sessionId);
      if (setup) {
        if (setup.owner_hash !== ownerHash) throw new SetupRejected(409);
        if (setup.status === "completed") return;
        db.prepare(
          "UPDATE session_setups SET status = 'canceled', state = NULL, plan = NULL WHERE session_id = ?"
        ).run(sessionId);
      } else {
        if (exists(db, sessionId)) throw new SetupRejected(409);
        db.prepare(
          "INSERT INTO session_setups (session_id, owner_hash, status, created_at) VALUES (?, ?, 'canceled', ?)"
        ).run(sessionId, ownerHash, new Date().toISOString());
      }
    })();
    return NextResponse.json({ ok: true, sessionId });
  } catch (error) {
    return responseError(error);
  }
}
