/**
 * Frame turn driver — paused-turn decisions (#863 Phase 1). A turn whose
 * last beat awaits a push or resist answer must be answered through
 * POST /frame/turn/decision before the next turn, or the next turn 409s
 * FRAME_DECISION_PENDING. Pure pick/choose logic plus the loop against a
 * scripted fetch — no HTTP, no server, no LLM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chooseDecision,
  classifyTurnResponse,
  exitCodeForRun,
  formatDecisionLine,
  MAX_DECISIONS_PER_TURN,
  parseCli,
  pickDecision,
  runTurns,
  summarize,
  type DecideMode,
  type DecisionRecord,
  type DriverTransport,
} from "../frame-turn-driver";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── Fixtures ────────────────────────────────────────────────────────

const PUSH = {
  kind: "push",
  decisionId: "dec-push",
  actorId: "pc-1",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
} as const;

const RESIST = {
  kind: "resist",
  decisionId: "dec-resist",
  actorId: "pc-1",
  severity: "moderate",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
} as const;

const STAKES_CONFIRM = {
  kind: "stakes_confirm",
  decisionId: "dec-stakes",
  actorId: "pc-1",
  attempt: "Climb the wall",
  stakes: { position: "risky", effect: "standard" },
  traumaCertain: false,
} as const;

const BARGAIN = {
  kind: "bargain",
  decisionId: "dec-bargain",
  actorId: "pc-1",
  offer: "Succeed, but the guards hear you.",
  cost: { clockId: "alarm", clockTicks: 1 },
} as const;

function rawFrame(turn: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `frame-${turn}-${String(extra.beatKind ?? "x")}`,
    sessionId: "sess-1",
    turn,
    sceneType: "exploration",
    location: null,
    image: { url: null, status: "none" },
    narration: `turn ${turn}`,
    party: [],
    ...extra,
  };
}

function frame(turn: number, extra: Record<string, unknown> = {}): GameFrame {
  return GameFrameSchema.parse(rawFrame(turn, extra));
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// ─── r1: pickDecision ───────────────────────────────────────────────

describe("pickDecision", () => {
  it("returns the last beat's push offer", () => {
    const beats = [
      frame(5, { beatKind: "stakes" }),
      frame(5, { beatKind: "outcome", awaiting: PUSH }),
    ];
    expect(pickDecision({ frame: beats[1], beats })).toEqual(PUSH);
  });

  it("returns the last beat's resist offer", () => {
    const beats = [frame(5, { beatKind: "outcome", awaiting: RESIST })];
    expect(pickDecision({ frame: frame(5), beats })).toEqual(RESIST);
  });

  it("reads only the last beat — an earlier beat's offer is not pending", () => {
    const beats = [
      frame(5, { beatKind: "outcome", awaiting: PUSH }),
      frame(5, { beatKind: "narration" }),
    ];
    expect(pickDecision({ frame: beats[1], beats })).toBeNull();
  });

  it("falls back to frame when there are no beats", () => {
    expect(pickDecision({ frame: frame(5, { awaiting: RESIST }), beats: [] })).toEqual(RESIST);
    expect(pickDecision({ frame: frame(5), beats: [] })).toBeNull();
  });

  it("the last beat wins over frame", () => {
    const beats = [frame(5, { beatKind: "narration" })];
    expect(pickDecision({ frame: frame(5, { awaiting: PUSH }), beats })).toBeNull();
  });

  it.each([
    ["stakes_confirm", STAKES_CONFIRM],
    ["bargain", BARGAIN],
  ])("ignores a %s offer", (_kind, awaiting) => {
    const beats = [frame(5, { awaiting })];
    expect(pickDecision({ frame: beats[0], beats })).toBeNull();
  });

  it("reads the beats off a classified 200 turn response", () => {
    const paused = rawFrame(5, { beatKind: "outcome", awaiting: PUSH });
    const classified = classifyTurnResponse(200, {
      frame: paused,
      beats: [rawFrame(5, { beatKind: "stakes" }), paused],
      requestId: "r-1",
    });
    expect(classified.kind).toBe("ok");
    if (classified.kind === "ok") {
      expect(classified.beats).toHaveLength(2);
      expect(pickDecision(classified)).toEqual(PUSH);
    }
  });

  it("a 200 with invalid beats is fatal", () => {
    expect(
      classifyTurnResponse(200, { frame: rawFrame(5), beats: [{ nope: true }] })
    ).toMatchObject({ kind: "fatal", code: "MALFORMED_BEATS" });
  });
});

// ─── r2: chooseDecision ─────────────────────────────────────────────

describe("chooseDecision", () => {
  it.each<["push" | "resist", DecideMode, number, string]>([
    ["push", "push", 1, "push"],
    ["push", "push", 2, "push"],
    ["resist", "push", 1, "resist"],
    ["resist", "push", 2, "resist"],
    ["push", "accept", 1, "accept"],
    ["push", "accept", 2, "accept"],
    ["resist", "accept", 1, "accept"],
    ["resist", "accept", 2, "accept"],
    ["push", "alternate", 1, "push"],
    ["push", "alternate", 2, "accept"],
    ["push", "alternate", 3, "push"],
    ["resist", "alternate", 1, "resist"],
    ["resist", "alternate", 2, "accept"],
    ["resist", "alternate", 5, "resist"],
  ])("%s offer, --decide %s, decision #%i → %s", (kind, mode, ordinal, choice) => {
    expect(chooseDecision(kind, mode, ordinal)).toBe(choice);
  });

  it("rejects a non-positive ordinal", () => {
    expect(() => chooseDecision("push", "alternate", 0)).toThrow();
    expect(() => chooseDecision("push", "alternate", 1.5)).toThrow();
  });
});

describe("--decide", () => {
  const required = ["--base-url", "http://localhost:3105", "--world", "w"];

  it("defaults to alternate", () => {
    expect(parseCli(required).decide).toBe("alternate");
  });

  it.each(["push", "accept", "alternate"])("accepts %s", (mode) => {
    expect(parseCli([...required, "--decide", mode]).decide).toBe(mode);
  });

  it.each([[["--decide"]], [["--decide", "resist"]], [["--decide", "--json"]]])(
    "rejects %j",
    (extra) => {
      expect(() => parseCli([...required, ...extra])).toThrow();
    }
  );
});

// ─── r3: the loop answers before the next turn ──────────────────────

interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

function fakeTransport(
  handler: (req: RecordedRequest) => Response
): DriverTransport & { requests: RecordedRequest[] } {
  let uuid = 0;
  let clock = 0;
  const requests: RecordedRequest[] = [];
  return {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req: RecordedRequest = {
        method: init?.method ?? "GET",
        url: String(input),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body:
          init?.body === undefined
            ? null
            : (JSON.parse(String(init.body)) as Record<string, unknown>),
      };
      requests.push(req);
      return handler(req);
    }) as typeof fetch,
    randomUUID: () => `uuid-${++uuid}`,
    now: () => (clock += 100),
    sleep: async () => {},
    openSocket: async () => ({ close: () => {} }),
    requests,
  };
}

const opts = (turns: number, decide?: DecideMode) => ({
  baseUrl: "http://driver.test",
  sessionId: "sess-1",
  turns,
  inputs: ["press on"],
  cookie: "mythx_session=abc",
  decide,
});

/**
 * A scripted server: GET /frame seeds turn 4; each turn POST commits the
 * next turn number, pausing on the offer `pauses[turnPost - 1]` (if any);
 * a decision POST commits the paused turn's narration beat.
 */
function pausingServer(
  pauses: Array<typeof PUSH | typeof RESIST | null>,
  onDecision?: (req: RecordedRequest) => Response | null
) {
  let turnPosts = 0;
  let frameTurn = 4;
  return fakeTransport((req) => {
    if (req.method === "GET" && req.url.endsWith("/frame")) {
      return jsonResponse(200, { frame: rawFrame(4) });
    }
    if (req.method === "POST" && req.url.endsWith("/frame/turn")) {
      frameTurn++;
      const pause = pauses[turnPosts++] ?? null;
      const last = rawFrame(frameTurn, {
        beatKind: pause ? "outcome" : "narration",
        ...(pause ? { awaiting: pause } : {}),
      });
      return jsonResponse(200, { frame: last, beats: [last], requestId: req.body?.requestId });
    }
    if (req.method === "POST" && req.url.endsWith("/frame/turn/decision")) {
      const custom = onDecision?.(req);
      if (custom) return custom;
      const outcome = rawFrame(frameTurn, { beatKind: "outcome" });
      const narration = rawFrame(frameTurn, { beatKind: "narration" });
      return jsonResponse(200, {
        frame: narration,
        beats: [outcome, narration],
        requestId: req.body?.requestId,
      });
    }
    throw new Error(`unexpected request: ${req.method} ${req.url}`);
  });
}

describe("runTurns answers paused decisions", () => {
  it("POSTs the decision with the cookie before the next turn and records it", async () => {
    const transport = pausingServer([null, PUSH, RESIST, PUSH]);
    const lines: string[] = [];
    const jsonDecisions: DecisionRecord[] = [];
    const result = await runTurns(transport, {
      ...opts(5),
      emitLine: (line) => lines.push(line),
      emitDecisionJson: (record) => jsonDecisions.push(record),
    });

    const calls = transport.requests
      .filter((r) => r.method === "POST")
      .map((r) => r.url.replace("http://driver.test/api/sessions/sess-1", ""));
    expect(calls).toEqual([
      "/frame/turn",
      "/frame/turn",
      "/frame/turn/decision",
      "/frame/turn",
      "/frame/turn/decision",
      "/frame/turn",
      "/frame/turn/decision",
      "/frame/turn",
    ]);

    const decisionPosts = transport.requests.filter((r) => r.url.endsWith("/decision"));
    for (const post of decisionPosts) {
      expect(post.headers.Cookie).toBe("mythx_session=abc");
      expect(post.body?.requestId).toMatch(/^uuid-/);
    }
    // alternate: commit on odd decisions, accept on even ones.
    expect(decisionPosts.map((p) => [p.body?.decisionId, p.body?.choice])).toEqual([
      ["dec-push", "push"],
      ["dec-resist", "accept"],
      ["dec-push", "push"],
    ]);

    expect(result.stoppedEarly).toBe(false);
    expect(result.records).toHaveLength(5);
    expect(result.decisions).toHaveLength(3);
    expect(result.decisions[0]).toMatchObject({
      type: "decision",
      turn: 2,
      decision: 1,
      kind: "push",
      choice: "push",
      status: 200,
      outcome: "ok",
      beats: 2,
      frameTurn: 6,
    });
    expect(result.decisions[0].ms).toBeGreaterThan(0);
    expect(jsonDecisions).toEqual(result.decisions);
    expect(lines.filter((l) => l.includes("decision #"))).toHaveLength(3);
    // The turn after a decision expects the turn the decision committed.
    const turn3 = transport.requests.filter((r) => r.url.endsWith("/frame/turn"))[2];
    expect(turn3.body?.expectedTurn).toBe(6);

    const summary = summarize(
      result.records,
      {
        sessionId: "sess-1",
        world: "w",
        turnsRequested: 5,
        startedAt: result.startedAt,
        endedAt: result.endedAt,
      },
      result.decisions
    );
    expect(summary).toMatchObject({ decisionsAnswered: 3, decisionsFailed: 0 });
    expect(exitCodeForRun(5, result.records, result.decisions)).toBe(0);
  });

  it.each<[DecideMode, string, string]>([
    ["push", "push", "resist"],
    ["accept", "accept", "accept"],
  ])("--decide %s answers push with %s and resist with %s", async (mode, onPush, onResist) => {
    const transport = pausingServer([PUSH, RESIST]);
    const result = await runTurns(transport, opts(2, mode));
    expect(result.decisions.map((d) => d.choice)).toEqual([onPush, onResist]);
  });

  it("does not answer stakes_confirm or bargain offers", async () => {
    const transport = fakeTransport((req) => {
      if (req.method === "GET") return jsonResponse(200, { frame: rawFrame(4) });
      const awaiting = req.body?.text === "a" ? STAKES_CONFIRM : BARGAIN;
      const last = rawFrame(Number(req.body?.expectedTurn) + 1, { awaiting });
      return jsonResponse(200, { frame: last, beats: [last] });
    });
    const result = await runTurns(transport, { ...opts(2), inputs: ["a", "b"] });
    expect(result.records.map((r) => r.outcome)).toEqual(["ok", "ok"]);
    expect(result.decisions).toEqual([]);
    expect(transport.requests.some((r) => r.url.endsWith("/decision"))).toBe(false);
  });

  it("a failed decision stops the run, counts as failed, and exits 1", async () => {
    const transport = pausingServer([PUSH, null], () =>
      jsonResponse(409, { error: "refused", code: "FRAME_DECISION_REFUSED" })
    );
    const lines: string[] = [];
    const result = await runTurns(transport, { ...opts(2), emitLine: (l) => lines.push(l) });

    expect(result.stoppedEarly).toBe(true);
    expect(result.records).toHaveLength(1);
    expect(result.decisions).toEqual([
      expect.objectContaining({
        outcome: "failed",
        status: 409,
        code: "FRAME_DECISION_REFUSED",
        beats: null,
      }),
    ]);
    expect(lines.at(-1)).toContain("FRAME_DECISION_REFUSED");
    const summary = summarize(
      result.records,
      { sessionId: "s", world: "w", turnsRequested: 2, startedAt: "a", endedAt: "b" },
      result.decisions
    );
    expect(summary).toMatchObject({ decisionsAnswered: 0, decisionsFailed: 1 });
    expect(exitCodeForRun(2, result.records, result.decisions)).toBe(1);
  });

  it("a failed decision on the last turn still exits 1", async () => {
    const transport = pausingServer([PUSH], () => jsonResponse(500, { error: "boom" }));
    const result = await runTurns(transport, opts(1));
    expect(result.records).toHaveLength(1);
    expect(exitCodeForRun(1, result.records, result.decisions)).toBe(1);
  });

  it("a decision-cap stop on the last turn exits 1 though every record is ok", async () => {
    // Every decision answer pauses again, so the turn never settles.
    const transport = pausingServer([PUSH], (req) => {
      const again = rawFrame(5, { beatKind: "outcome", awaiting: PUSH });
      return jsonResponse(200, { frame: again, beats: [again], requestId: req.body?.requestId });
    });
    const warnings: string[] = [];
    const result = await runTurns(transport, {
      ...opts(1),
      emitWarning: (w) => warnings.push(w),
    });

    expect(result.stoppedEarly).toBe(true);
    expect(result.records.map((r) => r.outcome)).toEqual(["ok"]);
    expect(result.decisions).toHaveLength(MAX_DECISIONS_PER_TURN);
    expect(result.decisions.every((d) => d.outcome === "ok")).toBe(true);
    expect(warnings.at(-1)).toContain("still awaits a decision");
    expect(exitCodeForRun(1, result.records, result.decisions, result.stoppedEarly)).toBe(1);
  });

  it("settles a queued decision through the requestId status route", async () => {
    let polled = "";
    const base = pausingServer([PUSH], () =>
      jsonResponse(409, { error: "busy", code: "FRAME_REQUEST_QUEUED" })
    );
    const inner = base.fetch;
    base.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "GET" && /\/frame\/turn\/[^/]+$/.test(url)) {
        polled = url.slice(url.lastIndexOf("/") + 1);
        const narration = rawFrame(5, { beatKind: "narration" });
        return jsonResponse(200, {
          requestId: polled,
          status: "completed",
          outcome: "committed",
          frame: narration,
          beats: [narration],
        });
      }
      return inner(input, init);
    }) as typeof fetch;

    const result = await runTurns(base, opts(1));
    const decisionPost = base.requests.find((r) => r.url.endsWith("/decision"));
    expect(polled).toBe(decisionPost?.body?.requestId);
    expect(result.decisions).toEqual([
      expect.objectContaining({ outcome: "ok", beats: 1, frameTurn: 5 }),
    ]);
  });

  it("formats a decision row", () => {
    const line = formatDecisionLine(
      {
        type: "decision",
        turn: 3,
        decision: 2,
        kind: "resist",
        decisionId: "d",
        choice: "accept",
        status: 200,
        outcome: "ok",
        code: null,
        error: null,
        ms: 1234,
        beats: 2,
        frameTurn: 7,
      },
      20
    );
    expect(line).toContain("decision #2 resist → accept");
    expect(line).toContain("1234ms");
    expect(line).toContain("beats=2");
  });
});
