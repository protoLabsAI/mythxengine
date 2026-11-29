/**
 * Frame latency report CLI (#873 turn spans). Exercises: the strict
 * CLI parser, the pure percentile/aggregation functions, attribute
 * extraction from Langfuse's OTLP metadata shape, the paginated fetch
 * (stubbed — no network), and the markdown renderer. Lives next to
 * engine-stress.test.ts because scripts/ has no vitest project of its
 * own.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNKNOWN_WORLD,
  aggregateByWorld,
  asBoolean,
  asFiniteNumber,
  attributeRecord,
  buildObservationsUrl,
  extractFrameTurn,
  fetchTurnObservations,
  main,
  parseCli,
  percentile,
  renderMarkdownReport,
  resolveWindow,
  type FetchLike,
  type FrameTurnSpan,
  type LangfuseObservation,
} from "../../../../scripts/frame-latency-report";

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const CREDS = { LANGFUSE_PUBLIC_KEY: "pk-lf-test", LANGFUSE_SECRET_KEY: "sk-lf-test" };

function loggedOutput(): string {
  return vi
    .mocked(console.log)
    .mock.calls.map((call) => call.join(" "))
    .join("\n");
}

function erroredOutput(): string {
  return vi
    .mocked(console.error)
    .mock.calls.map((call) => call.join(" "))
    .join("\n");
}

function turn(overrides: Partial<FrameTurnSpan> = {}): FrameTurnSpan {
  return {
    sessionId: "session-1",
    world: "verdant-reach",
    msToFirstNarration: 1000,
    msToFrame: 4000,
    steps: 3,
    ...overrides,
  };
}

function observation(
  attrs: Record<string, unknown>,
  overrides: Partial<LangfuseObservation> = {}
): LangfuseObservation {
  return {
    id: "obs-1",
    name: "chat:turn",
    startTime: "2026-11-11T12:00:00.000Z",
    sessionId: "session-1",
    metadata: { attributes: attrs },
    ...overrides,
  };
}

function frameAttrs(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    "chat.transport": "frame",
    "chat.session_id": "session-1",
    "chat.world_pack_id": "verdant-reach",
    "chat.steps": 3,
    "frame.ms_to_first_narration": 1200,
    "frame.ms_to_frame": 4000,
    ...overrides,
  };
}

/**
 * The live v2 observations API flattens the span attributes into
 * top-level `attributes.<key>` metadata keys — no `attributes` key at
 * all. Verbatim from a real observation captured 2026-11-12 during the
 * br-3kh.2 baseline.
 */
function flattenedMetadata(): Record<string, unknown> {
  return {
    "scope.name": "mythxengine",
    "resourceAttributes.service.name": "mythxengine-web",
    "attributes.chat.transport": "frame",
    "attributes.frame.ms_to_frame": 53929,
    "attributes.chat.steps": 10,
  };
}

/** A FetchLike that serves canned pages in order and records every URL. */
function stubFetch(pages: Array<{ status?: number; body: unknown }>): {
  impl: FetchLike;
  calls: string[];
} {
  const calls: string[] = [];
  const impl: FetchLike = async (url) => {
    const page = pages[Math.min(calls.length, pages.length - 1)];
    calls.push(url);
    return {
      ok: (page.status ?? 200) < 400,
      status: page.status ?? 200,
      text: async () => (typeof page.body === "string" ? page.body : JSON.stringify(page.body)),
    };
  };
  return { impl, calls };
}

describe("frame latency report CLI options", () => {
  it.each([
    [["--hour", "5"]],
    [["stray"]],
    [["--hours", "0"]],
    [["--hours", "1.5"]],
    [["--hours", "12abc"]],
    [["--hours", String(8761)]],
    [["--hours"]],
    [["--hours", "--from"]],
    [["--from", "notadate"]],
    [["--from"]],
    [["--to", "2026-01-02T00:00:00Z"]],
    [["--hours", "5", "--from", "2026-01-01T00:00:00Z"]],
    [["--from", "2026-01-02T00:00:00Z", "--to", "2026-01-01T00:00:00Z"]],
    [["--max-pages", "0"]],
    [["--session"]],
    [["--base-url", "notaurl"]],
  ])("rejects %j with exit 2 and usage before any fetch", async (argv) => {
    expect(() => parseCli(argv)).toThrow();
    const fetchImpl = vi.fn<FetchLike>();
    expect(await main(argv, CREDS, { fetchImpl })).toBe(2);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(erroredOutput()).toContain("Usage:");
  });

  it("accepts a fully-specified request", () => {
    expect(
      parseCli([
        "--from",
        "2026-11-01T00:00:00Z",
        "--to",
        "2026-11-02T00:00:00Z",
        "--session",
        "session-9",
        "--base-url",
        "https://langfuse.example.com",
        "--max-pages",
        "3",
      ])
    ).toEqual({
      hours: 24,
      from: "2026-11-01T00:00:00Z",
      to: "2026-11-02T00:00:00Z",
      session: "session-9",
      baseUrl: "https://langfuse.example.com",
      maxPages: 3,
      help: false,
    });
  });

  it("resolves --hours into a window ending now", () => {
    const now = new Date("2026-11-12T10:00:00.000Z");
    const window = resolveWindow(parseCli(["--hours", "2"]), now);
    expect(window.to.toISOString()).toBe("2026-11-12T10:00:00.000Z");
    expect(window.from.toISOString()).toBe("2026-11-12T08:00:00.000Z");
  });

  it("resolves an explicit --from with --to defaulting to now", () => {
    const now = new Date("2026-11-12T10:00:00.000Z");
    const window = resolveWindow(parseCli(["--from", "2026-11-01T00:00:00Z"]), now);
    expect(window.from.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(window.to).toBe(now);
  });
});

describe("frame latency report credentials", () => {
  it("exits 1 naming both variables when neither is set", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    expect(await main(["--hours", "1"], {}, { fetchImpl })).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
    const message = erroredOutput();
    expect(message).toContain("LANGFUSE_PUBLIC_KEY");
    expect(message).toContain("LANGFUSE_SECRET_KEY");
  });

  it("exits 1 naming only the missing variable", async () => {
    expect(
      await main(["--hours", "1"], { LANGFUSE_PUBLIC_KEY: "pk" }, { fetchImpl: vi.fn<FetchLike>() })
    ).toBe(1);
    const message = erroredOutput();
    expect(message).toContain("LANGFUSE_SECRET_KEY");
    expect(message).not.toContain("LANGFUSE_PUBLIC_KEY and");
  });
});

describe("percentile", () => {
  it("returns null for an empty sample instead of a fake zero", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([], 90)).toBeNull();
  });

  it("returns the single value for a one-element sample", () => {
    expect(percentile([7], 50)).toBe(7);
    expect(percentile([7], 90)).toBe(7);
  });

  it("interpolates linearly between ranks", () => {
    expect(percentile([10, 20], 50)).toBe(15);
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5], 90)).toBeCloseTo(4.6, 10);
    // Unsorted input sorts first.
    expect(percentile([20, 10], 50)).toBe(15);
  });
});

describe("aggregateByWorld", () => {
  const fixture: FrameTurnSpan[] = [
    // World A: 5 turns, one of which never streamed narration (null) and
    // one of which errored before the frame was stored (null frame/steps).
    turn({ msToFirstNarration: 100, msToFrame: 1000, steps: 1 }),
    turn({ msToFirstNarration: 200, msToFrame: 2000, steps: 2 }),
    turn({ msToFirstNarration: 300, msToFrame: 3000, steps: 3 }),
    turn({ msToFirstNarration: 400, msToFrame: 4000, steps: 4 }),
    turn({ msToFirstNarration: null, msToFrame: 5000, steps: 5 }),
    // World B: 2 turns.
    turn({ world: "ashen-coast", msToFirstNarration: 50, msToFrame: 500, steps: 2 }),
    turn({
      world: "ashen-coast",
      msToFirstNarration: 150,
      msToFrame: null,
      steps: null,
    }),
    // No world pack: 1 turn with no metrics at all.
    turn({
      world: null,
      msToFirstNarration: null,
      msToFrame: null,
      steps: null,
    }),
  ];

  it("computes per-world percentiles, step stats and count", () => {
    const stats = aggregateByWorld(fixture);
    expect(stats.map((s) => [s.world, s.turns])).toEqual([
      ["verdant-reach", 5],
      ["ashen-coast", 2],
      [UNKNOWN_WORLD, 1],
    ]);

    const [a, b, unknown] = stats;
    // First-narration percentiles over the 4 turns that streamed prose.
    expect(a.firstNarrationP50).toBe(250);
    expect(a.firstNarrationP90).toBeCloseTo(370, 10);
    expect(a.frameP50).toBe(3000);
    expect(a.frameP90).toBeCloseTo(4600, 10);
    expect(a.stepsMean).toBe(3);
    expect(a.stepsP90).toBeCloseTo(4.6, 10);

    expect(b.firstNarrationP50).toBe(100);
    expect(b.firstNarrationP90).toBeCloseTo(140, 10);
    expect(b.frameP50).toBe(500);
    expect(b.frameP90).toBe(500);
    expect(b.stepsMean).toBe(2);
    expect(b.stepsP90).toBe(2);

    expect(unknown.firstNarrationP50).toBeNull();
    expect(unknown.frameP50).toBeNull();
    expect(unknown.stepsMean).toBeNull();
  });

  it("counts a turn without ms_to_first_narration while excluding it from the percentile", () => {
    const stats = aggregateByWorld([
      turn({ msToFirstNarration: 100 }),
      turn({ msToFirstNarration: null }),
    ]);
    expect(stats).toHaveLength(1);
    expect(stats[0].turns).toBe(2);
    expect(stats[0].firstNarrationP50).toBe(100);
    expect(stats[0].firstNarrationP90).toBe(100);
  });
});

describe("extractFrameTurn", () => {
  it("reads the #873 attributes off an OTLP-shaped observation", () => {
    expect(extractFrameTurn(observation(frameAttrs()))).toEqual({
      sessionId: "session-1",
      world: "verdant-reach",
      msToFirstNarration: 1200,
      msToFrame: 4000,
      steps: 3,
    });
  });

  it("coerces the string forms Langfuse stores for metadata values", () => {
    const extracted = extractFrameTurn(
      observation(
        frameAttrs({
          "chat.steps": "4",
          "frame.ms_to_first_narration": "1250",
          "frame.ms_to_frame": "4100",
        })
      )
    );
    expect(extracted).toMatchObject({
      msToFirstNarration: 1250,
      msToFrame: 4100,
      steps: 4,
    });
  });

  it("accepts metadata.attributes serialized as a JSON string", () => {
    const extracted = extractFrameTurn(
      observation({}, { metadata: { attributes: JSON.stringify(frameAttrs()) } })
    );
    expect(extracted).toMatchObject({ world: "verdant-reach", msToFirstNarration: 1200 });
  });

  it("reads the live v2 shape where attributes flatten into top-level metadata keys", () => {
    // Only the de-prefixed attributes.* keys survive; scope.* and
    // resourceAttributes.* are ignored.
    expect(attributeRecord(flattenedMetadata())).toEqual({
      "chat.transport": "frame",
      "frame.ms_to_frame": 53929,
      "chat.steps": 10,
    });
    expect(extractFrameTurn(observation({}, { metadata: flattenedMetadata() }))).toEqual({
      sessionId: "session-1",
      world: null,
      msToFirstNarration: null,
      msToFrame: 53929,
      steps: 10,
    });
  });

  it("accepts capitalised boolean strings case-insensitively", () => {
    expect(asBoolean("True")).toBe(true);
    expect(asBoolean("False")).toBe(false);
    expect(asBoolean("yes")).toBeNull();
  });

  it("excludes spans of another transport and spans without one", () => {
    expect(extractFrameTurn(observation(frameAttrs({ "chat.transport": "chat" })))).toBeNull();
    expect(extractFrameTurn(observation({ "chat.steps": 3 }))).toBeNull();
    expect(extractFrameTurn(observation({}, { metadata: null }))).toBeNull();
  });

  it("keeps a frame turn with no metrics so it still counts", () => {
    expect(extractFrameTurn(observation({ "chat.transport": "frame" }))).toEqual({
      sessionId: "session-1",
      world: null,
      msToFirstNarration: null,
      msToFrame: null,
      steps: null,
    });
  });

  it("prefers the chat.session_id attribute over the observation's sessionId", () => {
    const withAttr = extractFrameTurn(
      observation(frameAttrs({ "chat.session_id": "attr-session" }))
    );
    expect(withAttr?.sessionId).toBe("attr-session");
    const withoutAttr = extractFrameTurn(
      observation(frameAttrs({ "chat.session_id": undefined }), { sessionId: "obs-session" })
    );
    expect(withoutAttr?.sessionId).toBe("obs-session");
  });

  it("attribute helpers reject the shapes they cannot read", () => {
    expect(attributeRecord(null)).toEqual({});
    expect(attributeRecord({ attributes: "not json" })).toEqual({});
    expect(attributeRecord({ attributes: [1, 2] })).toEqual({});
    expect(asFiniteNumber("1e3")).toBeNull();
    expect(asFiniteNumber(Number.NaN)).toBeNull();
    expect(asFiniteNumber("12abc")).toBeNull();
    expect(asBoolean("yes")).toBeNull();
    expect(asBoolean(1)).toBeNull();
  });
});

describe("fetchTurnObservations", () => {
  const config = {
    publicKey: "pk-lf-test",
    secretKey: "sk-lf-test",
    baseUrl: "https://langfuse.example.com",
  };
  const window = {
    from: new Date("2026-11-11T00:00:00.000Z"),
    to: new Date("2026-11-12T00:00:00.000Z"),
  };

  it("builds the v2 observations query with the attribute expansion", () => {
    const url = new URL(buildObservationsUrl(config.baseUrl, window, "session-9", "cur"));
    expect(url.pathname).toBe("/api/public/v2/observations");
    expect(url.searchParams.get("name")).toBe("chat:turn");
    expect(url.searchParams.get("fromStartTime")).toBe("2026-11-11T00:00:00.000Z");
    expect(url.searchParams.get("toStartTime")).toBe("2026-11-12T00:00:00.000Z");
    expect(url.searchParams.get("fields")).toBe("core,basic,metadata");
    expect(url.searchParams.get("expandMetadata")).toBe("attributes");
    expect(url.searchParams.get("sessionId")).toBe("session-9");
    expect(url.searchParams.get("cursor")).toBe("cur");
  });

  it("follows the cursor across pages and Zod-parses each one", async () => {
    const { impl, calls } = stubFetch([
      { body: { data: [observation(frameAttrs(), { id: "a" })], meta: { cursor: "next-page" } } },
      { body: { data: [observation(frameAttrs(), { id: "b" })], meta: {} } },
    ]);
    const result = await fetchTurnObservations(config, window, undefined, 10, impl);
    expect(result.observations.map((o) => o.id)).toEqual(["a", "b"]);
    expect(result.pages).toBe(2);
    expect(result.truncated).toBe(false);
    expect(calls[0]).not.toContain("cursor=");
    expect(calls[1]).toContain("cursor=next-page");
    expect(calls[0]).not.toContain("sessionId=");
  });

  it("reports truncation when the page cap cuts off a live cursor", async () => {
    const { impl } = stubFetch([
      { body: { data: [observation(frameAttrs())], meta: { cursor: "more" } } },
    ]);
    const result = await fetchTurnObservations(config, window, undefined, 1, impl);
    expect(result.pages).toBe(1);
    expect(result.truncated).toBe(true);
  });

  it("throws on a non-2xx response and on a shape mismatch", async () => {
    const unauthorized = stubFetch([{ status: 401, body: { message: "unauthorized" } }]);
    await expect(
      fetchTurnObservations(config, window, undefined, 1, unauthorized.impl)
    ).rejects.toThrow(/401/);

    const wrongShape = stubFetch([{ body: { rows: [] } }]);
    await expect(
      fetchTurnObservations(config, window, undefined, 1, wrongShape.impl)
    ).rejects.toThrow(/did not match/);

    const notJson = stubFetch([{ body: "<html>gateway error</html>" }]);
    await expect(fetchTurnObservations(config, window, undefined, 1, notJson.impl)).rejects.toThrow(
      /did not match/
    );
  });
});

describe("renderMarkdownReport", () => {
  const context = {
    from: new Date("2026-11-11T00:00:00.000Z"),
    to: new Date("2026-11-12T00:00:00.000Z"),
  };

  it("renders a per-world markdown table with an all-worlds summary row", () => {
    const turns = [
      turn({ msToFirstNarration: 370.4 }),
      turn({ world: "ashen-coast", msToFirstNarration: null, msToFrame: null, steps: null }),
    ];
    const report = renderMarkdownReport(aggregateByWorld(turns), turns, context);
    expect(report).toContain("## Frame latency report");
    expect(report).toContain("- Window (UTC): 2026-11-11T00:00:00.000Z → 2026-11-12T00:00:00.000Z");
    expect(report).toContain("- Session: all");
    expect(report).toContain("- Frame turns: 2");
    expect(report).toContain("| World | Turns | 1st narration p50 (ms) |");
    expect(report).toContain("| verdant-reach | 1 | 370 | 370 | 4000 | 4000 | 3 | 3 |");
    // The world with no samples renders em dashes, never zeros.
    expect(report).toContain("| ashen-coast | 1 | — | — | — | — | — | — |");
    expect(report).toContain("| **all** | 2 | 370 | 370 | 4000 | 4000 | 3 | 3 |");
  });

  it("omits the summary row for a single world and names the session filter", () => {
    const turns = [turn()];
    const report = renderMarkdownReport(aggregateByWorld(turns), turns, {
      ...context,
      session: "session-9",
    });
    expect(report).toContain("- Session: session-9");
    expect(report).not.toContain("**all**");
  });

  it("says so when the window holds no frame turns", () => {
    const report = renderMarkdownReport([], [], context);
    expect(report).toContain("- Frame turns: 0");
    expect(report).toContain("No frame turns found in this window.");
  });
});

describe("frame latency report end to end", () => {
  it("fetches, filters to the frame transport, aggregates and prints the table", async () => {
    const { impl, calls } = stubFetch([
      {
        body: {
          data: [
            observation(frameAttrs(), { id: "a" }),
            observation(frameAttrs({ "chat.transport": "chat" }), { id: "legacy" }),
            observation(
              frameAttrs({
                "frame.ms_to_first_narration": undefined,
                "chat.steps": 5,
                "frame.ms_to_frame": 6000,
              }),
              { id: "b" }
            ),
          ],
          meta: {},
        },
      },
    ]);
    const code = await main(
      ["--from", "2026-11-11T00:00:00Z", "--to", "2026-11-12T00:00:00Z"],
      { ...CREDS, LANGFUSE_BASE_URL: "https://langfuse.example.com" },
      { fetchImpl: impl }
    );
    expect(code).toBe(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("https://langfuse.example.com/api/public/v2/observations");
    const output = loggedOutput();
    expect(output).toContain("- Frame turns: 2");
    // p50/p90 of [1200] (turn b has no narration timing), frame [4000, 6000],
    // steps [3, 5].
    expect(output).toContain("| verdant-reach | 2 | 1200 | 1200 | 5000 | 5800 | 4 | 4.8 |");
  });

  it("counts frame turns whose attributes arrive flattened (live v2 API)", async () => {
    const { impl } = stubFetch([
      {
        body: {
          data: [observation({}, { id: "flat", metadata: flattenedMetadata() })],
          meta: {},
        },
      },
    ]);
    const code = await main(
      ["--from", "2026-11-11T00:00:00Z", "--to", "2026-11-12T00:00:00Z"],
      { ...CREDS, LANGFUSE_BASE_URL: "https://langfuse.example.com" },
      { fetchImpl: impl }
    );
    expect(code).toBe(0);
    const output = loggedOutput();
    expect(output).toContain("- Frame turns: 1");
    // The baseline fixture has no narration timing or world pack id.
    expect(output).toContain(`| ${UNKNOWN_WORLD} | 1 | — | — | 53929 | 53929 | 10 | 10 |`);
  });

  it("passes the session filter through to the query", async () => {
    const { impl, calls } = stubFetch([{ body: { data: [], meta: {} } }]);
    const code = await main(["--hours", "1", "--session", "session-9"], CREDS, {
      fetchImpl: impl,
      now: new Date("2026-11-12T10:00:00.000Z"),
    });
    expect(code).toBe(0);
    expect(calls[0]).toContain("sessionId=session-9");
    expect(calls[0]).toContain("fromStartTime=2026-11-12T09%3A00%3A00.000Z");
    expect(loggedOutput()).toContain("No frame turns found in this window.");
  });

  it("exits 1 with the fetch error when Langfuse is unreachable", async () => {
    const fetchImpl: FetchLike = async () => {
      throw new Error("ECONNREFUSED");
    };
    expect(await main(["--hours", "1"], CREDS, { fetchImpl })).toBe(1);
    expect(erroredOutput()).toContain("Langfuse fetch failed");
    expect(erroredOutput()).toContain("ECONNREFUSED");
  });

  it("warns on stderr when the page cap truncated the window", async () => {
    const { impl } = stubFetch([
      { body: { data: [observation(frameAttrs())], meta: { cursor: "more" } } },
    ]);
    expect(await main(["--hours", "1", "--max-pages", "1"], CREDS, { fetchImpl: impl })).toBe(0);
    expect(erroredOutput()).toContain("partial window");
  });

  it("prints usage and exits 0 on --help", async () => {
    const fetchImpl = vi.fn<FetchLike>();
    expect(await main(["--help"], {}, { fetchImpl })).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(loggedOutput()).toContain("Usage:");
  });
});

describe("prompt-cache totals per turn (#1291 S1)", () => {
  it("reads the gm.* cache totals off the turn span", () => {
    expect(
      extractFrameTurn(
        observation(
          frameAttrs({
            "frame.turn": "7",
            "gm.cache_read_tokens": "1800",
            "gm.cache_write_tokens": 200,
            "gm.input_tokens": 2400,
          })
        )
      )?.cache
    ).toEqual({ turn: 7, readTokens: 1800, writeTokens: 200, inputTokens: 2400 });
  });

  it("leaves cache out for a turn whose provider reported no cache fields", () => {
    expect(extractFrameTurn(observation(frameAttrs()))).not.toHaveProperty("cache");
  });

  it("prints cache read vs input tokens per turn, only when a turn carries them", () => {
    const context = {
      from: new Date("2026-11-11T00:00:00.000Z"),
      to: new Date("2026-11-12T00:00:00.000Z"),
    };
    const turns = [
      turn({ cache: { turn: 2, readTokens: 0, writeTokens: 900, inputTokens: 1000 } }),
      turn({ cache: { turn: 1, readTokens: 1500, writeTokens: null, inputTokens: 2000 } }),
      turn(),
    ];
    const report = renderMarkdownReport(aggregateByWorld(turns), turns, context);
    expect(report).toContain("### Prompt cache per turn");
    expect(report).toContain(
      "| session-1 | 1 | 1500 | — | 2000 | 75% |\n| session-1 | 2 | 0 | 900 | 1000 | 0% |"
    );

    const plain = [turn()];
    expect(renderMarkdownReport(aggregateByWorld(plain), plain, context)).not.toContain(
      "Prompt cache"
    );
  });
});
