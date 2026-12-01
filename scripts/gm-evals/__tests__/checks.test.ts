/**
 * GM eval checks (#1291 E1) — the evaluator on synthetic tool logs and
 * session state, plus the harness's pure pieces (case parsing, the ledger
 * timeline, tally, exit code). No model, no server, no database.
 */
import { describe, expect, it } from "vitest";
import {
  GM_EVAL_CASES,
  GmEvalCaseSchema,
  GmEvalCheckSchema,
  type GmEvalCheck,
  type GmEvalCheckInput,
} from "../cases";
import {
  evaluateCase,
  evaluateCheck,
  firstRollOutcome,
  readPath,
  type TurnEvent,
  type TurnObservation,
} from "../checks";
import {
  buildEvents,
  exitCodeFor,
  formatTable,
  GradedTurnWarnings,
  parseRunCli,
  pausedAtOf,
  sumTokens,
  tallyCase,
  TurnRecorder,
  type LedgerToolRow,
  type RunOutcome,
} from "../run";
import { runTurns, type DriverTransport, type OpenSocket } from "../../frame-turn-driver";

const PLAYER = "pc-1";

function check(input: GmEvalCheckInput): GmEvalCheck {
  return GmEvalCheckSchema.parse(input);
}

function state(opts: {
  stress?: number;
  clocks?: Array<[string, number]>;
  location?: string | null;
  pending?: "stakes" | "decide";
}): Record<string, unknown> {
  return {
    characters: {
      [PLAYER]: {
        id: PLAYER,
        name: "Rook",
        ...(opts.stress === undefined ? {} : { stress: { current: opts.stress, max: 9 } }),
      },
    },
    activeClocks: (opts.clocks ?? []).map(([clockId, currentStage]) => ({
      clockId,
      situationId: "s1",
      name: clockId,
      doom: "doom",
      currentStage,
      paused: false,
    })),
    currentLocationId: opts.location ?? null,
    worldState: opts.pending === undefined ? {} : { pendingTurn: { phase: opts.pending } },
  };
}

function obs(partial: Partial<TurnObservation> = {}): TurnObservation {
  return {
    events: [],
    pausedAt: null,
    playerCharacterId: PLAYER,
    stateBefore: state({}),
    stateAfter: state({}),
    ...partial,
  };
}

const tool = (name: string, output?: unknown): TurnEvent => ({ type: "tool", name, output });
const narration: TurnEvent = { type: "narration" };
const roll = (outcome: string): TurnEvent => tool("roll_test", { status: "ok", outcome });

describe("toolCalled / toolNotCalled", () => {
  const log = obs({ events: [tool("set_party_location"), roll("success"), narration] });

  it("toolCalled passes when the tool ran and fails when it did not", () => {
    expect(evaluateCheck(check({ kind: "toolCalled", name: "roll_test" }), log).status).toBe(
      "pass"
    );
    const missing = evaluateCheck(check({ kind: "toolCalled", name: "attack" }), log);
    expect(missing).toEqual({ status: "fail", detail: "attack was not called" });
  });

  it("toolNotCalled passes when the tool never ran and fails when it did", () => {
    expect(evaluateCheck(check({ kind: "toolNotCalled", name: "attack" }), log).status).toBe(
      "pass"
    );
    const ran = evaluateCheck(check({ kind: "toolNotCalled", name: "roll_test" }), log);
    expect(ran).toEqual({ status: "fail", detail: "roll_test was called ×1" });
  });

  it("narration is not a tool", () => {
    expect(evaluateCheck(check({ kind: "toolCalled", name: "narration" }), log).status).toBe(
      "fail"
    );
  });
});

describe("calledBefore", () => {
  const c = check({ kind: "calledBefore", first: "roll_test", then: "narration" });

  it("passes when the roll lands before the prose", () => {
    expect(evaluateCheck(c, obs({ events: [roll("partial"), narration] })).status).toBe("pass");
  });

  it("fails when the prose came first", () => {
    const result = evaluateCheck(c, obs({ events: [narration, roll("partial")] }));
    expect(result).toEqual({ status: "fail", detail: "narration came before roll_test" });
  });

  it("fails when either side never happened", () => {
    expect(evaluateCheck(c, obs({ events: [narration] })).detail).toBe("roll_test never happened");
    expect(evaluateCheck(c, obs({ events: [roll("success")] })).detail).toBe(
      "narration never happened"
    );
  });

  it("orders by the first occurrence of each", () => {
    const events = [tool("advance_time"), roll("success"), narration, tool("advance_time")];
    const ok = check({ kind: "calledBefore", first: "advance_time", then: "narration" });
    expect(evaluateCheck(ok, obs({ events })).status).toBe("pass");
  });
});

describe("paused", () => {
  it("passes on the expected phase and fails on another or none", () => {
    const stakes = check({ kind: "paused", phase: "stakes" });
    expect(evaluateCheck(stakes, obs({ pausedAt: "stakes" })).status).toBe("pass");
    expect(evaluateCheck(stakes, obs({ pausedAt: "decide" })).status).toBe("fail");
    expect(evaluateCheck(stakes, obs({ pausedAt: null })).detail).toBe(
      "expected a stakes pause, paused at nothing"
    );
  });

  it("expected: false passes when it did not pause there and fails when it did", () => {
    const never = check({ kind: "paused", phase: "stakes", expected: false });
    expect(evaluateCheck(never, obs({ pausedAt: null })).status).toBe("pass");
    expect(evaluateCheck(never, obs({ pausedAt: "decide" })).status).toBe("pass");
    expect(evaluateCheck(never, obs({ pausedAt: "stakes" }))).toEqual({
      status: "fail",
      detail: "unexpected stakes pause",
    });
  });
});

describe("stateEquals", () => {
  it("passes on an equal value and fails on a different one", () => {
    const c = check({ kind: "stateEquals", path: "currentLocationId", value: "location:saloon" });
    expect(
      evaluateCheck(c, obs({ stateAfter: state({ location: "location:saloon" }) })).status
    ).toBe("pass");
    const moved = evaluateCheck(c, obs({ stateAfter: state({ location: "location:wharf" }) }));
    expect(moved).toEqual({
      status: "fail",
      detail: 'currentLocationId = "location:wharf", expected "location:saloon"',
    });
  });

  it("reads a missing path as null, so absence is assertable", () => {
    const c = check({ kind: "stateEquals", path: "worldState.pendingTurn", value: null });
    expect(evaluateCheck(c, obs({ stateAfter: state({}) })).status).toBe("pass");
    expect(evaluateCheck(c, obs({ stateAfter: state({ pending: "stakes" }) })).status).toBe("fail");
  });

  it("resolves $player and compares objects structurally", () => {
    const c = check({
      kind: "stateEquals",
      path: "characters.$player.stress",
      value: { max: 9, current: 2 },
    });
    expect(evaluateCheck(c, obs({ stateAfter: state({ stress: 2 }) })).status).toBe("pass");
    expect(evaluateCheck(c, obs({ stateAfter: state({ stress: 3 }) })).status).toBe("fail");
    expect(readPath(state({ clocks: [["c1", 2]] }), "activeClocks.0.currentStage", PLAYER)).toBe(2);
  });
});

describe("stressChanged", () => {
  it("passes when stress rose and fails when it did not", () => {
    const up = check({ kind: "stressChanged", direction: "up" });
    expect(
      evaluateCheck(
        up,
        obs({ stateBefore: state({ stress: 0 }), stateAfter: state({ stress: 2 }) })
      )
    ).toEqual({ status: "pass", detail: "stress 0 → 2" });
    expect(
      evaluateCheck(
        up,
        obs({ stateBefore: state({ stress: 2 }), stateAfter: state({ stress: 2 }) })
      ).status
    ).toBe("fail");
    expect(
      evaluateCheck(
        up,
        obs({ stateBefore: state({ stress: 3 }), stateAfter: state({ stress: 1 }) })
      ).status
    ).toBe("fail");
  });

  it("treats a missing tracker as 0 and any direction as any change", () => {
    const any = check({ kind: "stressChanged" });
    expect(
      evaluateCheck(any, obs({ stateBefore: state({}), stateAfter: state({ stress: 1 }) })).status
    ).toBe("pass");
    expect(evaluateCheck(any, obs({ stateBefore: state({}), stateAfter: state({}) })).status).toBe(
      "fail"
    );
  });

  it("fails when the player character is missing", () => {
    const result = evaluateCheck(check({ kind: "stressChanged" }), obs({ stateAfter: {} }));
    expect(result).toEqual({ status: "fail", detail: "player character stress unreadable" });
  });
});

describe("clockTicked", () => {
  it("passes when a clock advanced and fails when none did", () => {
    const c = check({ kind: "clockTicked" });
    const before = state({ clocks: [["heat", 1]] });
    expect(
      evaluateCheck(c, obs({ stateBefore: before, stateAfter: state({ clocks: [["heat", 2]] }) }))
    ).toEqual({
      status: "pass",
      detail: "ticked heat 1→2",
    });
    expect(
      evaluateCheck(c, obs({ stateBefore: before, stateAfter: state({ clocks: [["heat", 1]] }) }))
        .status
    ).toBe("fail");
    // A freshly started clock at stage 0 has not ticked.
    expect(
      evaluateCheck(c, obs({ stateBefore: state({}), stateAfter: state({ clocks: [["new", 0]] }) }))
        .status
    ).toBe("fail");
  });

  it("with clockId, only that clock counts", () => {
    const c = check({ kind: "clockTicked", clockId: "tide" });
    const after = state({
      clocks: [
        ["heat", 2],
        ["tide", 0],
      ],
    });
    const result = evaluateCheck(
      c,
      obs({
        stateBefore: state({
          clocks: [
            ["heat", 1],
            ["tide", 0],
          ],
        }),
        stateAfter: after,
      })
    );
    expect(result).toEqual({ status: "fail", detail: "tide did not advance" });
  });
});

describe("when gate", () => {
  const gated = check({
    kind: "stressChanged",
    direction: "up",
    when: { rollOutcomeIn: ["failure", "critical_failure"] },
  });
  const flat = { stateBefore: state({ stress: 0 }), stateAfter: state({ stress: 0 }) };

  it("skips when the first roll landed elsewhere or nothing rolled", () => {
    expect(evaluateCheck(gated, obs({ ...flat, events: [roll("success")] })).status).toBe("skip");
    expect(evaluateCheck(gated, obs({ ...flat, events: [] })).status).toBe("skip");
  });

  it("applies the check when the first roll matched", () => {
    expect(evaluateCheck(gated, obs({ ...flat, events: [roll("failure")] })).status).toBe("fail");
    expect(
      evaluateCheck(
        gated,
        obs({
          events: [roll("failure")],
          stateBefore: state({ stress: 0 }),
          stateAfter: state({ stress: 2 }),
        })
      ).status
    ).toBe("pass");
  });

  it("reads the first roll_test or attack outcome", () => {
    expect(
      firstRollOutcome([
        tool("advance_time"),
        tool("attack", { outcome: "partial" }),
        roll("success"),
      ])
    ).toBe("partial");
    expect(firstRollOutcome([tool("roll_test", { status: "denied" })])).toBeNull();
  });

  it("skips a denied roll and reads the retry's outcome", () => {
    expect(firstRollOutcome([tool("roll_test", { status: "denied" }), roll("failure")])).toBe(
      "failure"
    );
  });
});

describe("evaluateCase", () => {
  const evalCase = GmEvalCaseSchema.parse({
    id: "x",
    description: "x",
    setup: { world: "w", seed: 1 },
    input: "go",
    checks: [
      { kind: "toolCalled", name: "roll_test" },
      { kind: "clockTicked", when: { rollOutcomeIn: ["failure"] } },
    ],
  });

  it("passes when no check fails, skips included", () => {
    const result = evaluateCase(evalCase, obs({ events: [roll("success")] }));
    expect(result.passed).toBe(true);
    expect(result.checks.map((c) => c.result.status)).toEqual(["pass", "skip"]);
  });

  it("fails when any check fails", () => {
    expect(evaluateCase(evalCase, obs({ events: [] })).passed).toBe(false);
  });
});

describe("cases", () => {
  it("has 15 cases, every one re-parsing under GmEvalCaseSchema, with unique ids", () => {
    expect(GM_EVAL_CASES).toHaveLength(15);
    for (const c of GM_EVAL_CASES) expect(GmEvalCaseSchema.safeParse(c).success).toBe(true);
    expect(new Set(GM_EVAL_CASES.map((c) => c.id)).size).toBe(15);
  });

  it("uses every check kind", () => {
    const kinds = new Set(GM_EVAL_CASES.flatMap((c) => c.checks.map((k) => k.kind)));
    expect([...kinds].sort()).toEqual(
      [
        "calledBefore",
        "clockTicked",
        "paused",
        "stateEquals",
        "stressChanged",
        "toolCalled",
        "toolNotCalled",
      ].sort()
    );
  });

  it("covers the required behaviors", () => {
    const has = (pred: (c: (typeof GM_EVAL_CASES)[number]) => boolean) => GM_EVAL_CASES.some(pred);
    // Moving/looking/talking does not roll (#1247).
    for (const id of ["look-does-not-roll", "move-does-not-roll", "talk-does-not-roll"]) {
      expect(GM_EVAL_CASES.find((c) => c.id === id)?.checks).toContainEqual({
        kind: "toolNotCalled",
        name: "roll_test",
      });
    }
    // Cold Salvage has no position and effect: a typed desperate action
    // under "desperate" rolls without holding at stakes.
    expect(
      has(
        (c) =>
          c.stakesConfirm === "desperate" &&
          c.actionId === undefined &&
          c.checks.some((k) => k.kind === "paused" && k.phase === "stakes" && !k.expected)
      )
    ).toBe(true);
    // ...and doesn't spend stress: a failed roll never pauses to decide.
    expect(
      has((c) => c.checks.some((k) => k.kind === "paused" && k.phase === "decide" && !k.expected))
    ).toBe(true);
    // A staked suggestion never pauses.
    expect(
      has(
        (c) =>
          typeof c.actionId === "object" &&
          c.checks.some((k) => k.kind === "paused" && k.phase === "stakes" && !k.expected)
      )
    ).toBe(true);
    // set_party_location on travel; roll before prose; stress on a failed desperate roll.
    expect(
      has((c) => c.checks.some((k) => k.kind === "toolCalled" && k.name === "set_party_location"))
    ).toBe(true);
    expect(
      has((c) => c.checks.some((k) => k.kind === "calledBefore" && k.first === "roll_test"))
    ).toBe(true);
    expect(
      has((c) => c.checks.some((k) => k.kind === "stressChanged" && k.when !== undefined))
    ).toBe(true);
  });

  it("rejects unknown keys and unknown check kinds", () => {
    const base = { id: "a", description: "a", setup: { world: "w", seed: 1 }, input: "go" };
    expect(GmEvalCaseSchema.safeParse({ ...base, checks: [{ kind: "nope" }] }).success).toBe(false);
    expect(
      GmEvalCaseSchema.safeParse({ ...base, extra: 1, checks: [{ kind: "toolCalled", name: "x" }] })
        .success
    ).toBe(false);
    expect(GmEvalCaseSchema.safeParse({ ...base, checks: [] }).success).toBe(false);
  });
});

describe("harness pieces", () => {
  const row = (name: string, at: string, result?: unknown): LedgerToolRow => ({
    request_id: "r1",
    tool_name: name,
    status: "completed",
    result_json: result === undefined ? null : JSON.stringify({ value: result }),
    created_at: at,
  });

  it("buildEvents interleaves ledger tools and the first narration delta by time", () => {
    const rows = [
      row("roll_test", "2026-11-29T00:00:01.000Z", { outcome: "failure" }),
      row("suggest_actions", "2026-11-29T00:00:05.000Z"),
    ];
    const events = buildEvents(rows, Date.parse("2026-11-29T00:00:03.000Z"));
    expect(events.map((e) => (e.type === "tool" ? e.name : "narration"))).toEqual([
      "roll_test",
      "narration",
      "suggest_actions",
    ]);
    expect(firstRollOutcome(events)).toBe("failure");
    expect(buildEvents(rows, null)).toHaveLength(2);
  });

  it("TurnRecorder keeps turn/decision request ids and the first delta per request", () => {
    const rec = new TurnRecorder();
    rec.notePost(
      "http://x/api/sessions/s/frame/turn",
      JSON.stringify({ requestId: "a", text: "go" })
    );
    rec.notePost("http://x/api/sessions/s/frame/turn/decision", JSON.stringify({ requestId: "b" }));
    rec.notePost("http://x/api/sessions/s/characters", JSON.stringify({ requestId: "c" }));
    expect(rec.requestIds).toEqual(["a", "b"]);
    const delta = (id: string) =>
      JSON.stringify({ type: "FRAME_NARRATION_DELTA", payload: { requestId: id } });
    rec.noteMessage(delta("b"), 20);
    rec.noteMessage(delta("b"), 30);
    rec.noteMessage(delta("z"), 5);
    rec.noteMessage("not json", 1);
    expect(rec.firstNarrationAt()).toBe(20);
    rec.reset();
    expect(rec.firstNarrationAt()).toBeNull();
  });

  it("pausedAtOf reads a standing stakes pause, else an answered decision", () => {
    expect(pausedAtOf(state({ pending: "stakes" }), 0)).toBe("stakes");
    expect(pausedAtOf(state({}), 1)).toBe("decide");
    expect(pausedAtOf(state({ pending: "decide" }), 0)).toBe("decide");
    expect(pausedAtOf(state({}), 0)).toBeNull();
  });

  it("tally and exit code: non-zero when any case is below N/N", () => {
    const evalCase = GM_EVAL_CASES[0];
    const graded = (passed: boolean): RunOutcome => ({
      kind: "graded",
      sessionId: "s",
      result: evaluateCase(evalCase, obs({ events: passed ? [] : [roll("success")] })),
    });
    const allPass = tallyCase("a", [graded(true), graded(true), graded(true)]);
    const twoOfThree = tallyCase("b", [graded(true), graded(false), graded(true)]);
    const errored = tallyCase("c", [
      graded(true),
      graded(true),
      { kind: "error", stage: "graded", message: "boom" },
    ]);
    expect(allPass).toMatchObject({ passes: 3, failing: null });
    expect(twoOfThree).toMatchObject({
      passes: 2,
      failing: "toolNotCalled(roll_test): roll_test was called ×1",
    });
    expect(errored).toMatchObject({ passes: 2, failing: "graded error — boom" });
    expect(exitCodeFor([allPass], 3)).toBe(0);
    expect(exitCodeFor([allPass, twoOfThree], 3)).toBe(1);
    expect(exitCodeFor([allPass, errored], 3)).toBe(1);
    expect(exitCodeFor([], 3)).toBe(1);
    const table = formatTable([allPass, twoOfThree]);
    expect(table).toContain("3/3");
    expect(table).toContain("2/3");
  });

  it("parseRunCli: --help needs no base url; runs bounded; unknown case refused", () => {
    expect(parseRunCli(["--help"], {}).help).toBe(true);
    expect(() => parseRunCli([], {})).toThrow("--base-url is required");
    const cli = parseRunCli(
      ["--base-url", "http://localhost:3105/", "--runs", "2", "--case", "look-does-not-roll"],
      {
        RPG_MCP_DATA_DIR: "/tmp/d",
      }
    );
    expect(cli).toMatchObject({
      baseUrl: "http://localhost:3105",
      runs: 2,
      cases: ["look-does-not-roll"],
      dataDir: "/tmp/d",
    });
    expect(() => parseRunCli(["--base-url", "http://x", "--runs", "0"], {})).toThrow("--runs");
    expect(() => parseRunCli(["--base-url", "http://x", "--case", "nope"], {})).toThrow(
      'unknown case "nope"'
    );
  });

  it("sumTokens totals generation usage across shapes", () => {
    expect(
      sumTokens([
        { usageDetails: { input: 100, output: 20 } },
        { inputUsage: 5, outputUsage: 1 },
        { usage: { input: 7, output: 3 } },
        {},
      ])
    ).toEqual({ input: 112, output: 24, generations: 4 });
  });
});

describe("graded-turn socket failures", () => {
  /** A transport whose frame read fails, so runTurns stops right after opening the socket. */
  function transport(openSocket: OpenSocket): DriverTransport {
    return {
      fetch: (async () => {
        throw new Error("no server");
      }) as typeof fetch,
      randomUUID: () => "uuid-1",
      now: () => 0,
      sleep: async () => {},
      openSocket,
    };
  }

  async function play(
    openSocket: OpenSocket
  ): Promise<{ warnings: GradedTurnWarnings; printed: string[] }> {
    const printed: string[] = [];
    const warnings = new GradedTurnWarnings((m) => printed.push(m));
    await runTurns(transport(openSocket), {
      baseUrl: "http://localhost:3000",
      sessionId: "s1",
      cookie: null,
      turns: 1,
      inputs: ["look around"],
      emitWarning: warnings.emitWarning,
    }).catch(() => {});
    return { warnings, printed };
  }

  it("keeps a socket that never connects as the run's failure", async () => {
    const { warnings, printed } = await play(async () => {
      throw new Error("ECONNREFUSED");
    });
    expect(warnings.socketFailure).toMatch(/did not connect \(ECONNREFUSED\)/);
    expect(printed).toHaveLength(1);
  });

  it("keeps a socket that drops mid-turn as the run's failure", async () => {
    const { warnings } = await play(async (_url, init) => {
      init.onDisconnect();
      return { close: () => {} };
    });
    expect(warnings.socketFailure).toMatch(/disconnected/);
  });

  it("a socket that holds is no failure, and other warnings are only printed", async () => {
    const printed: string[] = [];
    const warnings = new GradedTurnWarnings((m) => printed.push(m));
    warnings.emitWarning("turn 1 still awaits a decision after 4 answers — stopping");
    expect(warnings.socketFailure).toBeNull();
    expect(printed).toHaveLength(1);
    const held = await play(async () => ({ close: () => {} }));
    expect(held.warnings.socketFailure).toBeNull();
    expect(held.printed).toEqual([]);
  });
});
