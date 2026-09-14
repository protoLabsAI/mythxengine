/**
 * In-memory stand-in for the routes new-game setup calls, with the same
 * contracts as the real handlers: POST /api/sessions (409 on a taken id),
 * POST /api/sessions/:id/characters (404 on a missing session, 409 on a
 * taken character id), POST /api/sessions/:id/token, and DELETE
 * /api/sessions/:id. It records every request body, so tests assert on
 * what was actually sent rather than on what the UI displayed.
 *
 * Faults are one-shot and matched by operation, so a test can fail a
 * specific step once and then watch the retry.
 */

export type SetupOp = "session" | "character" | "companion" | "token";

export type Fault =
  /** Answer with this status (and body); nothing is stored. */
  | { kind: "status"; status: number; body?: unknown }
  /** The request never completes; nothing is stored. */
  | { kind: "network" }
  /** Stored, but the response is lost on the way back. */
  | { kind: "lost-response" }
  /** Stored, answered 200 with this body instead of the real one. */
  | { kind: "malformed"; body: unknown }
  /** Never answers until the request is aborted. */
  | { kind: "hang" };

export interface RecordedRequest {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  keepalive: boolean;
  signal: AbortSignal | null;
  owner: string | null;
}

interface StoredCharacter {
  id: string;
  name: string;
  archetypeId: string;
  isPlayer: boolean;
  playstyle?: string;
}

interface StoredSession {
  id: string;
  name: string;
  worldPackId: string;
  characters: Map<string, StoredCharacter>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export class FakeSetupServer {
  readonly requests: RecordedRequest[] = [];
  readonly sessions = new Map<string, StoredSession>();
  readonly setups = new Map<
    string,
    { owner: string; body?: string; complete: boolean; canceled: boolean }
  >();
  /** Answer for GET /api/worlds/:id/name-suggestions. */
  nameSuggestions: string[] = [];
  private faults: Array<{ op: SetupOp; name?: string; fault: Fault }> = [];

  /** Fail the next request for `op` (optionally only for a named character). */
  failNext(op: SetupOp, fault: Fault, options: { name?: string } = {}): this {
    this.faults.push({ op, name: options.name, fault });
    return this;
  }

  /** Recorded setup requests (session routes only), in order. */
  setupRequests(): RecordedRequest[] {
    return this.requests.filter((r) => r.path.startsWith("/api/sessions"));
  }

  /** Recorded requests for one operation, in order. */
  requestsFor(op: SetupOp): RecordedRequest[] {
    return this.requests.filter((r) => this.opOf(r) === op);
  }

  private opOf(req: Pick<RecordedRequest, "method" | "path" | "body">): SetupOp | null {
    if (req.method !== "POST") return null;
    if (req.path === "/api/sessions") return "session";
    if (/^\/api\/sessions\/[^/]+\/characters$/.test(req.path)) {
      return req.body?.isPlayer === false ? "companion" : "character";
    }
    if (/^\/api\/sessions\/[^/]+\/token$/.test(req.path)) return "token";
    return null;
  }

  private takeFault(req: RecordedRequest): Fault | null {
    const op = this.opOf(req);
    if (!op) return null;
    const i = this.faults.findIndex(
      (f) => f.op === op && (f.name === undefined || f.name === req.body?.name)
    );
    if (i === -1) return null;
    const [{ fault }] = this.faults.splice(i, 1);
    return fault;
  }

  readonly fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input), "http://mythx.test");
    const method = (init.method ?? "GET").toUpperCase();
    const signal = init.signal ?? null;
    const body =
      typeof init.body === "string" && init.body.length > 0
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : null;
    const req: RecordedRequest = {
      method,
      path: url.pathname,
      body,
      keepalive: init.keepalive === true,
      signal,
      owner: new Headers(init.headers).get("x-mythx-setup-owner"),
    };

    if (signal?.aborted) throw signal.reason;
    this.requests.push(req);

    const fault = this.takeFault(req);
    if (fault?.kind === "hang") {
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    if (fault?.kind === "network") throw new TypeError("Failed to fetch");
    if (fault?.kind === "status") return json(fault.body ?? { error: "Injected" }, fault.status);

    const response = this.handle(req);
    if (fault?.kind === "lost-response") throw new TypeError("Failed to fetch");
    if (fault?.kind === "malformed") return json(fault.body, 200);
    return response;
  };

  private handle(req: RecordedRequest): Response {
    const { method, path, body, owner } = req;
    const setupPath = path.match(/^\/api\/sessions\/([^/]+)\/setup$/);
    if (method === "DELETE" && setupPath) {
      const id = setupPath[1];
      const setup = this.setups.get(id);
      if (!owner || (setup && setup.owner !== owner) || (!setup && this.sessions.has(id)))
        return json({}, 409);
      if (!setup?.complete) {
        this.setups.set(id, { owner, canceled: true, complete: false });
        this.sessions.delete(id);
      }
      return json({ ok: true, sessionId: id });
    }

    if (method === "GET" && /^\/api\/worlds\/[^/]+\/name-suggestions$/.test(path)) {
      return json({ suggestions: this.nameSuggestions });
    }

    if (method === "POST" && path === "/api/sessions") {
      const sessionId = body?.sessionId;
      const name = body?.name;
      const worldPackId = body?.worldPackId;
      if (
        typeof sessionId !== "string" ||
        !UUID.test(sessionId) ||
        typeof name !== "string" ||
        name.length < 1 ||
        name.length > 100 ||
        typeof worldPackId !== "string" ||
        worldPackId.length < 1
      ) {
        return json({ error: "Invalid request body" }, 400);
      }
      const setup = this.setups.get(sessionId);
      if (owner && setup) {
        if (setup.owner !== owner) return json({}, 409);
        if (setup.canceled) return json({}, 404);
        if (setup.body !== JSON.stringify(body)) return json({}, 409);
        return json({ sessionId, name, worldPackId });
      }
      if (this.sessions.has(sessionId)) {
        return json({ error: "Session already exists" }, 409);
      }
      if (owner)
        this.setups.set(sessionId, {
          owner,
          body: JSON.stringify(body),
          complete: false,
          canceled: false,
        });
      this.sessions.set(sessionId, { id: sessionId, name, worldPackId, characters: new Map() });
      return json({ sessionId, name, worldPackId, joinCode: "ABC234" });
    }

    const sessionMatch = path.match(/^\/api\/sessions\/([^/]+)(\/characters|\/token)?$/);
    if (!sessionMatch) throw new TypeError(`Unhandled request: ${method} ${path}`);
    const [, sessionId, sub] = sessionMatch;
    const session = this.sessions.get(sessionId);
    const setup = this.setups.get(sessionId);
    if (owner && (!setup || setup.canceled)) return json({}, 404);
    if (owner && setup?.owner !== owner) return json({}, 409);

    if (method === "DELETE" && !sub) {
      if (!session) return json({ error: "Session not found" }, 404);
      this.sessions.delete(sessionId);
      return json({ ok: true, sessionId });
    }

    if (method === "POST" && sub === "/characters") {
      const name = body?.name;
      const archetypeId = body?.archetypeId;
      const requestedId = body?.characterId;
      if (
        typeof name !== "string" ||
        name.length < 1 ||
        name.length > 100 ||
        typeof archetypeId !== "string" ||
        archetypeId.length < 1 ||
        (requestedId !== undefined && (typeof requestedId !== "string" || !UUID.test(requestedId)))
      ) {
        return json({ error: "Invalid request body" }, 400);
      }
      if (!session) return json({ error: "Session not found" }, 404);
      const characterId = typeof requestedId === "string" ? requestedId : crypto.randomUUID();
      if (owner && setup?.body) {
        const plan = JSON.parse(setup.body) as { setupCharacters: Array<Record<string, unknown>> };
        const expected = plan.setupCharacters.find((c) => c.characterId === characterId);
        if (
          !expected ||
          Object.keys({ ...expected, ...body }).some((key) => expected[key] !== body?.[key])
        )
          return json({}, 409);
        if (session.characters.has(characterId)) return json({ characterId, sessionId });
      }
      if (session.characters.has(characterId)) {
        return json({ error: "Character already exists" }, 409);
      }
      const isPlayer = body?.isPlayer !== false;
      session.characters.set(characterId, {
        id: characterId,
        name,
        archetypeId,
        isPlayer,
        playstyle: typeof body?.playstyle === "string" ? body.playstyle : undefined,
      });
      return json({ characterId, sessionId, name, archetypeId, isPlayer });
    }

    if (method === "POST" && sub === "/token") {
      if (!session) return json({ error: "Session not found" }, 404);
      const playerId = body?.playerId;
      const player = typeof playerId === "string" ? session.characters.get(playerId) : undefined;
      if (!player || !player.isPlayer) {
        return json({ error: "Player not found in session" }, 404);
      }
      if (setup) setup.complete = true;
      return json({ ok: true, playerId, isHost: true, claimed: false });
    }

    throw new TypeError(`Unhandled request: ${method} ${path}`);
  }
}
