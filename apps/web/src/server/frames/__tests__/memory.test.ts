/**
 * Frame memory (#710): beats that leave the replay window reach the GM as
 * story pages — once each, with provenance back to the frames they came
 * from.
 *
 * Played through the production path: the frame turn route, admission,
 * the executor, the shared tool registry, real SQLite in a temp directory
 * this file owns, the real GM prompt inputs and system-prompt builder,
 * and the real story-page lifecycle. Two things are synthetic: the models
 * (a scripted GM and a scripted summarizer — no provider calls, no
 * credentials) and `after()`, which the tests capture so they can run the
 * post-response pass exactly when a real server would.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  type GameFrame,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { rmSync } from "node:fs";
import { issueSessionToken, SESSION_COOKIE_NAME } from "../../../lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-memory-"));
  return {
    directory,
    dbPath: join(directory, "memory.db"),
    gm: undefined as unknown,
    summarizer: undefined as unknown,
    publish: vi.fn(),
    /** Work the route handed to next/server's after(), not yet run. */
    afterTasks: [] as Array<() => unknown>,
  };
});

vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
// The GM runs as the orchestrator; story pages are written by the
// scene-framer role. Each gets its own scripted model.
vi.mock("../../../lib/ai-provider", async () => {
  // BOOKKEEP (after NARRATE) goes to a silent model, off the scripted GM.
  const { withBookkeepModel } = await import("./helpers/bookkeep-model");
  return {
    getModel: (_id: string | undefined, role?: string) =>
      role === "scene-framer"
        ? fixture.summarizer
        : withBookkeepModel(fixture.gm as MockLanguageModelV3),
  };
});
vi.mock("@mythxengine/agents", () => ({
  startChatTurnSpan: () => ({
    span: { setAttributes: vi.fn() },
    runInContext: <T>(fn: () => T): T => fn(),
  }),
  endChatTurnSpan: vi.fn(),
  startChildSpan: () => ({ setAttribute: vi.fn() }),
  endChildSpan: vi.fn(),
  setActiveSpanAttributes: vi.fn(),
  setSpanIO: vi.fn(),
  setTraceIO: vi.fn(),
  withSessionSpan: (_name: string, _sessionId: string, _attrs: unknown, run: () => unknown) =>
    run(),
}));
vi.mock("../scene-art", () => ({ pictureArtAvailable: vi.fn(), requestPicture: vi.fn() }));
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => unknown) => {
    fixture.afterTasks.push(task);
  },
}));

type RouteModule = typeof import("@/app/api/sessions/[sessionId]/frame/turn/route");
type MemoryModule = typeof import("../memory");
type ContextModule = typeof import("../../../lib/sqlite-tool-context");

/** The app as one server process sees it; replaced wholesale by reload(). */
let app: { route: RouteModule; memory: MemoryModule; context: ContextModule };
async function boot(): Promise<void> {
  app = {
    route: await import("@/app/api/sessions/[sessionId]/frame/turn/route"),
    memory: await import("../memory"),
    context: await import("../../../lib/sqlite-tool-context"),
  };
}
await boot();

/**
 * A process restart: every connection closed, every app module (and the
 * singletons they cache) evaluated afresh. Only the database file carries
 * over — which is the point.
 */
async function reload(): Promise<void> {
  closeSqliteConnections();
  vi.resetModules();
  await boot();
}

// ── Scripted models ───────────────────────────────────────────────────

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

const USAGE = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

/**
 * The GM narrates each turn from this queue: RESOLVE stops at once with no
 * tool calls, then the tool-free NARRATE call takes the next line.
 */
const gmLines: string[] = [];
/** Resolved before the GM answers; lets a test hold a turn open. */
let gmGate: Promise<void> = Promise.resolve();
function scriptedGM(): MockLanguageModelV3 {
  return new MockLanguageModelV3({
    doStream: async (options) => {
      await gmGate;
      const narrate = options.toolChoice?.type === "none";
      const text = narrate ? gmLines.shift() : "";
      if (text === undefined) throw new Error("Unexpected GM call");
      const parts: StreamPart[] = [
        { type: "stream-start", warnings: [] },
        ...(text
          ? ([
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: text },
              { type: "text-end", id: "t" },
            ] satisfies StreamPart[])
          : []),
        { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: USAGE },
      ];
      return {
        stream: new ReadableStream<StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  });
}

/** Summarizer replies, in order: a page as JSON text, or a provider error. */
const summaries: Array<string | Error> = [];
/** Resolved before the summarizer answers; lets a test hold a call open. */
let summarizerGate: Promise<void> = Promise.resolve();
function scriptedSummarizer(): MockLanguageModelV3 {
  return new MockLanguageModelV3({
    doGenerate: async () => {
      await summarizerGate;
      const reply = summaries.shift();
      if (reply === undefined) throw new Error("Unexpected summarizer call");
      if (reply instanceof Error) throw reply;
      return {
        content: [{ type: "text", text: reply }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: USAGE,
        warnings: [],
      };
    },
  });
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function page(title: string, text: string, keyEvents: string[]): string {
  return JSON.stringify({ title, text, keyEvents });
}

const gm = () => fixture.gm as MockLanguageModelV3;
const summarizer = () => fixture.summarizer as MockLanguageModelV3;

/** Everything the GM model was sent on its most recent call. */
function lastGMPrompt(): { system: string; replay: string } {
  const prompt = gm().doStreamCalls.at(-1)!.prompt;
  return {
    system: prompt
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n"),
    replay: JSON.stringify(prompt.filter((m) => m.role !== "system")),
  };
}

function summarizerPrompt(call: number): string {
  return JSON.stringify(summarizer().doGenerateCalls[call].prompt);
}

// ── Playing turns ─────────────────────────────────────────────────────

let sessionId: string;
let counter = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  fixture.afterTasks.length = 0;
  gmLines.length = 0;
  summaries.length = 0;
  gmGate = Promise.resolve();
  summarizerGate = Promise.resolve();
  fixture.gm = scriptedGM();
  fixture.summarizer = scriptedSummarizer();

  sessionId = `memory-${++counter}`;
  const session = createEmptySession(sessionId, "Frame memory fixture");
  session.characters.hero = {
    id: "hero",
    name: "Marlowe",
    archetypeId: "scout",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 7, max: 7 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: CharacterInventorySchema.parse({ mode: "itemized", gold: 10 }),
    conditions: [],
    flags: [],
    personality: [],
    background: "Fixture scout",
    psychology: createEmptyPsychology(),
  };
  await app.context.getSessionManager().create(session);
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), sessionId)!) as SessionState;
}

function history(): GameFrame[] {
  return (stored().worldState as { frameHistory: GameFrame[] }).frameHistory;
}

/** This session's identity cookie — the turn routes refuse a request without it. */
async function sessionCookie(id: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId: id,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function post(text: string, expectedTurn: number, requestId = crypto.randomUUID()) {
  return app.route.POST(
    new Request("http://localhost/api/frame/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: await sessionCookie(sessionId) },
      body: JSON.stringify({ requestId, text, expectedTurn }),
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

/** Run the post-response work the route scheduled, as the server would. */
async function drainAfter(): Promise<void> {
  const tasks = fixture.afterTasks.splice(0);
  await Promise.all(tasks.map((task) => task()));
}

const THE_KEY = "Sister Maren presses a cold iron key into your palm and swears you to silence.";
const THE_PAGE = page(
  "The Drowned Chapel",
  "Sister Maren trusts you with the chapel key and a secret: the bell was silenced on purpose.",
  [
    "NPC: Sister Maren hid the chapel key and fears the bishop",
    "Decision: The party swore to ring the bell at dawn",
    "Lead: Who cut the bell rope?",
  ]
);

function narrationFor(turn: number): string {
  return turn === 1 ? THE_KEY : `Rain works through the roof as beat ${turn} passes.`;
}

/** A page reply cut off at the summarizer's output cap: no usable JSON. */
const TRUNCATED =
  '{"title": "The Drowned Chapel", "text": "Sister Maren trusts you with the chapel key and';

/** Log lines a console spy caught that mention `text`. */
function logged(spy: { mock: { calls: unknown[][] } }, text: string): unknown[][] {
  return spy.mock.calls.filter(([line]) => String(line).includes(text));
}

/** Play one committed turn through the route, then its after() work. */
async function playTurn(turn: number, opts: { drain?: boolean } = {}): Promise<void> {
  gmLines.push(narrationFor(turn));
  const response = await post(
    turn === 1 ? "Ask Sister Maren about the bell" : `Go on (${turn})`,
    turn - 1
  );
  expect(response.status).toBe(200);
  if (opts.drain ?? true) await drainAfter();
}

async function playTurns(from: number, to: number): Promise<void> {
  for (let turn = from; turn <= to; turn++) await playTurn(turn);
}

async function storyPages() {
  return app.context.getStoryPageManager().listForSession(sessionId);
}

// ── The seam, end to end ──────────────────────────────────────────────

describe("frame memory through the production turn route", () => {
  it("pages beats that age out of the replay, and the GM reads them from the page", async () => {
    await playTurns(1, 8);
    // Nothing is sealed while the window's last beat is the live frame.
    expect(summarizer().doGenerateCalls).toHaveLength(0);

    // Turn 9's GM still replays turn 1 verbatim; there is no page yet.
    summaries.push(THE_PAGE);
    await playTurn(9);
    expect(lastGMPrompt().replay).toContain(THE_KEY);
    expect(lastGMPrompt().system).not.toContain("## Story so far");

    // Committing turn 9 sealed turns 1–8: one summary, from exactly them.
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(summarizerPrompt(0)).toContain(THE_KEY);
    expect(summarizerPrompt(0)).toContain("Player: Ask Sister Maren about the bell");
    expect(summarizerPrompt(0)).toContain(narrationFor(8));
    expect(summarizerPrompt(0)).not.toContain(narrationFor(9));
    // Asked to keep what the GM needs later, and to leave state to state.
    for (const label of ["Decision:", "Lead:", "NPC:", "Record story, not state"]) {
      expect(summarizerPrompt(0)).toContain(label);
    }

    const frames = history();
    const [stored] = await storyPages();
    expect(stored).toMatchObject({
      pageNumber: 1,
      actNumber: 1,
      status: "complete",
      title: "The Drowned Chapel",
      triggerTurnId: frames[7].id,
      frameTurns: { first: 1, last: 8 },
    });
    expect(frames.every((frame) => frame.actNumber === 1)).toBe(true);
    const ready = fixture.publish.mock.calls.find(([, event]) => event.type === "STORY_PAGE_READY");
    expect(ready?.[1].payload).toMatchObject({ pageNumber: 1, frameTurns: { first: 1, last: 8 } });

    // Turn 10 replays turns 2–9 only. Turn 1's beat is still there — as
    // the page, in the system prompt, with its provenance.
    await playTurn(10);
    const prompt = lastGMPrompt();
    expect(prompt.replay).not.toContain(THE_KEY);
    expect(prompt.replay).toContain(narrationFor(2));
    expect(prompt.system).toContain("## Story so far");
    expect(prompt.system).toContain("**Page 1 — The Drowned Chapel** (Act 1, turns 1–8)");
    expect(prompt.system).toContain("NPC: Sister Maren hid the chapel key and fears the bishop");
    expect(prompt.system).toContain("Decision: The party swore to ring the bell at dawn");
    expect(prompt.system).toContain("Lead: Who cut the bell rope?");
    expect(prompt.system).toContain("the snapshot is authoritative");
    expect(summarizer().doGenerateCalls).toHaveLength(1);
  });

  it("carries memory across a restart, including a pass the old process never ran", async () => {
    await playTurns(1, 8);
    // The process dies after committing turn 9, before its after() work.
    await playTurn(9, { drain: false });
    fixture.afterTasks.length = 0;
    expect(await storyPages()).toHaveLength(0);

    await reload();

    // The next committed turn's pass works from what is persisted, so it
    // pages the window the lost pass would have.
    summaries.push(THE_PAGE);
    await playTurn(10);
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(summarizerPrompt(0)).toContain(THE_KEY);

    await reload();
    await playTurn(11);
    expect(lastGMPrompt().system).toContain("**Page 1 — The Drowned Chapel** (Act 1, turns 1–8)");
    expect(lastGMPrompt().replay).not.toContain(THE_KEY);
    // Nothing is paged twice for surviving a restart.
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(await storyPages()).toHaveLength(1);
  });

  it("never folds two acts into one page, and keeps both in the story", async () => {
    await playTurns(1, 5);
    // An act transition between beats — the storage change the acts
    // close route makes.
    await app.context.getActManager().closeAct(sessionId, { summary: "" });

    summaries.push(page("Vows at the Altar", "Act one closes on a promise.", ["Event: act one"]));
    await playTurn(6);
    // Turn 6 opened act 2, which seals act 1's short window on the spot.
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(summarizerPrompt(0)).toContain(narrationFor(5));
    expect(summarizerPrompt(0)).not.toContain(narrationFor(6));

    summaries.push(page("The Road Out", "Act two begins on the road.", ["Event: act two"]));
    await playTurns(7, 9);
    expect(summarizer().doGenerateCalls).toHaveLength(2);
    expect(summarizerPrompt(1)).toContain(narrationFor(6));
    expect(summarizerPrompt(1)).toContain(narrationFor(8));
    expect(summarizerPrompt(1)).not.toContain(narrationFor(5));

    expect(history().map((frame) => frame.actNumber)).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2]);
    expect(await storyPages()).toMatchObject([
      { pageNumber: 1, actNumber: 1, frameTurns: { first: 1, last: 5 }, status: "complete" },
      { pageNumber: 2, actNumber: 2, frameTurns: { first: 6, last: 8 }, status: "complete" },
    ]);

    await playTurn(10);
    const { system } = lastGMPrompt();
    const actOne = system.indexOf("**Page 1 — Vows at the Altar** (Act 1, turns 1–5)");
    const actTwo = system.indexOf("**Page 2 — The Road Out** (Act 2, turns 6–8)");
    expect(actOne).toBeGreaterThan(-1);
    expect(actTwo).toBeGreaterThan(actOne);
  });

  it("retries a failed page in place until it lands, without touching the turns", async () => {
    await playTurns(1, 8);
    let failedId = "";
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      // The provider is down for turn 9's pass. The turn itself had
      // already committed and answered 200 (playTurn asserts it).
      summaries.push(new Error("Synthetic summarizer outage"));
      await playTurn(9);
      const [failed] = await storyPages();
      expect(failed).toMatchObject({
        pageNumber: 1,
        status: "failed",
        frameTurns: { first: 1, last: 8 },
      });
      failedId = failed.id;

      // Back, but answering with no usable page: still a failure.
      summaries.push("I'd be happy to summarize! The party went to a chapel.");
      await playTurn(10);
      expect((await storyPages())[0].status).toBe("failed");
      expect(lastGMPrompt().system).not.toContain("## Story so far");

      // Recovered. The same row, the same page number — one page.
      summaries.push(THE_PAGE);
      await playTurn(11);
    } finally {
      errors.mockRestore();
      warnings.mockRestore();
    }

    const pages = await storyPages();
    expect(pages).toHaveLength(1);
    // The third attempt is the last one a window gets, and it still lands.
    expect(pages[0]).toMatchObject({
      id: failedId,
      pageNumber: 1,
      status: "complete",
      attempts: 3,
    });
    expect(summarizer().doGenerateCalls).toHaveLength(3);
    expect(history()).toHaveLength(11);

    await playTurn(12);
    expect(lastGMPrompt().system).toContain("**Page 1 — The Drowned Chapel** (Act 1, turns 1–8)");
  });

  it("buys one summary per window no matter how many requests or passes ask", async () => {
    await playTurns(1, 8);

    // Turn 9 is held open inside the GM call while the client resends it.
    const turn = deferred();
    gmGate = turn.promise;
    gmLines.push(narrationFor(9));
    const requestId = crypto.randomUUID();
    const first = post("Go on (9)", 8, requestId);
    // Two GM calls a turn (RESOLVE, NARRATE): turn 9's RESOLVE is the 17th.
    await vi.waitFor(() => expect(gm().doStreamCalls).toHaveLength(17));
    const resent = await post("Go on (9)", 8, requestId);
    expect(resent.status).toBe(409);
    expect(await resent.json()).toMatchObject({ code: "FRAME_REQUEST_ACTIVE" });
    turn.resolve();
    expect((await first).status).toBe(200);

    // Resent again after the commit: the recorded frame is returned, and it
    // schedules nothing a second time.
    const late = await post("Go on (9)", 8, requestId);
    expect(late.status).toBe(200);
    expect(await late.json()).toMatchObject({ replayed: true, frame: { turn: 9 } });
    expect(fixture.afterTasks).toHaveLength(1);

    // The scheduled pass, plus duplicate passes from anywhere else, all
    // arriving while the first summary is still being written.
    const summary = deferred();
    summarizerGate = summary.promise;
    summaries.push(THE_PAGE);
    const passes = Promise.all([
      drainAfter(),
      app.memory.compactFrameMemory(sessionId),
      app.memory.compactFrameMemory(sessionId),
    ]);
    await vi.waitFor(() => expect(summarizer().doGenerateCalls).toHaveLength(1));
    summary.resolve();
    const [, ...duplicates] = await passes;
    expect(duplicates.flatMap((pass) => pass.failed)).toEqual([]);

    // And again, once everything has settled.
    expect(await app.memory.compactFrameMemory(sessionId)).toEqual({ completed: [], failed: [] });
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(await storyPages()).toMatchObject([{ pageNumber: 1, status: "complete" }]);
  });

  it("pages a window whose first summary fails and whose retry lands", async () => {
    await playTurns(1, 8);
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      summaries.push(TRUNCATED);
      await playTurn(9);
      expect(await storyPages()).toMatchObject([{ pageNumber: 1, status: "failed", attempts: 1 }]);

      summaries.push(THE_PAGE);
      await playTurn(10);
      expect(logged(warnings, "giving up")).toHaveLength(0);
    } finally {
      warnings.mockRestore();
    }

    expect(await storyPages()).toMatchObject([
      { pageNumber: 1, status: "complete", attempts: 2, frameTurns: { first: 1, last: 8 } },
    ]);
    await playTurn(11);
    expect(lastGMPrompt().system).toContain("**Page 1 — The Drowned Chapel** (Act 1, turns 1–8)");
    expect(summarizer().doGenerateCalls).toHaveLength(2);
  });

  it("gives up on a window whose summary always fails, and stops paying for it", async () => {
    const cap = app.memory.FRAME_PAGE_MAX_ATTEMPTS;
    await playTurns(1, 8);
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lastTry = 8 + cap;
    try {
      // Every reply is cut off at the output cap. Each committed turn's
      // pass retries the window, until it has had its attempts.
      for (let turn = 9; turn <= lastTry; turn++) {
        summaries.push(TRUNCATED);
        await playTurn(turn);
      }
      expect(summarizer().doGenerateCalls).toHaveLength(cap);
      expect(await storyPages()).toMatchObject([
        { pageNumber: 1, status: "failed", attempts: cap, frameTurns: { first: 1, last: 8 } },
      ]);
      const givingUp = logged(warnings, "giving up");
      expect(givingUp).toHaveLength(1);
      expect(givingUp[0][0]).toContain("page 1 (turns 1–8)");

      // Later turns leave it alone — so does a restart, since the count is
      // on the row and passes read only what is persisted.
      await playTurn(lastTry + 1);
      await reload();
      await playTurn(lastTry + 2);
      expect(summarizer().doGenerateCalls).toHaveLength(cap);
      expect(logged(warnings, "giving up")).toHaveLength(1);
    } finally {
      warnings.mockRestore();
    }

    // A given-up window holds back nothing sealed after it.
    await playTurns(lastTry + 3, 16);
    summaries.push(page("The Road Out", "The party leaves the chapel.", ["Event: the road"]));
    await playTurn(17);
    expect(summarizer().doGenerateCalls).toHaveLength(cap + 1);
    expect(await storyPages()).toMatchObject([
      { pageNumber: 1, status: "failed", attempts: cap },
      { pageNumber: 2, status: "complete", attempts: 1, frameTurns: { first: 9, last: 16 } },
    ]);
  });

  it("caps each pass, tries untried windows before retries, and stops at the first failure", async () => {
    // The passes below are laid out for two summarizer calls each.
    expect(app.memory.MAX_SUMMARIES_PER_PASS).toBe(2);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const compact = () => app.memory.compactFrameMemory(sessionId);
    try {
      // Window A (turns 1–8) fails its first try on turn 9's pass.
      await playTurns(1, 8);
      summaries.push(new Error("Synthetic summarizer outage"));
      await playTurn(9);
      // Then turns 10–33 commit while no pass runs, sealing B (9–16),
      // C (17–24) and D (25–32): four windows due, one of them a retry.
      for (let turn = 10; turn <= 33; turn++) await playTurn(turn, { drain: false });
      fixture.afterTasks.length = 0;
      const closing = (turn: number) => history()[turn - 1].id;
      const [a, b, c, d] = [8, 16, 24, 32].map(closing);

      // B goes ahead of A's retry. It fails, and the pass ends there, with
      // a call still in its budget and C, D and A all waiting.
      summaries.push(new Error("Synthetic summarizer outage"));
      expect(await compact()).toEqual({ completed: [], failed: [b] });
      expect(summarizer().doGenerateCalls).toHaveLength(2);
      expect(summarizerPrompt(1)).toContain(narrationFor(9));
      expect(summarizerPrompt(1)).not.toContain(THE_KEY);

      // The untried C and D go ahead of both retries, and the cap ends the
      // pass with A and B still due.
      summaries.push(
        page("Window C", "Turns seventeen to twenty-four.", ["Event: C"]),
        page("Window D", "Turns twenty-five to thirty-two.", ["Event: D"])
      );
      expect(await compact()).toEqual({ completed: [c, d], failed: [] });
      expect(summarizer().doGenerateCalls).toHaveLength(4);
      expect(summarizerPrompt(2)).toContain(narrationFor(17));
      expect(summarizerPrompt(3)).toContain(narrationFor(25));

      // Then the retries, oldest first.
      summaries.push(
        page("Window A", "Turns one to eight.", ["Event: A"]),
        page("Window B", "Turns nine to sixteen.", ["Event: B"])
      );
      expect(await compact()).toEqual({ completed: [a, b], failed: [] });
      expect(summarizerPrompt(4)).toContain(THE_KEY);
      expect(summarizerPrompt(5)).toContain(narrationFor(9));
    } finally {
      errors.mockRestore();
    }

    expect(summarizer().doGenerateCalls).toHaveLength(6);
    expect(await storyPages()).toMatchObject([
      { pageNumber: 1, title: "Window A", frameTurns: { first: 1, last: 8 }, attempts: 2 },
      { pageNumber: 2, title: "Window B", frameTurns: { first: 9, last: 16 }, attempts: 2 },
      { pageNumber: 3, title: "Window C", frameTurns: { first: 17, last: 24 }, attempts: 1 },
      { pageNumber: 4, title: "Window D", frameTurns: { first: 25, last: 32 }, attempts: 1 },
    ]);
    expect((await storyPages()).every((stored) => stored.status === "complete")).toBe(true);
  });

  it("commits a turn whose act lookup fails, and leaves only that beat out of memory", async () => {
    await playTurns(1, 2);
    const acts = app.context.getActManager();
    const outage = new Error("Synthetic act storage outage");
    const open = vi.spyOn(acts, "getOrCreateActiveAct").mockRejectedValue(outage);
    const read = vi.spyOn(acts, "getActiveAct").mockRejectedValue(outage);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      gmLines.push(narrationFor(3));
      const response = await post("Go on (3)", 2);
      expect(response.status).toBe(200);
      const { frame } = (await response.json()) as { frame: GameFrame };
      expect(frame).toMatchObject({ turn: 3, narration: narrationFor(3) });
      expect(frame.actNumber).toBeUndefined();
      expect(logged(errors, "could not open the active act")).toEqual([
        [expect.stringContaining(sessionId), outage],
      ]);
      await drainAfter();
    } finally {
      open.mockRestore();
      read.mockRestore();
      errors.mockRestore();
    }

    // Persisted like any other beat, just without an act.
    expect(history().map((beat) => [beat.turn, beat.actNumber])).toEqual([
      [1, 1],
      [2, 1],
      [3, undefined],
    ]);
    // The unstamped beat cannot close turns 1–2 early: turn 4 may still
    // join that window, and a page is never regenerated.
    expect(summarizer().doGenerateCalls).toHaveLength(0);

    // Paging carries on as before. The window pages once, without beat 3.
    summaries.push(THE_PAGE);
    await playTurns(4, 9);
    expect(summarizer().doGenerateCalls).toHaveLength(1);
    expect(summarizerPrompt(0)).toContain(THE_KEY);
    expect(summarizerPrompt(0)).toContain(narrationFor(4));
    expect(summarizerPrompt(0)).not.toContain(narrationFor(3));
    expect(await storyPages()).toMatchObject([
      { pageNumber: 1, status: "complete", frameTurns: { first: 1, last: 8 } },
    ]);
    await playTurn(10);
    expect(lastGMPrompt().system).toContain("**Page 1 — The Drowned Chapel** (Act 1, turns 1–8)");
  });
});

// ── The plan and the transcript ───────────────────────────────────────

function frameAt(turn: number, actNumber = 1): GameFrame {
  return {
    id: `frame-${turn}-abcdef12`,
    sessionId: "plan",
    turn,
    sceneType: "exploration",
    location: "The Drowned Chapel",
    image: { url: null, status: "none" },
    narration: `Beat ${turn}.`,
    playerInput: `Act ${turn}`,
    actNumber,
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

function framesThrough(latest: number): GameFrame[] {
  return Array.from({ length: latest }, (_, i) => frameAt(i + 1));
}

/** A committed frame whose act lookup failed. */
function unstampedAt(turn: number): GameFrame {
  const { actNumber: _act, ...frame } = frameAt(turn);
  return frame;
}

describe("sealedFrameWindows", () => {
  it("seals every beat before it leaves the replay, and never the live frame", async () => {
    const { FRAME_PAGE_SIZE, FRAME_REPLAY_WINDOW, sealedFrameWindows } = app.memory;
    expect(FRAME_PAGE_SIZE).toBeLessThanOrEqual(FRAME_REPLAY_WINDOW);

    for (let latest = 1; latest <= 40; latest++) {
      const sealed = sealedFrameWindows(framesThrough(latest)).flatMap((w) =>
        w.frames.map((frame) => frame.turn)
      );
      // The next turn replays the last FRAME_REPLAY_WINDOW beats; every
      // older beat must already be in a sealed window.
      for (let turn = 1; turn <= latest - FRAME_REPLAY_WINDOW; turn++) {
        expect(sealed).toContain(turn);
      }
      expect(sealed).not.toContain(latest);
    }
  });

  it("splits at act breaks and keys each window on the frame that closes it", () => {
    const history = [1, 2, 3, 4, 5].map((t) => frameAt(t, 1));
    history.push(...[6, 7, 8, 9, 10, 11, 12].map((t) => frameAt(t, 2)));
    const windows = app.memory.sealedFrameWindows(history);
    expect(windows.map((w) => [w.actNumber, w.turns, w.closingFrameId])).toEqual([
      [1, { first: 1, last: 5 }, "frame-5-abcdef12"],
      [2, { first: 6, last: 8 }, "frame-8-abcdef12"],
    ]);
  });

  it("keeps a window's key when the capped history drops its oldest beats", () => {
    const whole = app.memory.sealedFrameWindows(framesThrough(20));
    const capped = app.memory.sealedFrameWindows(framesThrough(20).slice(4));
    expect(capped.map((w) => w.closingFrameId)).toEqual(whole.map((w) => w.closingFrameId));
    expect(capped[0].turns).toEqual({ first: 5, last: 8 });
  });

  it("leaves out frames that carry no act", () => {
    const history = [unstampedAt(1), unstampedAt(2), frameAt(3), frameAt(9)];
    expect(app.memory.sealedFrameWindows(history)).toMatchObject([
      { turns: { first: 3, last: 3 }, frames: [{ turn: 3 }] },
    ]);
  });

  it("never lets an unstamped beat move, re-page or delay a window", () => {
    const { FRAME_REPLAY_WINDOW, sealedFrameWindows } = app.memory;
    const LENGTH = 30;
    // One or two unstamped beats anywhere, with an act break at turn 13.
    const gapSets = Array.from({ length: LENGTH }, (_, i) => [[i + 1], [i + 1, i + 2]]).flat();
    for (const gaps of gapSets) {
      const frames = Array.from({ length: LENGTH }, (_, i) =>
        gaps.includes(i + 1) ? unstampedAt(i + 1) : frameAt(i + 1, i + 1 < 13 ? 1 : 2)
      );
      const paged = new Map<string, number[]>();
      let sealedBefore: string[] = [];
      for (let latest = 1; latest <= LENGTH; latest++) {
        const windows = sealedFrameWindows(frames.slice(0, latest));
        const ids = windows.map((w) => w.closingFrameId);
        // Once sealed, a window stays sealed, under the same key, with
        // the same beats.
        expect(ids).toEqual(expect.arrayContaining(sealedBefore));
        for (const w of windows) {
          const turns = w.frames.map((frame) => frame.turn);
          expect(paged.get(w.closingFrameId) ?? turns).toEqual(turns);
          paged.set(w.closingFrameId, turns);
        }
        sealedBefore = ids;
        // Every stamped beat older than the next turn's replay is sealed.
        const sealedTurns = windows.flatMap((w) => w.frames.map((frame) => frame.turn));
        for (let turn = 1; turn <= latest - FRAME_REPLAY_WINDOW; turn++) {
          if (!gaps.includes(turn)) expect(sealedTurns).toContain(turn);
        }
        expect(sealedTurns).not.toContain(latest);
      }
      // No beat is paged twice, and an unstamped beat is never paged.
      const everPaged = [...paged.values()].flat();
      expect(new Set(everPaged).size).toBe(everPaged.length);
      for (const gap of gaps) expect(everPaged).not.toContain(gap);
    }
  });
});

describe("renderFrameTranscript", () => {
  it("gives the summarizer the story of each beat, and none of the roll's numbers", () => {
    const beat: GameFrame = {
      ...frameAt(3),
      sceneType: "dialogue",
      narration: "The sister's hands stop on the rope.",
      dialogue: {
        npcName: "Sister Maren",
        npcPortraitUrl: null,
        text: "Nobody rings it now.",
        responses: [],
      },
      resolution: {
        tier: "partial",
        summary: "Marlowe: 11 vs DC 12, margin -1",
        testLabel: "INSIGHT · DC 12",
        roll: { natural: 9, total: 11, margin: -1 },
        position: "risky",
        effect: "standard",
        gmMoves: [],
        clocksTicked: [],
        pushAvailable: false,
        pushed: { bonus: 4, stressCost: 2 },
      },
    };
    const transcript = app.memory.renderFrameTranscript({
      actNumber: 1,
      frames: [beat],
      closingFrameId: beat.id,
      turns: { first: 3, last: 3 },
    });
    expect(transcript).toBe(
      [
        "[Turn 3 · The Drowned Chapel · dialogue]",
        "Player: Act 3",
        "GM: The sister's hands stop on the rope.",
        'Sister Maren: "Nobody rings it now."',
        "Outcome: partial (pushed)",
      ].join("\n")
    );
    expect(transcript).not.toMatch(/DC|11|margin/);
  });

  it("shares the transcript budget evenly so one long beat cannot crowd out the rest", () => {
    const frames = framesThrough(8);
    frames[0] = { ...frames[0], narration: "x".repeat(50_000) };
    const transcript = app.memory.renderFrameTranscript({
      actNumber: 1,
      frames,
      closingFrameId: frames[7].id,
      turns: { first: 1, last: 8 },
    });
    expect(transcript.length).toBeLessThanOrEqual(8000);
    expect(transcript).toContain("GM: Beat 8.");
  });

  it("counts the separators, so the summarizer's cut never lands in the newest beat", () => {
    const frames = framesThrough(8).map((frame) => ({
      ...frame,
      narration: `${"x".repeat(50_000)} end of beat ${frame.turn}`,
    }));
    const transcript = app.memory.renderFrameTranscript({
      actNumber: 1,
      frames,
      closingFrameId: frames[7].id,
      turns: { first: 1, last: 8 },
    });
    // summarizeStoryPage keeps the first 8,000 characters. All of the
    // transcript fits, so every beat ends on its own clip, not on that cut.
    expect(transcript.length).toBeLessThanOrEqual(8000);
    const beats = transcript.split("\n\n");
    expect(beats).toHaveLength(8);
    beats.forEach((beat, i) => {
      expect(beat.startsWith(`[Turn ${i + 1} `)).toBe(true);
      expect(beat.endsWith("…")).toBe(true);
    });
    expect(new Set(beats.map((beat) => beat.length)).size).toBe(1);
  });
});
