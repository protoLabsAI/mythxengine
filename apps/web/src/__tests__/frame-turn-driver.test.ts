/**
 * Frame turn driver CLI (br-3kh.6). Exercises the pure parts (parser,
 * classifier, turn plan, summary) and the turn loop against a scripted
 * fetch — no HTTP, no server, no LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_INPUTS,
  OPENING_TURN_LABEL,
  QUEUE_FULL_MAX_ATTEMPTS,
  QUEUE_FULL_RETRY_BASE_MS,
  QUEUE_FULL_RETRY_MAX_MS,
  USAGE,
  classifyTurnResponse,
  cycleInputs,
  exitCodeForRun,
  main,
  parseCli,
  parseRetryAfterMs,
  percentile,
  planTurnTexts,
  queueFullDelayMs,
  gameSocketUrl,
  LiveTurnTimer,
  runTurns,
  summarize,
  type DriverTransport,
  type OpenSocket,
  type TurnRecord,
} from "../../../../scripts/frame-turn-driver";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── Fixtures ────────────────────────────────────────────────────────

/** Minimal valid GameFrame body (schema defaults fill the rest). */
function frameFixture(turn: number, narration: string): Record<string, unknown> {
  return {
    id: `frame-${turn}-test`,
    sessionId: "sess-1",
    turn,
    sceneType: "exploration",
    location: null,
    image: { url: null, status: "none" },
    narration,
    party: [],
  };
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

interface RecordedPost {
  requestId: string;
  text: string;
  expectedTurn: number;
}

/**
 * A transport whose fetch is a scripted router: deterministic uuids, a
 * monotonic fake clock, and an instant sleep that records the waits.
 */
function fakeTransport(
  handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>
): DriverTransport & { sleeps: number[] } {
  let uuid = 0;
  let clock = 0;
  const sleeps: number[] = [];
  return {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) =>
      handler(String(input), init)) as typeof fetch,
    randomUUID: () => `uuid-${++uuid}`,
    now: () => (clock += 100),
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
    // A connected socket that never emits — live fields read 0/null.
    openSocket: async () => ({ close: () => {} }),
    sleeps,
  };
}

/**
 * A scripted frame server: GET /frame serves `frames` in order (last
 * one repeats), POST /frame/turn records the body and delegates to
 * `onPost`, GET /frame/turn/:id delegates to `onStatus`.
 */
function frameServer(opts: {
  frames: Array<Record<string, unknown>>;
  onPost: (post: RecordedPost, postNumber: number) => Response;
  onStatus?: (requestId: string, pollNumber: number) => Response;
}) {
  const posts: RecordedPost[] = [];
  let frameGets = 0;
  let statusPolls = 0;
  const transport = fakeTransport((url, init) => {
    const method = init?.method ?? "GET";
    if (method === "POST" && url.endsWith("/frame/turn")) {
      const post = JSON.parse(String(init?.body)) as RecordedPost;
      posts.push(post);
      return opts.onPost(post, posts.length);
    }
    if (method === "GET" && /\/frame\/turn\/[^/]+$/.test(url)) {
      if (!opts.onStatus) throw new Error(`unexpected status poll: ${url}`);
      const requestId = url.slice(url.lastIndexOf("/") + 1);
      return opts.onStatus(requestId, ++statusPolls);
    }
    if (method === "GET" && url.endsWith("/frame")) {
      const frame = opts.frames[Math.min(frameGets, opts.frames.length - 1)];
      frameGets++;
      return jsonResponse(200, { frame, reviewToken: "session-revision:1" });
    }
    throw new Error(`unexpected request: ${method} ${url}`);
  });
  return { transport, posts, sleeps: transport.sleeps };
}

function loopOptions(turns: number, inputs: string[]) {
  return { baseUrl: "http://driver.test", sessionId: "sess-1", turns, inputs, cookie: null };
}

// ─── r1: strict CLI parsing ──────────────────────────────────────────

describe("frame driver CLI options", () => {
  const required = ["--base-url", "http://localhost:3105", "--world", "test-world"];

  it.each([
    [[]],
    [["--world", "test-world"]],
    [["--base-url", "http://localhost:3105"]],
    [[...required, "--bogus"]],
    [[...required, "--turns", "0"]],
    [[...required, "--turns", "1.5"]],
    [[...required, "--turns", "1e3"]],
    [[...required, "--turns"]],
    [[...required, "--turns", "--json"]],
    [[...required, "--inputs"]],
    [[...required, "--archetype"]],
    [["--base-url", "not-a-url", "--world", "w"]],
    [["--base-url", "ftp://host", "--world", "w"]],
    [["--base-url"]],
    [["stray"]],
  ])("rejects %j with usage and exit 2", async (argv) => {
    expect(() => parseCli(argv)).toThrow();
    expect(await main(argv)).toBe(2);
    expect(console.error).toHaveBeenCalledWith(USAGE);
  });

  it("accepts a full valid request", () => {
    expect(
      parseCli([
        ...required,
        "--turns",
        "5",
        "--inputs",
        "inputs.txt",
        "--archetype",
        "warrior",
        "--json",
      ])
    ).toEqual({
      baseUrl: "http://localhost:3105",
      world: "test-world",
      turns: 5,
      inputsFile: "inputs.txt",
      archetype: "warrior",
      decide: "alternate",
      json: true,
      help: false,
    });
  });

  it("defaults turns to 20 and strips the base-url trailing slash", () => {
    const args = parseCli(["--base-url", "http://localhost:3105/", "--world", "w"]);
    expect(args.turns).toBe(20);
    expect(args.baseUrl).toBe("http://localhost:3105");
    expect(args.json).toBe(false);
  });

  it("--help prints usage and exits 0 without required flags", async () => {
    expect(await main(["--help"])).toBe(0);
    expect(console.log).toHaveBeenCalledWith(USAGE);
  });
});

// ─── Turn plan ───────────────────────────────────────────────────────

describe("turn plan", () => {
  it("cycles inputs to the requested count", () => {
    expect(cycleInputs(["a", "b", "c"], 5)).toEqual(["a", "b", "c", "a", "b"]);
  });

  it("a fresh session opens with the client's opening prompt, counted as a turn", () => {
    expect(planTurnTexts(true, ["a", "b"], 4)).toEqual([OPENING_TURN_LABEL, "a", "b", "a"]);
    expect(planTurnTexts(false, ["a", "b"], 3)).toEqual(["a", "b", "a"]);
  });

  it("ships about ten varied default inputs", () => {
    expect(DEFAULT_INPUTS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(DEFAULT_INPUTS).size).toBe(DEFAULT_INPUTS.length);
  });
});

// ─── r2: response classification ─────────────────────────────────────

describe("classifyTurnResponse", () => {
  const frame = frameFixture(3, "The corridor narrows.");

  it("maps 200 with a valid frame to ok", () => {
    const result = classifyTurnResponse(200, { frame, requestId: "r-1" });
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") {
      expect(result.frame.turn).toBe(3);
      expect(result.replayed).toBe(false);
    }
  });

  it("flags a replayed 200", () => {
    const result = classifyTurnResponse(200, { frame, requestId: "r-1", replayed: true });
    expect(result).toMatchObject({ kind: "ok", replayed: true });
  });

  it("maps 200 without a parseable frame to fatal", () => {
    expect(classifyTurnResponse(200, { frame: { nope: true } })).toMatchObject({
      kind: "fatal",
      code: "MALFORMED_FRAME",
    });
  });

  it("maps 409 FRAME_STALE to stale", () => {
    expect(
      classifyTurnResponse(409, { error: "The current frame has changed.", code: "FRAME_STALE" })
    ).toEqual({ kind: "stale" });
  });

  it.each([
    [409, "FRAME_BUSY"],
    [409, "FRAME_REQUEST_QUEUED"],
    [409, "FRAME_REQUEST_ACTIVE"],
  ])("maps %i %s to queued", (status, code) => {
    expect(classifyTurnResponse(status, { error: "busy", code })).toEqual({
      kind: "queued",
      code,
    });
  });

  // 429 QUEUE_FULL is rejected before the ledger insert, so there is no
  // request status to poll — it classifies as its own retried rejection.
  it("maps 429 QUEUE_FULL to queue_full, carrying a delta-seconds Retry-After", () => {
    const body = { error: "The frame turn queue is full.", code: "QUEUE_FULL" };
    expect(classifyTurnResponse(429, body)).toEqual({ kind: "queue_full", retryAfterMs: null });
    expect(classifyTurnResponse(429, body, "7")).toEqual({
      kind: "queue_full",
      retryAfterMs: 7_000,
    });
    expect(classifyTurnResponse(429, body, "Wed, 21 Oct 2026 07:28:00 GMT")).toEqual({
      kind: "queue_full",
      retryAfterMs: null,
    });
  });

  it("a 429 without the QUEUE_FULL code is fatal, not retried", () => {
    expect(classifyTurnResponse(429, { error: "slow down" }).kind).toBe("fatal");
  });

  it("parses and bounds the queue-full wait", () => {
    expect(parseRetryAfterMs(null)).toBeNull();
    expect(parseRetryAfterMs("abc")).toBeNull();
    expect(parseRetryAfterMs(" 3 ")).toBe(3_000);
    expect(parseRetryAfterMs("999999")).toBe(QUEUE_FULL_RETRY_MAX_MS);
    // Retry-After wins; otherwise the delay doubles from the base, capped.
    expect(queueFullDelayMs(7_000, 1)).toBe(7_000);
    expect(queueFullDelayMs(null, 1)).toBe(QUEUE_FULL_RETRY_BASE_MS);
    expect(queueFullDelayMs(null, 2)).toBe(QUEUE_FULL_RETRY_BASE_MS * 2);
    expect(queueFullDelayMs(null, 99)).toBe(QUEUE_FULL_RETRY_MAX_MS);
  });

  it.each([
    [409, { error: "review", code: "SESSION_RECOVERY_REQUIRED" }],
    [500, { error: "review", code: "FRAME_RECOVERY_REQUIRED", recoveryRequired: true }],
    [409, { error: "review", code: "FRAME_REQUEST_ACTIVE", recoveryRequired: true }],
    [200, { frame: {}, recoveryRequired: true }],
  ])("any recoveryRequired body is fatal (HTTP %i)", (status, body) => {
    expect(classifyTurnResponse(status, body).kind).toBe("fatal");
  });

  it.each([
    [500, { error: "Frame turn failed" }],
    [503, { error: "The GM needs a working connection." }],
    [500, null],
    [400, { error: "Invalid request body", details: {} }],
    [404, { error: "Session not found" }],
  ])("maps %i to fatal", (status, body) => {
    const result = classifyTurnResponse(status, body);
    expect(result.kind).toBe("fatal");
    if (result.kind === "fatal") expect(result.code).toBeTruthy();
  });
});

// ─── r3: stale retry ────────────────────────────────────────────────

describe("stale handling", () => {
  it("re-reads /frame and retries the same text once with a new requestId", async () => {
    const { transport, posts } = frameServer({
      // First GET seeds the loop at turn 5; the re-read after the stale
      // 409 serves turn 6.
      frames: [frameFixture(5, "prior beat"), frameFixture(6, "another tab acted")],
      onPost: (_post, n) =>
        n === 1
          ? jsonResponse(409, { error: "frame changed", code: "FRAME_STALE" })
          : jsonResponse(200, { frame: frameFixture(7, "committed") }),
    });

    const result = await runTurns(transport, loopOptions(1, ["press on"]));

    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatchObject({ text: "press on", expectedTurn: 5 });
    expect(posts[1]).toMatchObject({ text: "press on", expectedTurn: 6 });
    expect(posts[0].requestId).not.toBe(posts[1].requestId);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "ok",
      staleRetried: true,
      frameTurn: 7,
    });
    expect(result.stoppedEarly).toBe(false);
    expect(exitCodeForRun(1, result.records)).toBe(0);
  });

  it("a second stale stops the run", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(5, "prior beat")],
      onPost: () => jsonResponse(409, { error: "frame changed", code: "FRAME_STALE" }),
    });

    const result = await runTurns(transport, loopOptions(2, ["press on"]));

    expect(posts).toHaveLength(2);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({ outcome: "failed", code: "FRAME_STALE" });
    expect(result.stoppedEarly).toBe(true);
    expect(exitCodeForRun(2, result.records)).toBe(1);
  });
});

// ─── r4: fatal responses stop the run ───────────────────────────────

describe("fatal handling", () => {
  it("stops after turn k on a fatal response and exits 1", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(0, "")],
      onPost: (_post, n) =>
        n === 1
          ? jsonResponse(200, { frame: frameFixture(1, "opening beat") })
          : jsonResponse(503, { error: "The GM needs a working connection." }),
    });

    const result = await runTurns(transport, loopOptions(3, ["a", "b"]));

    expect(posts).toHaveLength(2);
    expect(result.records).toHaveLength(2);
    expect(result.records[0].outcome).toBe("ok");
    expect(result.records[1]).toMatchObject({
      outcome: "failed",
      status: 503,
      code: "HTTP_503",
      error: "The GM needs a working connection.",
    });
    expect(result.stoppedEarly).toBe(true);
    expect(exitCodeForRun(3, result.records)).toBe(1);
  });

  it("stops on a recovery-required body without retrying", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(2, "mid-run")],
      onPost: () =>
        jsonResponse(500, {
          error: "review the frame",
          code: "FRAME_RECOVERY_REQUIRED",
          recoveryRequired: true,
        }),
    });

    const result = await runTurns(transport, loopOptions(2, ["a"]));

    expect(posts).toHaveLength(1);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "failed",
      code: "FRAME_RECOVERY_REQUIRED",
    });
    expect(result.stoppedEarly).toBe(true);
    expect(exitCodeForRun(2, result.records)).toBe(1);
  });
});

// ─── r5: request bodies — opening prompt and expectedTurn chaining ───

describe("request bodies", () => {
  it("sends the opening turn at expectedTurn 0, then chains the returned frame.turn", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(0, "")],
      onPost: (_post, n) => jsonResponse(200, { frame: frameFixture(n, `beat ${n}`) }),
    });

    const result = await runTurns(transport, loopOptions(3, ["alpha", "beta"]));

    expect(posts).toHaveLength(3);
    expect(posts[0]).toMatchObject({ opening: true, expectedTurn: 0 });
    expect(posts[0]).not.toHaveProperty("text");
    expect(posts[1]).toMatchObject({ text: "alpha", expectedTurn: 1 });
    expect(posts[2]).toMatchObject({ text: "beta", expectedTurn: 2 });
    expect(new Set(posts.map((p) => p.requestId)).size).toBe(3);
    expect(result.records.map((r) => r.outcome)).toEqual(["ok", "ok", "ok"]);
    expect(exitCodeForRun(3, result.records)).toBe(0);
  });

  it("skips the opening prompt when the session already has narration", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(4, "an ongoing story")],
      onPost: (post) => jsonResponse(200, { frame: frameFixture(post.expectedTurn + 1, "next") }),
    });

    await runTurns(transport, loopOptions(2, ["alpha", "beta"]));

    expect(posts.map((p) => p.text)).toEqual(["alpha", "beta"]);
    expect(posts[0].expectedTurn).toBe(4);
    expect(posts[1].expectedTurn).toBe(5);
  });
});

// ─── Queued and dropped-connection turns settle via the status route ─

describe("queued handling", () => {
  it("polls the requestId status until committed and uses its frame", async () => {
    const { transport, posts } = frameServer({
      frames: [frameFixture(1, "ongoing")],
      onPost: () => jsonResponse(409, { error: "busy", code: "FRAME_BUSY" }),
      onStatus: (requestId, poll) =>
        poll === 1
          ? jsonResponse(200, { requestId, status: "active", outcome: "in_progress" })
          : jsonResponse(200, {
              requestId,
              status: "completed",
              outcome: "committed",
              frame: frameFixture(2, "committed by the ledger"),
            }),
    });

    const result = await runTurns(transport, loopOptions(1, ["wait politely"]));

    expect(posts).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "ok",
      queuedResolved: true,
      frameTurn: 2,
    });
    expect(exitCodeForRun(1, result.records)).toBe(0);
  });

  it("a network error on the POST is decided by the status route", async () => {
    let posted = false;
    const transport = fakeTransport((url, init) => {
      const method = init?.method ?? "GET";
      if (method === "POST" && url.endsWith("/frame/turn")) {
        posted = true;
        throw new TypeError("fetch failed");
      }
      if (method === "GET" && /\/frame\/turn\/[^/]+$/.test(url)) {
        return jsonResponse(200, {
          requestId: url.slice(url.lastIndexOf("/") + 1),
          status: "failed",
          outcome: "failed",
          effectsMayHaveCommitted: false,
        });
      }
      if (method === "GET" && url.endsWith("/frame")) {
        return jsonResponse(200, { frame: frameFixture(1, "ongoing") });
      }
      throw new Error(`unexpected request: ${method} ${url}`);
    });

    const result = await runTurns(transport, loopOptions(2, ["act"]));

    expect(posted).toBe(true);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "failed",
      code: "REQUEST_FAILED",
      queuedResolved: true,
    });
    expect(result.stoppedEarly).toBe(true);
    expect(exitCodeForRun(2, result.records)).toBe(1);
  });
});

// ─── 429 QUEUE_FULL is rejected pre-insert: resend, never poll ───────

describe("queue-full handling", () => {
  it("waits Retry-After and resends the same text without polling the status route", async () => {
    // No onStatus handler: any status poll throws, proving a 429 never
    // reaches the (404-bound) requestId route.
    const { transport, posts, sleeps } = frameServer({
      frames: [frameFixture(3, "ongoing")],
      onPost: (_post, n) =>
        n === 1
          ? jsonResponse(
              429,
              { error: "The frame turn queue is full.", code: "QUEUE_FULL" },
              { "retry-after": "3" }
            )
          : jsonResponse(200, { frame: frameFixture(4, "committed") }),
    });

    const result = await runTurns(transport, loopOptions(1, ["press on"]));

    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatchObject({ text: "press on", expectedTurn: 3 });
    expect(posts[1]).toMatchObject({ text: "press on", expectedTurn: 3 });
    expect(posts[0].requestId).not.toBe(posts[1].requestId);
    expect(sleeps).toEqual([3_000]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "ok",
      queueFullRetries: 1,
      queuedResolved: false,
      frameTurn: 4,
    });
    expect(result.stoppedEarly).toBe(false);
    expect(exitCodeForRun(1, result.records)).toBe(0);
  });

  it("fails the turn as QUEUE_FULL once the attempt cap is exhausted", async () => {
    const { transport, posts, sleeps } = frameServer({
      frames: [frameFixture(3, "ongoing")],
      onPost: () =>
        jsonResponse(429, { error: "The frame turn queue is full.", code: "QUEUE_FULL" }),
    });

    const result = await runTurns(transport, loopOptions(2, ["press on"]));

    expect(posts).toHaveLength(QUEUE_FULL_MAX_ATTEMPTS);
    // No Retry-After: the backoff doubles from the base between attempts.
    expect(sleeps).toEqual(
      Array.from({ length: QUEUE_FULL_MAX_ATTEMPTS - 1 }, (_, i) =>
        Math.min(QUEUE_FULL_RETRY_BASE_MS * 2 ** i, QUEUE_FULL_RETRY_MAX_MS)
      )
    );
    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "failed",
      status: 429,
      code: "QUEUE_FULL",
      queueFullRetries: QUEUE_FULL_MAX_ATTEMPTS - 1,
    });
    expect(result.records[0].error).toContain(`${QUEUE_FULL_MAX_ATTEMPTS} attempts`);
    expect(result.stoppedEarly).toBe(true);
    expect(exitCodeForRun(2, result.records)).toBe(1);
  });
});

// ─── r6: summary ────────────────────────────────────────────────────

describe("summary", () => {
  function okRecord(turn: number, ms: number): TurnRecord {
    return {
      turn,
      status: 200,
      outcome: "ok",
      code: null,
      error: null,
      replayed: false,
      queuedResolved: false,
      staleRetried: false,
      queueFullRetries: 0,
      ms,
      frameTurn: turn,
      narrationLength: 100,
      input: "go",
      firstBeatMs: null,
      firstNarrationMs: null,
      beatCount: 0,
    };
  }

  it("computes nearest-rank percentiles", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([42], 50)).toBe(42);
    expect(percentile([42], 90)).toBe(42);
    const sample = [900, 100, 500, 300, 700, 200, 1000, 400, 800, 600];
    expect(percentile(sample, 50)).toBe(500);
    expect(percentile(sample, 90)).toBe(900);
  });

  it("reports ok/failed counts, p50/p90 over committed turns, and the ISO window", () => {
    const ms = [900, 100, 500, 300, 700, 200, 1000, 400, 800, 600];
    const records = ms.map((v, i) => okRecord(i + 1, v));
    records.push({
      ...okRecord(11, 99_999),
      outcome: "failed",
      code: "HTTP_500",
      frameTurn: null,
      narrationLength: null,
    });

    const summary = summarize(records, {
      sessionId: "sess-1",
      world: "test-world",
      turnsRequested: 12,
      startedAt: "2026-11-12T10:00:00.000Z",
      endedAt: "2026-11-12T10:12:34.567Z",
    });

    expect(summary).toEqual({
      sessionId: "sess-1",
      world: "test-world",
      turnsRequested: 12,
      turnsOk: 10,
      turnsFailed: 1,
      p50Ms: 500,
      p90Ms: 900,
      p50FirstBeatMs: null,
      p90FirstBeatMs: null,
      p50FirstNarrationMs: null,
      p90FirstNarrationMs: null,
      turnsWithBeats: 0,
      decisionsAnswered: 0,
      decisionsFailed: 0,
      startedAt: "2026-11-12T10:00:00.000Z",
      endedAt: "2026-11-12T10:12:34.567Z",
    });
  });

  it("exit code is 0 only when every requested turn committed", () => {
    const records = [okRecord(1, 100), okRecord(2, 200)];
    expect(exitCodeForRun(2, records)).toBe(0);
    expect(exitCodeForRun(3, records)).toBe(1);
    expect(exitCodeForRun(2, [records[0], { ...records[1], outcome: "failed" }])).toBe(1);
    expect(exitCodeForRun(0, [])).toBe(0);
  });

  it("exit code is 1 when the run stopped early with every record ok", () => {
    // The decision cap stops the run on the last requested turn: the turn
    // record committed, but the session still awaits a decision.
    const records = [okRecord(1, 100), okRecord(2, 200)];
    expect(exitCodeForRun(2, records, [], false)).toBe(0);
    expect(exitCodeForRun(2, records, [], true)).toBe(1);
  });
});

// ─── Live timing: first outcome beat / first prose delta (#863 S2) ──

describe("live turn timing", () => {
  function busEvent(type: string, requestId: string): string {
    return JSON.stringify({
      id: `${type}-${requestId}`,
      type,
      channel: "session:sess-1:chat",
      timestamp: 0,
      source: { type: "system", id: "frame-executor" },
      payload: { requestId, turnToken: "tok", delta: "x", index: 0, turn: 1 },
    });
  }

  /**
   * A frame server with a hand-set clock and a fake socket. `onPost`
   * runs while the POST is in flight and may move the clock and push
   * socket messages before the response returns.
   */
  function liveServer(opts: {
    onPost: (ctx: {
      requestId: string;
      setClock: (ms: number) => void;
      emit: (data: string) => void;
      drop: () => void;
    }) => void;
    socketFails?: boolean;
  }) {
    let clock = 10_000;
    let onMessage: ((data: string) => void) | null = null;
    let onDisconnect: (() => void) | null = null;
    const sockets: Array<{ url: string; headers: Record<string, string>; closed: boolean }> = [];
    const warnings: string[] = [];
    const openSocket: OpenSocket = async (url, init) => {
      if (opts.socketFails) throw new Error("ECONNREFUSED");
      const socket = { url, headers: init.headers, closed: false };
      sockets.push(socket);
      onMessage = init.onMessage;
      onDisconnect = init.onDisconnect;
      return { close: () => (socket.closed = true) };
    };
    let uuid = 0;
    const transport: DriverTransport = {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "POST" && url.endsWith("/frame/turn")) {
          const post = JSON.parse(String(init.body)) as RecordedPost;
          opts.onPost({
            requestId: post.requestId,
            setClock: (ms) => (clock = 10_000 + ms),
            emit: (data) => onMessage?.(data),
            drop: () => onDisconnect?.(),
          });
          return jsonResponse(200, { frame: frameFixture(post.expectedTurn + 1, "Prose.") });
        }
        if (url.endsWith("/frame")) {
          return jsonResponse(200, { frame: frameFixture(3, "Earlier.") });
        }
        throw new Error(`unexpected request: ${url}`);
      }) as typeof fetch,
      randomUUID: () => `uuid-${++uuid}`,
      now: () => clock,
      sleep: async () => {},
      openSocket,
    };
    return { transport, sockets, warnings };
  }

  it("records ms from the POST to the first beat and first prose delta, and the beat count", async () => {
    const { transport, sockets, warnings } = liveServer({
      onPost: ({ requestId, setClock, emit }) => {
        setClock(1_500);
        emit(busEvent("FRAME_BEAT_COMMITTED", requestId));
        setClock(3_000);
        emit(busEvent("FRAME_NARRATION_DELTA", requestId));
        setClock(3_400);
        emit(busEvent("FRAME_NARRATION_DELTA", requestId));
        setClock(4_000);
      },
    });
    const result = await runTurns(transport, {
      ...loopOptions(1, ["go"]),
      cookie: "mythx-session=abc",
      emitWarning: (m) => warnings.push(m),
    });

    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      outcome: "ok",
      ms: 4_000,
      firstBeatMs: 1_500,
      firstNarrationMs: 3_000,
      beatCount: 1,
    });
    expect(warnings).toEqual([]);
    expect(sockets).toEqual([
      {
        url: "ws://driver.test/ws/game/sess-1",
        headers: { Cookie: "mythx-session=abc" },
        closed: true,
      },
    ]);
  });

  it("ignores events for a different requestId and messages that don't parse", async () => {
    const { transport } = liveServer({
      onPost: ({ setClock, emit }) => {
        setClock(1_000);
        emit(busEvent("FRAME_BEAT_COMMITTED", "someone-elses-turn"));
        emit(busEvent("FRAME_NARRATION_DELTA", "someone-elses-turn"));
        emit("not json");
        emit(JSON.stringify({ type: "FRAME_BEAT_COMMITTED", payload: {} }));
        setClock(2_000);
      },
    });
    const result = await runTurns(transport, loopOptions(1, ["go"]));

    expect(result.records[0]).toMatchObject({
      outcome: "ok",
      firstBeatMs: null,
      firstNarrationMs: null,
      beatCount: 0,
    });
  });

  it("a socket that fails to connect leaves the live fields null, warns once, and the run completes", async () => {
    const { transport, warnings } = liveServer({
      socketFails: true,
      onPost: ({ setClock }) => setClock(2_000),
    });
    const result = await runTurns(transport, {
      ...loopOptions(2, ["go"]),
      emitWarning: (m) => warnings.push(m),
    });

    expect(result.stoppedEarly).toBe(false);
    expect(result.records).toHaveLength(2);
    for (const record of result.records) {
      expect(record).toMatchObject({
        outcome: "ok",
        status: 200,
        firstBeatMs: null,
        firstNarrationMs: null,
        beatCount: null,
      });
    }
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("ECONNREFUSED");
  });

  it("a disconnect after open makes the in-flight turn's live fields null, not zero", () => {
    let clock = 0;
    const timer = new LiveTurnTimer(() => clock);
    timer.markConnected();
    timer.startTurn(0);
    timer.addRequest("req-1");
    clock = 500;
    timer.handle(busEvent("FRAME_BEAT_COMMITTED", "req-1"));
    timer.markDisconnected();
    expect(timer.finishTurn()).toEqual({
      firstBeatMs: null,
      firstNarrationMs: null,
      beatCount: null,
    });
    // Later turns stay unknown too — a reconnect is never assumed.
    timer.startTurn(1_000);
    expect(timer.finishTurn().beatCount).toBeNull();
  });

  it("a socket that drops mid-run nulls that turn and every later one, and warns", async () => {
    let posts = 0;
    const { transport, warnings } = liveServer({
      onPost: ({ requestId, setClock, emit, drop }) => {
        posts++;
        setClock(posts * 1_000);
        emit(busEvent("FRAME_BEAT_COMMITTED", requestId));
        if (posts === 2) drop();
      },
    });
    const result = await runTurns(transport, {
      ...loopOptions(3, ["go"]),
      emitWarning: (m) => warnings.push(m),
    });

    expect(result.records.map((r) => r.beatCount)).toEqual([1, null, null]);
    expect(result.records.map((r) => r.firstBeatMs)).toEqual([expect.any(Number), null, null]);
    expect(result.records.every((r) => r.outcome === "ok")).toBe(true);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/disconnected/);
  });

  it("builds ws:// from http:// and wss:// from https://", () => {
    expect(gameSocketUrl("http://localhost:3105", "s-1")).toBe("ws://localhost:3105/ws/game/s-1");
    expect(gameSocketUrl("https://mythx.test", "s-1")).toBe("wss://mythx.test/ws/game/s-1");
  });

  it("summarizes p50/p90 of each over non-null values and counts turns with a beat", () => {
    const base: TurnRecord = {
      turn: 1,
      status: 200,
      outcome: "ok",
      code: null,
      error: null,
      replayed: false,
      queuedResolved: false,
      staleRetried: false,
      queueFullRetries: 0,
      ms: 5_000,
      frameTurn: 1,
      narrationLength: 10,
      input: "go",
      firstBeatMs: null,
      firstNarrationMs: null,
      beatCount: 0,
    };
    const records: TurnRecord[] = [
      { ...base, turn: 1, firstBeatMs: 1_500, firstNarrationMs: 3_000, beatCount: 1 },
      { ...base, turn: 2, firstBeatMs: 900, firstNarrationMs: 2_000, beatCount: 2 },
      { ...base, turn: 3, firstNarrationMs: 1_000 },
      { ...base, turn: 4, beatCount: null },
    ];
    const summary = summarize(records, {
      sessionId: "sess-1",
      world: "w",
      turnsRequested: 4,
      startedAt: "2026-11-12T10:00:00.000Z",
      endedAt: "2026-11-12T10:01:00.000Z",
    });
    expect(summary).toMatchObject({
      p50FirstBeatMs: 900,
      p90FirstBeatMs: 1_500,
      p50FirstNarrationMs: 2_000,
      p90FirstNarrationMs: 3_000,
      turnsWithBeats: 2,
    });
  });
});
