import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Harness = typeof import("../../../../scripts/chat-harness");
type Chunk = Record<string, unknown>;
const prose: Chunk[] = [{ type: "text-delta", delta: "The bridge holds." }];
let harness: Harness;
let directory: string;
let previousExitCode: typeof process.exitCode;
let requests: string[];
let chatReplies: Array<Chunk[] | Response>;
let override: (url: URL, init?: RequestInit) => Response | undefined;

function scenario(value: unknown, name = "scenario.json"): string {
  const path = join(directory, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function output(): string {
  const path = join(directory, "output");
  mkdirSync(path);
  return path;
}

function artifact(path: string, prefix: string) {
  const filename = readdirSync(path).find((name) => name.startsWith(prefix));
  expect(filename).toBeDefined();
  return JSON.parse(readFileSync(join(path, filename!), "utf8"));
}

async function complete(command: Promise<void>): Promise<void> {
  // Drain the trace-flush delay without waiting or contacting a telemetry service.
  const result = command.then(
    () => ({ error: null }),
    (error: unknown) => ({ error })
  );
  await vi.runAllTimersAsync();
  const settled = await result;
  if (settled.error) throw settled.error;
}

beforeEach(async () => {
  previousExitCode = process.exitCode;
  process.exitCode = undefined;
  directory = mkdtempSync(join(tmpdir(), "mythx-harness-test-"));
  requests = [];
  chatReplies = [];
  override = () => undefined;
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(process, "loadEnvFile").mockImplementation(() => {
    throw new Error("Tests must not load an environment file");
  });
  vi.stubEnv("HARNESS_BASE_URL", "http://harness.invalid");
  for (const key of [
    "LANGFUSE_BASE_URL",
    "LANGFUSE_URL",
    "LANGFUSE_PUBLIC_KEY",
    "LANGFUSE_SECRET_KEY",
  ]) {
    vi.stubEnv(key, "");
  }
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(input);
      expect(url.origin).toBe("http://harness.invalid");
      const method = init?.method ?? "GET";
      requests.push(`${method} ${url.pathname}`);
      const response = override(url, init);
      if (response) return response;
      if (url.pathname === "/api/sessions" && method === "POST") return Response.json({});
      if (url.pathname.endsWith("/characters") && method === "POST")
        return Response.json({ characterId: "pc" });
      if (url.pathname.endsWith("/token") && method === "POST") {
        return Response.json({}, { headers: { "set-cookie": "mythx-session=fixture; HttpOnly" } });
      }
      if (url.pathname.endsWith("/acts/active")) {
        if (method === "GET") return Response.json({ act: { messages: [] } });
        if (method === "POST") return Response.json({});
      }
      if (url.pathname === "/api/chat" && method === "POST") {
        const reply = chatReplies.shift() ?? prose;
        if (reply instanceof Response) return reply;
        return new Response(
          reply.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n",
          {
            headers: { "content-type": "text/event-stream" },
          }
        );
      }
      if (url.pathname === "/api/player-agent/decide" && method === "POST")
        return Response.json({ utterance: "" });
      throw new Error(`Unexpected offline fixture request: ${method} ${url.pathname}`);
    })
  );
  vi.resetModules();
  harness = await import("../../../../scripts/chat-harness");
  expect(process.loadEnvFile).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

afterEach(() => {
  process.exitCode = previousExitCode;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

/** A chat response whose SSE body is exactly `body` — no framing added. */
function rawStream(body: string): Response {
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

/** An SSE body delivered in explicit pieces, so chunk boundaries can fall
 *  wherever a test wants them — including through the middle of a JSON
 *  payload, which is the normal case over a real socket. */
function chunkedStream(pieces: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(encoder.encode(piece));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } }
  );
}

describe("chat harness offline command outcomes", () => {
  it("preserves successful complete script evidence", async () => {
    const path = scenario(["Cross the bridge.", "Look around."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));
    expect(process.exitCode).toBeUndefined();
    expect(artifact(out, "session.session")).toMatchObject({
      turnCount: 2,
      expectedTurnCount: 2,
      errorCount: 0,
      failures: [],
    });
    expect(requests.filter((request) => request === "POST /api/chat")).toHaveLength(2);
  });

  it.each(["eval", "regression"] as const)(
    "retains a first-turn HTTP failure in %s",
    async (mode) => {
      const path = scenario(["Act.", "Continue."]);
      const out = output();
      chatReplies.push(new Response("Unavailable", { status: 500 }));
      await complete(
        mode === "eval"
          ? harness.runEval(["fixture", path, "--out-dir", out])
          : harness.runRegression(["fixture", directory, "--out-dir", out])
      );
      expect(process.exitCode).toBe(1);
      const record = artifact(out, `${mode}-`);
      const summary = mode === "eval" ? record.results[0] : record.runs[0];
      expect(summary).toMatchObject({ turnCount: 0, expectedTurnCount: 2, errorCount: 1 });
      expect(summary.failures[0]).toMatchObject({
        scope: "turn 1",
        message: expect.stringContaining("500"),
      });
    }
  );

  it("keeps successful turns when a later scripted request fails", async () => {
    const path = scenario(["Act.", "Continue.", "Finish."]);
    const out = output();
    chatReplies.push(prose, new Response("Unavailable", { status: 500 }));
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));
    expect(process.exitCode).toBe(1);
    expect(artifact(out, "session.session")).toMatchObject({
      turnCount: 1,
      expectedTurnCount: 3,
      errorCount: 1,
      failures: [{ scope: "turn 2", message: expect.stringContaining("500") }],
    });
    expect(requests.filter((request) => request === "POST /api/chat")).toHaveLength(2);
  });

  it.each(["eval", "regression"] as const)(
    "fails %s when every session cannot be created",
    async (mode) => {
      const path = scenario(["Act."]);
      const out = output();
      override = (url) =>
        url.pathname === "/api/sessions" ? new Response("Unavailable", { status: 500 }) : undefined;
      await complete(
        mode === "eval"
          ? harness.runEval(["fixture", path, "--repeat", "2", "--out-dir", out])
          : harness.runRegression(["fixture", directory, "--out-dir", out])
      );
      expect(process.exitCode).toBe(1);
      const record = artifact(out, `${mode}-`);
      expect(record.failures.length).toBe(mode === "eval" ? 2 : 1);
      expect(mode === "eval" ? record.results : record.runs).toEqual([]);
    }
  );

  it.each(
    [
      [],
      { messages: [42] },
      { messages: [" "] },
      { messages: ["Act"], asserts: { "2": { toolCallsMustInclude: ["attack"] } } },
      { messages: ["Act"], asserts: { "1": { typo: ["attack"] } } },
    ].map((value) => ({ value }))
  )("rejects malformed or empty regression evidence before requests: $value", async ({ value }) => {
    scenario(value);
    await complete(harness.runRegression(["fixture", directory]));
    expect(process.exitCode).toBe(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("records unreadable scenario entries instead of dropping them", async () => {
    writeFileSync(join(directory, "invalid.json"), "{");
    mkdirSync(join(directory, "folder.json"));
    const out = output();
    await complete(harness.runRegression(["fixture", directory, "--out-dir", out]));
    expect(process.exitCode).toBe(1);
    expect(artifact(out, "regression-")).toMatchObject({ expectedScenarios: 2, runs: [] });
    expect(artifact(out, "regression-").failures).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["eval", "script"] as const)("assertion failures fail %s", async (mode) => {
    const path = scenario({
      messages: ["Act."],
      asserts: { "1": { toolCallsMustInclude: ["attack"] } },
    });
    await complete(
      mode === "eval"
        ? harness.runEval(["fixture", path])
        : harness.runScript(["session", "pc", path])
    );
    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("attack"));
  });

  it.each(
    [
      [{ type: "error", errorText: "Model unavailable" }],
      [],
      [
        { type: "tool-input-available", toolName: "attack", toolCallId: "call", input: {} },
        { type: "tool-output-error", toolCallId: "call", errorText: "Handler failed" },
      ],
    ].map((chunks) => ({ chunks }))
  )("turn command rejects empty or errored response evidence: $chunks", async ({ chunks }) => {
    chatReplies.push(chunks);
    await complete(harness.runTurn(["session", "pc", "Act."]));
    expect(process.exitCode).toBe(1);
  });

  it.each(["GET", "POST"])("fails script on act-history %s errors", async (method) => {
    const path = scenario(["Act."]);
    override = (url, init) =>
      url.pathname.endsWith("/acts/active") && (init?.method ?? "GET") === method
        ? new Response("Storage failed", { status: 500 })
        : undefined;
    await complete(harness.runScript(["session", "pc", path]));
    expect(process.exitCode).toBe(1);
    if (method === "GET") expect(requests).not.toContain("POST /api/chat");
  });

  it("preserves explicit rate-limit status and stops later turns", async () => {
    const path = scenario(["Act.", "Continue."]);
    chatReplies.push([{ type: "error", errorText: "Provider rate limit" }]);
    await complete(harness.runEval(["fixture", path]));
    expect(process.exitCode).toBe(2);
    expect(requests.filter((request) => request === "POST /api/chat")).toHaveLength(1);
  });

  it("does not infer exhausted quota from HTTP 429", async () => {
    const path = scenario(["Act."]);
    chatReplies.push(new Response("Busy", { status: 429 }));
    await complete(harness.runEval(["fixture", path]));
    expect(process.exitCode).toBe(1);
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("quota"));
  });

  it("autoplay fails when an empty player response truncates the run", async () => {
    await complete(
      harness.runAutoplay(["fixture", "--archetype", "archetype:fixture", "--turns", "2"])
    );
    expect(process.exitCode).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("1/2 turns"));
  });

  // ─── Stream integrity (#708) ──────────────────────────────────────

  it("accepts a stream whose chunk boundaries fall inside a JSON payload", async () => {
    const event = JSON.stringify({ type: "text-delta", delta: "The bridge holds." });
    const body = `data: ${event}\n\ndata: [DONE]\n\n`;
    // Split mid-payload, the way a socket would.
    const cut = Math.floor(body.length / 2);
    chatReplies.push(chunkedStream([body.slice(0, cut), body.slice(cut)]));

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    expect(process.exitCode).toBeUndefined();
    const summary = artifact(out, "session.session");
    expect(summary.errorCount).toBe(0);
    expect(summary.records[0].assistantText).toBe("The bridge holds.");
    expect(summary.records[0].streamTerminated).toBe(true);
  });

  it("fails a stream that ends without its terminal marker", async () => {
    const event = JSON.stringify({ type: "text-delta", delta: "The bridge holds." });
    chatReplies.push(rawStream(`data: ${event}\n\n`));

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    expect(process.exitCode).toBe(1);
    const summary = artifact(out, "session.session");
    // The prose that did arrive is kept — the run failed, the evidence did not vanish.
    expect(summary.records[0].assistantText).toBe("The bridge holds.");
    expect(summary.records[0].streamTerminated).toBe(false);
    expect(summary.records[0].errors).toContainEqual(expect.stringContaining("[DONE]"));
  });

  it("fails a stream that stops mid-line, quoting the fragment", async () => {
    const partial = '{"type":"text-delta","delta":"The bridge ho';
    chatReplies.push(rawStream(`data: ${partial}`));

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    expect(process.exitCode).toBe(1);
    const errors = artifact(out, "session.session").records[0].errors as string[];
    expect(errors).toContainEqual(expect.stringContaining("ended mid-line"));
    expect(errors.join(" ")).toContain("The bridge ho");
  });

  it("fails a stream carrying malformed JSON instead of dropping it", async () => {
    const good = JSON.stringify({ type: "text-delta", delta: "Prose." });
    chatReplies.push(rawStream(`data: {"type":"text-delta",\ndata: ${good}\n\ndata: [DONE]\n\n`));

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    expect(process.exitCode).toBe(1);
    const record = artifact(out, "session.session").records[0];
    expect(record.errors).toContainEqual(expect.stringContaining("malformed stream event"));
    // The salvageable half of the stream is still recorded.
    expect(record.assistantText).toBe("Prose.");
  });

  it("keeps a tool called in an early round when a later round returns clean prose", async () => {
    // Round one calls an interactive tool; the harness auto-responds and
    // the model finishes with prose. Reading only the last assistant
    // message lost the tool call entirely.
    chatReplies.push(
      [
        {
          type: "tool-input-available",
          toolCallId: "call-1",
          toolName: "requestConfirmation",
          input: { prompt: "Which way?" },
        },
      ],
      prose
    );

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    const record = artifact(out, "session.session").records[0];
    expect(record.toolCalls.map((call: { name: string }) => call.name)).toContain(
      "requestConfirmation"
    );
    expect(record.assistantText).toBe("The bridge holds.");
  });

  it("records a telemetry failure without failing an otherwise complete turn", async () => {
    for (const [key, value] of [
      ["LANGFUSE_BASE_URL", "http://harness.invalid"],
      ["LANGFUSE_PUBLIC_KEY", "public"],
      ["LANGFUSE_SECRET_KEY", "secret"],
    ]) {
      vi.stubEnv(key, value);
    }
    vi.resetModules();
    harness = await import("../../../../scripts/chat-harness");
    override = (url) => {
      if (url.pathname.startsWith("/api/public/traces")) throw new Error("Langfuse unreachable");
      return undefined;
    };

    const path = scenario(["Act."]);
    const out = output();
    await complete(harness.runScript(["session", "pc", path, "--out-dir", out]));

    // The gameplay turn completed. Enrichment did not. Those are different facts.
    expect(process.exitCode).toBeUndefined();
    const summary = artifact(out, "session.session");
    expect(summary).toMatchObject({ turnCount: 1, errorCount: 0 });
    expect(summary.records[0].traceError).toContain("Langfuse unreachable");
    expect(summary.records[0].assistantText).toBe("The bridge holds.");
  });

  it.each([
    ["--repeat", "0"],
    ["--repeat", "NaN"],
    ["--concurrency", "0"],
    ["--concurrency", "1.5"],
    ["--models", ","],
    ["--concurrency"],
  ])("rejects options that can schedule zero work: %j", async (...flags) => {
    const path = scenario(["Act."]);
    await expect(harness.runEval(["fixture", path, ...flags])).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([["NaN"], ["-1"], ["1.5"], ["Infinity"], [""], ["4294967296"]])(
    "rejects a malformed --seed %j before requests",
    async (seed) => {
      const path = scenario(["Act."]);
      await expect(harness.runEval(["fixture", path, "--seed", seed])).rejects.toThrow("--seed");
      expect(fetch).not.toHaveBeenCalled();
    }
  );
});

// ─── Seeded isolation (#709) ─────────────────────────────────────────
// Exercises the harness CLI runners against an offline fetch fake: the
// chat route is simulated, not executed.

describe("chat harness seeded runs", () => {
  const RESPONSES = Array.from({ length: 16 }, (_, i) => `Reply ${i}`);

  /** Every job's dialogue picks, keyed by the job label. */
  async function evalPicks(extra: string[]): Promise<Record<string, string[]>> {
    const labels = new Map<string, string>();
    const picks: Record<string, string[]> = {};
    override = (url, init) => {
      const method = init?.method ?? "GET";
      if (url.pathname === "/api/sessions" && method === "POST") {
        const body = JSON.parse(String(init!.body)) as { sessionId: string; name: string };
        labels.set(body.sessionId, body.name);
        return undefined;
      }
      if (url.pathname !== "/api/chat") return undefined;
      const body = JSON.parse(String(init!.body)) as {
        sessionId: string;
        messages: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
      };
      const label = labels.get(body.sessionId)!;
      const last = body.messages[body.messages.length - 1];
      const answered = last.parts.find((p) => p.state === "output-available");
      const chunks: Chunk[] = answered
        ? prose
        : [
            {
              type: "tool-input-available",
              toolCallId: `call-${body.messages.length}`,
              toolName: "showDialogue",
              input: { responses: RESPONSES },
            },
          ];
      if (answered) {
        (picks[label] ??= []).push(
          (answered.output as { selectedResponse: string }).selectedResponse
        );
      }
      return new Response(
        chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } }
      );
    };
    const path = scenario(["Act.", "Again.", "Once more."]);
    await complete(
      harness.runEval([
        "fixture",
        path,
        "--models",
        "m1,m2",
        "--repeat",
        "3",
        "--auto-tool",
        "random",
        "--seed",
        "7",
        ...extra,
      ])
    );
    expect(process.exitCode).toBeUndefined();
    return picks;
  }

  it("gives every job its own draws, unchanged by concurrency or a prior run", async () => {
    const serial = await evalPicks(["--concurrency", "1"]);
    const parallel = await evalPicks(["--concurrency", "6"]);
    expect(Object.keys(serial).sort()).toEqual(["m1#1", "m1#2", "m1#3", "m2#1", "m2#2", "m2#3"]);
    for (const picks of Object.values(serial)) expect(picks).toHaveLength(3);
    // Same seed, same job → same picks, however the jobs were scheduled
    // and even though another seeded run already happened in-process.
    expect(parallel).toEqual(serial);
    // Jobs are independent streams, not one shared generator.
    expect(new Set(Object.values(serial).map((p) => p.join("|"))).size).toBe(6);
  });

  it("derives job seeds from identity, not from scheduling position", () => {
    expect(harness.deriveSeed(7, "m1#1")).toBe(harness.deriveSeed(7, "m1#1"));
    expect(harness.deriveSeed(7, "m1#1")).not.toBe(harness.deriveSeed(7, "m1#2"));
    expect(harness.deriveSeed(7, "m1#1")).not.toBe(harness.deriveSeed(8, "m1#1"));
    const a = harness.createRng(3);
    const b = harness.createRng(3);
    a();
    // A second generator for the same seed is not advanced by the first.
    expect(b()).toBe(harness.createRng(3)());
  });
});
