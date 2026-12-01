import { SCENE_ART_PENDING_TIMEOUT_MS, SCENE_ART_GENERATION_TIMEOUT_MS } from "@/lib/frame-art";
// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { GameFrame } from "@mythxengine/types";
import type { BusEvent } from "@/server/eventBus/types";
import { FrameStreamEventTypes } from "@/server/frames/stream-events";
import FramePlayPage from "../page";

const route = vi.hoisted(() => ({ sessionId: "session-a" }));
const bus = vi.hoisted(() => ({
  listeners: new Map<string, (event: BusEvent) => void>(),
  connectionState: "connected" as "connecting" | "connected" | "disconnected" | "error",
  reconnect: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useParams: () => route }));
vi.mock("@/contexts/EventBusContext", () => ({
  EventBusProvider: ({ children }: { children: React.ReactNode }) => children,
  useEventListener: (channel: string, handler: (event: BusEvent) => void) => {
    bus.listeners.set(channel, handler);
  },
  useEventBusContext: () => ({
    connectionState: bus.connectionState,
    isConnected: bus.connectionState === "connected",
    reconnect: bus.reconnect,
  }),
}));

// The beats and log frames as FrameSurface last received them. Beat art is
// not drawn in the log, and the log has no paging, so a beat's or a past
// frame's image slot is only observable here.
const surface = vi.hoisted(() => ({
  beats: undefined as GameFrame[] | undefined,
  frames: undefined as GameFrame[] | undefined,
  submitSignal: undefined as number | undefined,
  pendingPlayerLine: undefined as string | null | undefined,
  streamingText: undefined as string | undefined,
}));
vi.mock("@/components/frame", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/frame")>();
  function FrameSurface(props: React.ComponentProps<typeof actual.FrameSurface>) {
    surface.beats = props.beats;
    surface.frames = props.frames;
    surface.submitSignal = props.submitSignal;
    surface.pendingPlayerLine = props.pendingPlayerLine;
    surface.streamingText = props.streamingText;
    return <actual.FrameSurface {...props} />;
  }
  return { ...actual, FrameSurface };
});

/** Deliver a server event on the session chat channel, as the WS bridge does. */
function emit(type: string, payload: unknown) {
  const channel = `session:${route.sessionId}:chat`;
  const listener = bus.listeners.get(channel);
  if (!listener) throw new Error(`nothing is listening on ${channel}`);
  act(() =>
    listener({ id: type, type, channel, timestamp: 0, source: { type: "server" }, payload })
  );
}

function frame(turn = 2, overrides: Partial<GameFrame> = {}): GameFrame {
  return {
    id: `frame-${turn}`,
    sessionId: route.sessionId,
    turn,
    sceneType: "exploration",
    location: "Port Miriam",
    image: { status: "none", url: null },
    narration: "Ready.",
    party: [],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    hints: [],
    allowFreeText: true,
    // The default rules' stress costs, as projection stamps them.
    stressCosts: {
      push: 2,
      pushBonus: { expression: "1d6", dice: { count: 1, sides: 6, modifier: 0 } },
      flashback: 2,
      resist: { min: 1, max: 3 },
      newTracker: { current: 0, max: 9 },
    },
    ...overrides,
  };
}
/** The turn the log shows as current (not dimmed) — the live frame's once it lands. */
function latestLogTurn(): string | null | undefined {
  return document.querySelector('section[data-turn][data-past="false"]')?.getAttribute("data-turn");
}

/** Wait until the log's current turn is `turn`. */
async function expectLatestTurn(turn: number) {
  await waitFor(() => expect(latestLogTurn()).toBe(String(turn)));
}

/** The scene band's pulsing placeholder while art is pending. */
function pendingArt(): Element | null {
  return document.querySelector('[data-art="pending"]');
}

/** A frame the page handed the log, by id. */
function logFrame(id: string): GameFrame | undefined {
  return surface.frames?.find((f) => f.id === id);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const response = (body: unknown, status = 200) => {
  // A frame-bearing body gets what its route always sends with it: GET
  // /frame's reviewToken and POST /frame/turn's beats (the frame alone).
  const value =
    body && typeof body === "object" && "frame" in body
      ? {
          ...("reviewToken" in body ? {} : { reviewToken: "session-revision:1" }),
          ...("beats" in body ? {} : { beats: [(body as { frame: unknown }).frame] }),
          ...body,
        }
      : body;
  return new Response(JSON.stringify(value), { status });
};

beforeEach(() => {
  route.sessionId = "session-a";
  bus.connectionState = "connected";
  bus.reconnect.mockReset();
  window.sessionStorage.clear();
  window.localStorage.clear();
  surface.beats = undefined;
  surface.frames = undefined;
  surface.submitSignal = undefined;
  surface.pendingPlayerLine = undefined;
  surface.streamingText = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  bus.listeners.clear();
});

function mockServer(
  initial: GameFrame | Promise<Response>,
  turn: (body: Record<string, unknown>, init: RequestInit) => Response | Promise<Response>,
  history: Response | Promise<Response> = response({ frames: [] }),
  decision?: (body: Record<string, unknown>) => Response | Promise<Response>
) {
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/frame/turn/decision") && init.method === "POST") {
      if (!decision) throw new Error("unexpected decision POST");
      return Promise.resolve(decision(JSON.parse(String(init.body))));
    }
    if (url.endsWith("/frame/recovery")) {
      return Promise.resolve(response({ recoveryRequired: false }));
    }
    if (url.endsWith("/frame/history")) return Promise.resolve(history);
    if (url.includes("/frame/turn/") && init.method !== "POST") {
      const requestId = url.split("/").at(-1) ?? "missing";
      return Promise.resolve(
        response({
          requestId,
          status: "failed",
          outcome: "failed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    if (url.endsWith("/frame/turn"))
      return Promise.resolve(turn(JSON.parse(String(init.body)), init));
    return initial instanceof Promise ? initial : Promise.resolve(response({ frame: initial }));
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it("delivers a curated-only action once with its displayed turn", async () => {
  const pending = deferred<Response>();
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Promise<Response>>(
    () => pending.promise
  );
  mockServer(
    frame(2, {
      allowFreeText: false,
      actions: [{ id: "look", label: "Inspect", kind: "custom", disabled: false }],
    }),
    submit
  );
  render(<FramePlayPage />);
  const action = await screen.findByRole("button", { name: "Inspect" });
  fireEvent.click(action);
  fireEvent.click(action);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit.mock.calls[0][0]).toEqual({
    requestId: expect.any(String),
    text: "Inspect",
    expectedTurn: 2,
    stakesConfirm: "desperate",
    actionId: "look",
  });
  await act(async () => pending.resolve(response({ frame: frame(3) })));
});

it("acknowledges a submitted action synchronously, before the turn request settles", async () => {
  const pending = deferred<Response>();
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Promise<Response>>(
    () => pending.promise
  );
  mockServer(
    frame(2, {
      allowFreeText: false,
      actions: [{ id: "look", label: "Inspect", kind: "custom", disabled: false }],
    }),
    submit
  );
  render(<FramePlayPage />);
  const action = await screen.findByRole("button", { name: "Inspect" });
  expect(screen.queryByText("THE GM CONSIDERS YOUR MOVE")).toBeNull();
  // fireEvent flushes the click's synchronous state updates; nothing has
  // been awaited, so the pips and the echo come from the submit handler
  // itself — not from the fetch resolving.
  fireEvent.click(action);
  expect(screen.getByText("THE GM CONSIDERS YOUR MOVE")).toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole("log")).getByText("Inspect")).toBeInTheDocument();
  await act(async () => pending.resolve(response({ frame: frame(3) })));
});

it("shows the durable queue position for its own request", async () => {
  const pending = deferred<Response>();
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Promise<Response>>(
    () => pending.promise
  );
  mockServer(
    frame(2, { actions: [{ id: "look", label: "Inspect", kind: "custom", disabled: false }] }),
    submit
  );
  render(<FramePlayPage />);
  const action = await screen.findByRole("button", { name: "Inspect" });
  fireEvent.click(action);
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  const requestId = submit.mock.calls[0][0].requestId;
  emit(FrameStreamEventTypes.TURN_QUEUED, { requestId, position: 2 });
  expect(screen.getByText("WAITING FOR TURN — POSITION 2")).toBeInTheDocument();
  emit(FrameStreamEventTypes.TURN_QUEUED, { requestId: "another-tab", position: 1 });
  expect(screen.getByText("WAITING FOR TURN — POSITION 2")).toBeInTheDocument();
  await act(async () => pending.resolve(response({ frame: frame(3) })));
});

it("includes the selected shop item in the submitted intent", async () => {
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    response({ frame: frame(3) })
  );
  mockServer(
    frame(2, {
      sceneType: "shop",
      shop: {
        shopName: "Supplies",
        keeperName: "Merchant",
        keeperPortraitUrl: null,
        flavor: "",
        playerGold: 20,
        items: [{ id: "rope", name: "Rope", price: 5, rarity: "common", blurb: "" }],
      },
      actions: [{ id: "buy", label: "Buy", kind: "custom", disabled: false }],
    }),
    submit
  );
  render(<FramePlayPage />);
  fireEvent.click(await screen.findByRole("button", { name: /Rope/ }));
  fireEvent.click(screen.getByRole("button", { name: "Buy" }));
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][0]).toEqual({
    requestId: expect.any(String),
    text: "Buy (item: Rope [rope])",
    expectedTurn: 2,
    stakesConfirm: "desperate",
    actionId: "buy",
  });
});

it("sends a clicked staked suggestion's actionId with the stakes-confirm policy", async () => {
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    response({ frame: frame(3) })
  );
  mockServer(
    frame(2, {
      actions: [
        {
          id: "leap",
          label: "Leap the gap",
          kind: "custom",
          disabled: false,
          stakes: { position: "desperate", effect: "great" },
        },
      ],
    }),
    submit
  );
  render(<FramePlayPage />);
  fireEvent.click(await screen.findByRole("button", { name: /Leap the gap/ }));
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][0]).toEqual({
    requestId: expect.any(String),
    text: "Leap the gap",
    expectedTurn: 2,
    stakesConfirm: "desperate",
    actionId: "leap",
  });
});

it("sends free text with the stakes-confirm policy and no actionId", async () => {
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    response({ frame: frame(3) })
  );
  mockServer(
    frame(2, { actions: [{ id: "look", label: "Inspect", kind: "custom", disabled: false }] }),
    submit
  );
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Inspect the hinges closely" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(submit.mock.calls[0][0]).toEqual({
    requestId: expect.any(String),
    text: "Inspect the hinges closely",
    expectedTurn: 2,
    stakesConfirm: "desperate",
  });
});

it("keeps the draft when the turn comes back paused on the stakes confirm", async () => {
  const stakes = frame(3, {
    id: "frame-3-stakes-1",
    beatKind: "stakes",
    narration: "",
    awaiting: {
      kind: "stakes_confirm",
      decisionId: "decision-stakes",
      actorId: "pc",
      attempt: "Leap the gap",
      stakes: { position: "desperate", effect: "standard" },
      traumaCertain: false,
    },
  });
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    response({ frame: stakes, beats: [stakes], requestId: "turn" })
  );
  mockServer(frame(2), submit);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Leap the gap" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByText("THE GM CONSIDERS YOUR MOVE")).toBeNull());
  expect(screen.getByRole("textbox")).toHaveValue("Leap the gap");
  expect(window.sessionStorage.getItem("mythxengine:frame-draft:session-a")).toBe("Leap the gap");
});

it("retains the player's draft after a rejected turn", async () => {
  mockServer(frame(), () => response({ error: "Try again" }, 503));
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "My careful plan" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await screen.findByRole("button", { name: "Try again" });
  expect(input).toHaveValue("My careful plan");
  expect(input).toBeEnabled();
});

it.each(["http", "schema"])("shows a retryable initial %s failure", async (failure) => {
  let frameReads = 0;
  const fetcher = vi.fn((url: string) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [] }));
    frameReads++;
    if (frameReads === 1) {
      return Promise.resolve(
        failure === "http" ? response({ error: "raw details" }, 500) : response({ frame: {} })
      );
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent(/could not be (completed|read)/i);
  fireEvent.click(screen.getByRole("button", { name: "RETRY LOAD" }));
  await expectLatestTurn(2);
  expect(frameReads).toBe(2);
});

it("names a 401 that survives the identity claim instead of a generic failure", async () => {
  let frameReads = 0;
  const fetcher = vi.fn((url: string) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    // The claim is refused: the session is missing or belongs to another player.
    if (url.endsWith("/token")) return Promise.resolve(response({ error: "Forbidden" }, 403));
    if (url.endsWith("/history"))
      return Promise.resolve(response({ error: "Not authenticated" }, 401));
    if (url.endsWith("/frame")) {
      frameReads++;
      return Promise.resolve(response({ error: "Not authenticated" }, 401));
    }
    return Promise.resolve(response({ error: "Not authenticated" }, 401));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  expect(
    await screen.findByText("THIS RUN BELONGS TO ANOTHER PLAYER OR NO LONGER EXISTS")
  ).toBeInTheDocument();
  expect(screen.queryByText("THE TURN COULD NOT BE COMPLETED")).not.toBeInTheDocument();
  expect(frameReads).toBeGreaterThanOrEqual(1);
});

function deniedUntilClaimed(claim: () => Promise<Response>) {
  return vi.fn((url: string) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/token")) return claim();
    return Promise.resolve(response({ error: "Not authenticated" }, 401));
  });
}

it.each([
  ["answers 500", () => Promise.resolve(response({ error: "Failed to issue token" }, 500))],
  ["fails on the network", () => Promise.reject(new TypeError("Failed to fetch"))],
])("shows a retryable message when the identity claim %s", async (_label, claim) => {
  vi.stubGlobal("fetch", deniedUntilClaimed(claim));
  render(<FramePlayPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "THE RUN COULD NOT BE LOADED — TRY AGAIN"
  );
  expect(screen.getByRole("button", { name: "RETRY LOAD" })).toBeInTheDocument();
  expect(screen.queryByText(/BELONGS TO ANOTHER PLAYER/)).not.toBeInTheDocument();
});

it("does not blame another player when the session has no host to claim yet", async () => {
  vi.stubGlobal(
    "fetch",
    deniedUntilClaimed(() =>
      Promise.resolve(
        response({ error: "No human player to claim — session has no host yet" }, 404)
      )
    )
  );
  render(<FramePlayPage />);

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "THIS RUN HAS NO PLAYER YET OR NO LONGER EXISTS"
  );
  expect(screen.queryByText(/BELONGS TO ANOTHER PLAYER/)).not.toBeInTheDocument();
});

it("names the foreign run when the claim succeeds but the re-read still answers 401", async () => {
  const fetcher = deniedUntilClaimed(() => Promise.resolve(response({ ok: true })));
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  expect(
    await screen.findByText("THIS RUN BELONGS TO ANOTHER PLAYER OR NO LONGER EXISTS")
  ).toBeInTheDocument();
  const frameReads = fetcher.mock.calls.filter(([url]) => url.endsWith("/frame"));
  expect(frameReads).toHaveLength(2);
});

it("claims the session's identity once when history answers 401, then reads it again", async () => {
  let historyReads = 0;
  const claims: RequestInit[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/token")) {
      claims.push(init);
      return Promise.resolve(response({ ok: true }));
    }
    if (url.endsWith("/history")) {
      historyReads++;
      return Promise.resolve(
        historyReads === 1
          ? response({ error: "Not authenticated" }, 401)
          : response({ frames: [frame(2)] })
      );
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  await expectLatestTurn(2);
  await waitFor(() => expect(historyReads).toBe(2));
  expect(claims).toHaveLength(1);
  expect(claims[0]!.method).toBe("POST");
  expect(fetcher).toHaveBeenCalledWith("/api/sessions/session-a/token", expect.anything());
});

it("shares one identity claim when the frame and history both answer 401", async () => {
  let claimed = false;
  let frameReads = 0;
  const claims: RequestInit[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/token")) {
      claims.push(init);
      claimed = true;
      return Promise.resolve(response({ ok: true }));
    }
    const denied = response({ error: "Not authenticated" }, 401);
    if (url.endsWith("/history")) {
      return Promise.resolve(claimed ? response({ frames: [frame(2)] }) : denied);
    }
    if (url.endsWith("/frame/history")) return Promise.resolve(response({ frames: [] }));
    if (url.endsWith("/frame")) {
      frameReads++;
      return Promise.resolve(claimed ? response({ frame: frame(2) }) : denied);
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  await expectLatestTurn(2);
  expect(frameReads).toBe(2);
  expect(claims).toHaveLength(1);
  expect(claims[0]!.method).toBe("POST");
});

it("restores a committed turn after its POST response is dropped", async () => {
  let live = frame(2);
  let posts = 0;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2), live] }));
    if (url.includes("/frame/turn/") && init.method !== "POST") {
      const requestId = url.split("/").at(-1);
      return Promise.resolve(
        response({
          requestId,
          status: "completed",
          outcome: "committed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
          frame: live,
        })
      );
    }
    if (url.endsWith("/turn") && init.method === "POST") {
      posts++;
      live = frame(3, { narration: "Committed despite the dropped response." });
      return Promise.reject(new TypeError("connection dropped"));
    }
    return Promise.resolve(response({ frame: live }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Cross the bridge" } });
  fireEvent.keyDown(input, { key: "Enter" });

  expect(await screen.findByText("Committed despite the dropped response.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(posts).toBe(1);
  expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull();
});

it("recovers a per-tab pending turn after reload without replaying it", async () => {
  const pending = {
    requestId: "pending-tab-request",
    text: "Open the sealed door",
    draft: "Open the sealed door",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  // A different tab's storage must not be consulted.
  window.localStorage.setItem(
    "mythxengine:frame-pending:session-a",
    JSON.stringify({ ...pending, requestId: "other-tab" })
  );
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history"))
      return Promise.resolve(response({ frames: [frame(2), frame(3)] }));
    if (url.includes("/frame/turn/")) {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "completed",
          outcome: "committed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
          frame: frame(3),
        })
      );
    }
    if (init.method === "POST") throw new Error("pending turn was replayed");
    return Promise.resolve(response({ frame: frame(3) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  await waitFor(() =>
    expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull()
  );
  expect(latestLogTurn()).toBe("3");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
  expect(fetcher.mock.calls.some(([url]) => url.endsWith("/frame/turn/pending-tab-request"))).toBe(
    true
  );
  expect(fetcher.mock.calls.some(([url]) => url.endsWith("/frame/turn/other-tab"))).toBe(false);
});

it("an unknown turn outcome under a hold shows the Try again line; it clears the hold and re-sends the draft", async () => {
  const pending = {
    requestId: "uncertain-request",
    text: "Take the idol",
    draft: "Take the idol",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  let held = true;
  let recoveryPosts = 0;
  let recoveryBody: Record<string, unknown> | null = null;
  const turnPosts: Record<string, unknown>[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) {
      if (init.method === "POST") {
        recoveryPosts++;
        held = false;
        recoveryBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return Promise.resolve(response({ recoveryRequired: false, resolved: true }));
      }
      return Promise.resolve(
        response(
          held
            ? {
                recoveryRequired: true,
                recoveryId: "uncertain-request",
                operationType: "turn",
                effectsMayHaveCommitted: true,
              }
            : { recoveryRequired: false }
        )
      );
    }
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.endsWith("/frame/turn") && init.method === "POST") {
      turnPosts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Promise.resolve(response({ frame: frame(3, { narration: "The idol is yours." }) }));
    }
    if (url.includes("/frame/turn/")) {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "recovery_required",
          outcome: "unknown",
          expectedTurn: 2,
          effectsMayHaveCommitted: true,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(retry.closest('[data-log-kind="failure"]')).toHaveTextContent(
    "The GM lost the thread. Try again"
  );
  expect(screen.queryByText(/REQUIRES\sREVIEW|STATE\sREVIEWED/)).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("Take the idol");
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(recoveryPosts).toBe(0);
  expect(turnPosts).toHaveLength(0);

  fireEvent.click(retry);
  await expectLatestTurn(3);
  expect(recoveryPosts).toBe(1);
  expect(recoveryBody).toEqual({
    recoveryId: "uncertain-request",
    frameId: "frame-2",
    turn: 2,
    reviewToken: "session-revision:1",
    reviewed: true,
  });
  expect(turnPosts).toHaveLength(1);
  expect(turnPosts[0]).toMatchObject({ text: "Take the idol", expectedTurn: 2 });
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it("Try again never re-sends a turn once the current state has moved past its expected turn", async () => {
  // The held turn's effects landed: the live frame is turn 3, past the
  // pending turn's expectedTurn 2. Re-sending would apply it twice.
  const pending = {
    requestId: "landed-request",
    text: "Take the idol",
    draft: "Take the idol",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  let held = true;
  let recoveryPosts = 0;
  const turnPosts: Record<string, unknown>[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) {
      if (init.method === "POST") {
        recoveryPosts++;
        held = false;
        return Promise.resolve(response({ recoveryRequired: false, resolved: true }));
      }
      return Promise.resolve(
        response(
          held
            ? {
                recoveryRequired: true,
                recoveryId: "landed-request",
                operationType: "turn",
                effectsMayHaveCommitted: true,
              }
            : { recoveryRequired: false }
        )
      );
    }
    if (url.endsWith("/history"))
      return Promise.resolve(response({ frames: [frame(2), frame(3)] }));
    if (url.endsWith("/frame/turn") && init.method === "POST") {
      turnPosts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Promise.resolve(response({ frame: frame(4) }));
    }
    if (url.includes("/frame/turn/")) {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "recovery_required",
          outcome: "unknown",
          expectedTurn: 2,
          effectsMayHaveCommitted: true,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    return Promise.resolve(response({ frame: frame(3) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
  expect(recoveryPosts).toBe(1);
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(turnPosts).toHaveLength(0);
  expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull();
});

it("unblocks another tab after a reviewed turn reconciles and authoritative refresh succeeds", async () => {
  const pending = {
    requestId: "reviewed-in-other-tab",
    text: "Open the vault",
    draft: "Open the vault",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(3)] }));
    if (url.endsWith(`/frame/turn/${pending.requestId}`)) {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "cancelled",
          outcome: "reconciled",
          expectedTurn: 2,
          effectsMayHaveCommitted: true,
          updatedAt: "2026-01-01T00:00:01.000Z",
        })
      );
    }
    if (init.method === "POST") throw new Error("uncertain turn replayed");
    return Promise.resolve(response({ frame: frame(3) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  await waitFor(() =>
    expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull()
  );
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("Open the vault");
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});

it("keeps another tab blocked when reconciled status cannot refresh authoritative state", async () => {
  const pending = {
    requestId: "reviewed-but-refresh-failed",
    text: "Cross the bridge",
    draft: "Cross the bridge",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  const status = deferred<Response>();
  let frameReads = 0;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.endsWith(`/frame/turn/${pending.requestId}`)) {
      return status.promise;
    }
    if (init.method === "POST") throw new Error("uncertain turn replayed");
    frameReads++;
    return Promise.resolve(
      frameReads === 1 ? response({ frame: frame(2) }) : response({ error: "read failed" }, 500)
    );
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  expect(await screen.findByText("Ready.")).toBeInTheDocument();
  await act(async () =>
    status.resolve(
      response({
        requestId: pending.requestId,
        status: "cancelled",
        outcome: "reconciled",
        expectedTurn: 2,
        effectsMayHaveCommitted: true,
        updatedAt: "2026-01-01T00:00:01.000Z",
      })
    )
  );
  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).not.toBeNull();
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
});

it("surfaces a persisted push hold and never clears it during reconciliation", async () => {
  window.sessionStorage.setItem("mythxengine:frame-draft:session-a", "Keep this plan");
  let held = true;
  let recoveryPosts = 0;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) {
      if (init.method === "POST") {
        recoveryPosts++;
        held = false;
        return Promise.resolve(response({ recoveryRequired: false, resolved: true }));
      }
      return Promise.resolve(
        response(
          held
            ? {
                recoveryRequired: true,
                recoveryId: "opaque-push",
                operationType: "push",
                effectsMayHaveCommitted: true,
              }
            : { recoveryRequired: false }
        )
      );
    }
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (init.method === "POST") throw new Error("frame mutation replayed");
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<FramePlayPage />);

  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toBeDisabled();
  bus.connectionState = "disconnected";
  view.rerender(<FramePlayPage />);
  bus.connectionState = "connected";
  view.rerender(<FramePlayPage />);
  await waitFor(() =>
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/recovery")).length).toBeGreaterThan(
      1
    )
  );
  expect(recoveryPosts).toBe(0);

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(recoveryPosts).toBe(1);
  expect(screen.getByRole("textbox")).toHaveValue("Keep this plan");
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it.each(["FRAME_BUSY", "FRAME_STALE"])(
  "reconciles %s through the ledger before offering a manual retry",
  async (code) => {
    let posts = 0;
    let frameReads = 0;
    let historyReads = 0;
    const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
      if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
      if (url.endsWith("/history")) {
        historyReads++;
        return Promise.resolve(response({ frames: [frame(2)] }));
      }
      if (url.includes("/frame/turn/") && init.method !== "POST") {
        const requestId = url.split("/").at(-1);
        return Promise.resolve(
          response({
            requestId,
            status: "cancelled",
            outcome: "failed",
            expectedTurn: 2,
            effectsMayHaveCommitted: false,
            updatedAt: "2026-01-01T00:00:00.000Z",
          })
        );
      }
      if (url.endsWith("/frame/turn") && init.method === "POST") {
        posts++;
        return Promise.resolve(response({ code, error: "safe message" }, 409));
      }
      frameReads++;
      return Promise.resolve(response({ frame: frame(2) }));
    });
    vi.stubGlobal("fetch", fetcher);
    render(<FramePlayPage />);
    const input = await screen.findByRole("textbox");
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: "Careful action" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(posts).toBe(1);
    expect(frameReads).toBeGreaterThanOrEqual(2);
    expect(historyReads).toBeGreaterThanOrEqual(2);
    expect(input).toHaveValue("Careful action");
  }
);

it("surfaces a session hold rejected before request registration without polling or replay", async () => {
  let held = false;
  let turnPosts = 0;
  let statusReads = 0;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery"))
      return Promise.resolve(
        response(
          held
            ? {
                recoveryRequired: true,
                recoveryId: "prior-operation",
                operationType: "turn",
                effectsMayHaveCommitted: true,
              }
            : { recoveryRequired: false }
        )
      );
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.includes("/frame/turn/")) {
      statusReads++;
      return Promise.resolve(response({ error: "missing" }, 404));
    }
    if (url.endsWith("/frame/turn") && init.method === "POST") {
      turnPosts++;
      held = true;
      return Promise.resolve(
        response({ code: "SESSION_RECOVERY_REQUIRED", recoveryRequired: true }, 409)
      );
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Do not replay this" } });
  fireEvent.keyDown(input, { key: "Enter" });

  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(turnPosts).toBe(1);
  expect(statusReads).toBe(0);
  expect(input).toHaveValue("Do not replay this");
  expect(input).toBeDisabled();
  expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull();
});

it("keeps only one status inspection active for concurrent recovery signals", async () => {
  const pending = {
    requestId: "single-status-request",
    text: "Listen at the door",
    draft: "Listen at the door",
    expectedTurn: 2,
    opening: false,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  const first = deferred<Response>();
  const statusSignals: AbortSignal[] = [];
  let statusReads = 0;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery"))
      return Promise.resolve(
        response({
          recoveryRequired: true,
          recoveryId: "single-status-request",
          operationType: "turn",
          effectsMayHaveCommitted: true,
        })
      );
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.includes("/frame/turn/")) {
      statusReads++;
      if (init.signal) statusSignals.push(init.signal);
      if (statusReads === 1) return first.promise;
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "recovery_required",
          outcome: "unknown",
          expectedTurn: 2,
          effectsMayHaveCommitted: true,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);
  await waitFor(() => expect(statusReads).toBe(1));

  emit(FrameStreamEventTypes.TURN_FINISHED, {
    requestId: pending.requestId,
    turnToken: "turn-token",
    turn: 3,
    status: "error",
  });
  await waitFor(() => expect(statusReads).toBe(2));
  expect(statusSignals[0].aborted).toBe(true);
  expect(statusSignals[1].aborted).toBe(false);
  expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
});

it("retries a confirmed uncommitted turn only after the player asks", async () => {
  const pending = {
    requestId: "failed-request",
    text: "Search the desk",
    draft: "Search the desk",
    expectedTurn: 2,
    opening: false,
    actionId: "search",
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  let posts = 0;
  let retried: Record<string, unknown> | null = null;
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.includes("/frame/turn/") && init.method !== "POST") {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "failed",
          outcome: "failed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    if (url.endsWith("/turn") && init.method === "POST") {
      posts++;
      retried = JSON.parse(String(init.body)) as Record<string, unknown>;
      return Promise.resolve(response({ frame: frame(3) }));
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await expectLatestTurn(3);
  expect(posts).toBe(1);
  // The retry is the same suggestion, so it keeps its actionId.
  expect(retried).toMatchObject({ text: "Search the desk", actionId: "search" });
});

it("retries a failed opening turn as { opening: true }, never as player text", async () => {
  const pending = {
    requestId: "failed-opening",
    text: "",
    draft: "",
    expectedTurn: 0,
    opening: true,
  };
  window.sessionStorage.setItem("mythxengine:frame-pending:session-a", JSON.stringify(pending));
  const retried: Record<string, unknown>[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [] }));
    if (url.includes("/frame/turn/") && init.method !== "POST") {
      return Promise.resolve(
        response({
          requestId: pending.requestId,
          status: "failed",
          outcome: "failed",
          expectedTurn: 0,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    if (url.endsWith("/turn") && init.method === "POST") {
      retried.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return Promise.resolve(response({ frame: frame(1, { narration: "Fog on the wharf." }) }));
    }
    return Promise.resolve(response({ frame: frame(0, { narration: "" }) }));
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);

  // The failed opening waits on the player: no turn is posted until they ask.
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await expectLatestTurn(1);
  expect(retried).toHaveLength(1);
  expect(retried[0]).toMatchObject({ opening: true, expectedTurn: 0 });
  expect(retried[0]).not.toHaveProperty("text");
  expect(retried[0]).not.toHaveProperty("actionId");
  expect(surface.pendingPlayerLine ?? null).toBeNull();
});

/**
 * A server where the session holds a turn recovery after `failTurn` answers
 * the first turn POST: the turn's status reads recovery_required/unknown,
 * GET /recovery reports the hold until POST /recovery clears it, and every
 * later turn POST commits `next`.
 */
function heldAfterFailedTurn(live: GameFrame, next: GameFrame) {
  const log = {
    held: false,
    recoveryBodies: [] as Record<string, unknown>[],
    turnPosts: [] as Record<string, unknown>[],
  };
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/frame/recovery")) {
      if (init.method === "POST") {
        log.recoveryBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        log.held = false;
        return Promise.resolve(response({ recoveryRequired: false, resolved: true }));
      }
      return Promise.resolve(
        response(
          log.held
            ? {
                recoveryRequired: true,
                recoveryId: "lost-thread",
                operationType: "turn",
                effectsMayHaveCommitted: true,
              }
            : { recoveryRequired: false }
        )
      );
    }
    if (url.endsWith("/frame/history"))
      return Promise.resolve(response({ frames: live.turn === 0 ? [] : [live] }));
    if (url.endsWith("/frame/turn") && init.method === "POST") {
      log.turnPosts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (log.turnPosts.length === 1) {
        log.held = true;
        return Promise.resolve(response({ error: "The GM failed" }, 500));
      }
      return Promise.resolve(response({ frame: next }));
    }
    if (url.includes("/frame/turn/")) {
      return Promise.resolve(
        response({
          requestId: url.split("/").at(-1),
          status: "recovery_required",
          outcome: "unknown",
          expectedTurn: live.turn,
          effectsMayHaveCommitted: true,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    return Promise.resolve(response({ frame: live }));
  });
  vi.stubGlobal("fetch", fetcher);
  return log;
}

it("a failed opening turn with no frame shows the inline Try again line, never a banner; Try again clears the hold and re-sends { opening: true }", async () => {
  const log = heldAfterFailedTurn(
    frame(0, { id: "projected-0", narration: "" }),
    frame(1, { narration: "Fog on the wharf." })
  );
  render(<FramePlayPage />);

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(log.turnPosts).toHaveLength(1);
  expect(log.turnPosts[0]).toMatchObject({ opening: true, expectedTurn: 0 });
  const line = retry.closest('[data-log-kind="failure"]');
  expect(line).toHaveTextContent("The GM lost the thread. Try again");
  // The line is the chat log's last row.
  expect(line?.parentElement?.lastElementChild).toBe(line);
  expect(screen.getByRole("log").contains(line)).toBe(true);
  expect(screen.queryByText(/REQUIRES\sREVIEW|STATE\sREVIEWED|RECOVERY/)).toBeNull();

  fireEvent.click(retry);
  await expectLatestTurn(1);
  expect(log.recoveryBodies).toEqual([
    {
      recoveryId: "lost-thread",
      frameId: null,
      turn: 0,
      reviewToken: "session-revision:1",
      reviewed: true,
    },
  ]);
  expect(log.turnPosts).toHaveLength(2);
  expect(log.turnPosts[1]).toMatchObject({ opening: true, expectedTurn: 0 });
  expect(log.turnPosts[1]).not.toHaveProperty("text");
  expect(await screen.findByText("Fog on the wharf.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it("a later failed turn shows the same line; Try again clears the hold and re-sends the draft", async () => {
  const log = heldAfterFailedTurn(frame(2), frame(3, { narration: "The lock gives." }));
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Pick the lock" } });
  fireEvent.keyDown(input, { key: "Enter" });

  const retry = await screen.findByRole("button", { name: "Try again" });
  expect(retry.closest('[data-log-kind="failure"]')).toHaveTextContent(
    "The GM lost the thread. Try again"
  );
  expect(screen.queryByText(/REQUIRES\sREVIEW|STATE\sREVIEWED/)).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("Pick the lock");

  fireEvent.click(retry);
  await expectLatestTurn(3);
  expect(log.recoveryBodies).toEqual([
    {
      recoveryId: "lost-thread",
      frameId: "frame-2",
      turn: 2,
      reviewToken: "session-revision:1",
      reviewed: true,
    },
  ]);
  expect(log.turnPosts).toHaveLength(2);
  expect(log.turnPosts[1]).toMatchObject({ text: "Pick the lock", expectedTurn: 2 });
  expect(await screen.findByText("The lock gives.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

/** A turn that fails outright (nothing committed); GET /frame answers `read.status`. */
function failedTurnThenFrameReads(read: { status: number }) {
  const log = { turnPosts: [] as Record<string, unknown>[], frameReads: 0 };
  const fetcher = vi.fn((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/frame/recovery"))
      return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/frame/history")) return Promise.resolve(response({ frames: [frame(2)] }));
    if (url.endsWith("/frame/turn") && init.method === "POST") {
      log.turnPosts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      if (log.turnPosts.length === 1) return Promise.resolve(response({ error: "boom" }, 500));
      return Promise.resolve(response({ frame: frame(3, { narration: "The lock gives." }) }));
    }
    if (url.includes("/frame/turn/")) {
      return Promise.resolve(
        response({
          requestId: url.split("/").at(-1),
          status: "failed",
          outcome: "failed",
          expectedTurn: 2,
          effectsMayHaveCommitted: false,
          updatedAt: "2026-01-01T00:00:00.000Z",
        })
      );
    }
    if (url.endsWith("/token")) return Promise.resolve(response({ error: "Forbidden" }, 403));
    log.frameReads++;
    if (read.status !== 200) {
      return Promise.resolve(response({ error: "raw details" }, read.status));
    }
    return Promise.resolve(response({ frame: frame(2) }));
  });
  vi.stubGlobal("fetch", fetcher);
  return log;
}

async function failTurn(text: string) {
  const input = await screen.findByRole("textbox");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: "Enter" });
  return screen.findByRole("button", { name: "Try again" });
}

it("names a failed re-read in the Try again line, keeps the line when it fails again, and re-sends once it reads", async () => {
  const read = { status: 200 };
  const log = failedTurnThenFrameReads(read);
  render(<FramePlayPage />);
  const retry = await failTurn("Pick the lock");

  read.status = 500;
  fireEvent.click(retry);
  const line = await screen.findByText(/The game couldn't be loaded just now\./);
  expect(line.closest('[data-log-kind="failure"]')).toHaveTextContent(
    "The game couldn't be loaded just now. Try again"
  );
  await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  expect(log.turnPosts).toHaveLength(1);
  expect(screen.getByRole("textbox")).toHaveValue("Pick the lock");
  expect(screen.queryByText(/RECOVERY|REQUIRES\sREVIEW/)).toBeNull();

  // It fails again: the line stays, still naming the failure.
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(log.frameReads).toBeGreaterThanOrEqual(3));
  await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled());
  expect(screen.getByText(/The game couldn't be loaded just now\./)).toBeInTheDocument();
  expect(log.turnPosts).toHaveLength(1);

  read.status = 200;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await expectLatestTurn(3);
  expect(log.turnPosts).toHaveLength(2);
  expect(log.turnPosts[1]).toMatchObject({ text: "Pick the lock", expectedTurn: 2 });
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

it.each([
  [404, "This game is no longer available."],
  [401, "This game belongs to another player, or it no longer exists."],
])(
  "a re-read answering %i names it in plain words and links home instead of Try again",
  async (status, message) => {
    const read = { status: 200 };
    const log = failedTurnThenFrameReads(read);
    render(<FramePlayPage />);
    const retry = await failTurn("Pick the lock");

    read.status = status;
    fireEvent.click(retry);
    const home = await screen.findByRole("link", { name: "Back to the title screen" });
    expect(home).toHaveAttribute("href", "/");
    expect(home.closest('[data-log-kind="failure"]')).toHaveTextContent(
      `${message} Back to the title screen`
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(log.turnPosts).toHaveLength(1);
  }
);

it("surfaces disconnect, reconnects intentionally, and orders reconciliation history before live", async () => {
  bus.connectionState = "disconnected";
  let live = frame(2);
  const calls: string[] = [];
  const recoveryHistory = deferred<Response>();
  let historyReads = 0;
  const fetcher = vi.fn((url: string) => {
    calls.push(url);
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.endsWith("/history")) {
      historyReads++;
      return historyReads === 1
        ? Promise.resolve(response({ frames: [frame(2)] }))
        : recoveryHistory.promise;
    }
    return Promise.resolve(response({ frame: live }));
  });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<FramePlayPage />);

  expect(await screen.findByText(/LIVE UPDATES DISCONNECTED/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "RECONNECT" }));
  expect(bus.reconnect).toHaveBeenCalledTimes(1);
  live = frame(3, { narration: "Advanced while disconnected." });
  bus.connectionState = "connected";
  view.rerender(<FramePlayPage />);
  await waitFor(() => expect(historyReads).toBe(2));
  expect(calls.filter((url) => url.endsWith("/frame"))).toHaveLength(1);
  await act(async () => recoveryHistory.resolve(response({ frames: [frame(2), live] })));
  expect(await screen.findByText("Advanced while disconnected.")).toBeInTheDocument();
  const recoveryCalls = calls.filter((url) => !url.endsWith("/recovery")).slice(2);
  expect(recoveryCalls[0]).toMatch(/\/history$/);
  expect(recoveryCalls[1]).toMatch(/\/frame$/);
});

it("reconciles when another tab finishes a turn", async () => {
  let live = frame(2);
  const fetcher = vi.fn((url: string) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    return Promise.resolve(
      url.endsWith("/history") ? response({ frames: [frame(2), live] }) : response({ frame: live })
    );
  });
  vi.stubGlobal("fetch", fetcher);
  render(<FramePlayPage />);
  await expectLatestTurn(2);
  live = frame(3, { narration: "Another tab advanced." });
  emit(FrameStreamEventTypes.TURN_FINISHED, {
    requestId: "another-tab-request",
    turnToken: "another-tab-token",
    turn: 3,
    status: "ok",
  });
  expect(await screen.findByText("Another tab advanced.")).toBeInTheDocument();
});

it("ignores late load and turn responses from a previous session", async () => {
  const oldTurn = deferred<Response>();
  const oldHistory = deferred<Response>();
  const fetcher = vi.fn((url: string, _init: RequestInit = {}) => {
    if (url.endsWith("/recovery")) return Promise.resolve(response({ recoveryRequired: false }));
    if (url.includes("session-a") && url.endsWith("/turn")) return oldTurn.promise;
    if (url.includes("session-a") && url.endsWith("/history")) return oldHistory.promise;
    if (url.endsWith("/history")) return Promise.resolve(response({ frames: [] }));
    return Promise.resolve(
      response({
        frame: frame(2, {
          narration: url.includes("session-a") ? "First session" : "Second session",
        }),
      })
    );
  });
  vi.stubGlobal("fetch", fetcher);
  const { rerender } = render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Old plan" } });
  fireEvent.keyDown(input, { key: "Enter" });
  route.sessionId = "session-b";
  rerender(<FramePlayPage />);
  await screen.findByText("Second session");
  await act(async () => {
    oldTurn.resolve(
      response({ frame: frame(9, { sessionId: "session-a", narration: "Stale response" }) })
    );
    oldHistory.resolve(response({ frames: [frame(1, { sessionId: "session-a" })] }));
  });
  expect(screen.queryByText("Stale response")).not.toBeInTheDocument();
  expect(logFrame("frame-1")).toBeUndefined();
  expect(screen.getByRole("textbox")).toHaveValue("");
  const request = fetcher.mock.calls.find(([url]) => url.endsWith("/turn"));
  expect(request?.[1]?.signal?.aborted).toBe(true);
});

it("merges delayed initial history without losing newly played turns", async () => {
  const history = deferred<Response>();
  let turn = 2;
  mockServer(frame(), () => response({ frame: frame(++turn) }), history.promise);
  render(<FramePlayPage />);
  for (const text of ["First move", "Second move"]) {
    const input = await screen.findByRole("textbox");
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: "Enter" });
    await expectLatestTurn(turn);
  }
  await act(async () => history.resolve(response({ frames: [frame(1), frame(2)] })));
  // The log holds the backfilled turns and both played ones, in order.
  expect(surface.frames?.map((f) => f.turn)).toEqual([1, 2, 3, 4]);
  expect(latestLogTurn()).toBe("4");
});

it("settles a pulsing scene band to the still placeholder when scene art will not arrive", async () => {
  mockServer(frame(2, { image: { url: null, status: "pending" } }), () => response({}));
  render(<FramePlayPage />);
  await waitFor(() => expect(pendingArt()).not.toBeNull());

  emit(FrameStreamEventTypes.IMAGE_UNAVAILABLE, { frameId: "frame-2" });

  // The band keeps its space — art was configured — but stops pulsing.
  expect(pendingArt()).toBeNull();
  expect(document.querySelector('[data-art="failed"]')).not.toBeNull();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(latestLogTurn()).toBe("2");
});

it("settles a frame whose art outcome reached the page before the frame did", async () => {
  const pending = deferred<Response>();
  mockServer(frame(2), () => pending.promise);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Descend the stair" } });
  fireEvent.keyDown(input, { key: "Enter" });

  // With no usable image provider the outcome is published within
  // milliseconds of the frame being stored — ahead of the POST response.
  emit(FrameStreamEventTypes.IMAGE_UNAVAILABLE, { frameId: "frame-3" });
  await act(async () =>
    pending.resolve(response({ frame: frame(3, { image: { url: null, status: "pending" } }) }))
  );

  await expectLatestTurn(3);
  expect(pendingArt()).toBeNull();
});

it("keeps the outcome for the frame a turn was played from", async () => {
  const pending = deferred<Response>();
  mockServer(frame(2, { image: { url: null, status: "pending" } }), () => pending.promise);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Press on" } });
  fireEvent.keyDown(input, { key: "Enter" });

  // Turn 2's art settles while turn 3 is resolving...
  emit(FrameStreamEventTypes.IMAGE_UNAVAILABLE, { frameId: "frame-2" });
  await act(async () => pending.resolve(response({ frame: frame(3) })));
  await expectLatestTurn(3);

  // ...and the log's turn 2 must not resurrect the pending slot from the
  // copy the turn was submitted with.
  expect(logFrame("frame-2")?.image.status).toBe("none");
});

// A reload reads a slot still waiting on art back as `none`, and the page
// is listening before its first reads return — so art that was generating
// when the player reloaded can land in between.

it("shows art that landed while a reload was still loading the frame", async () => {
  const load = deferred<Response>();
  mockServer(load.promise, () => response({}));
  render(<FramePlayPage />);
  await screen.findByText(/LOADING FRAME/);

  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-2", url: "/art.png" });
  await act(async () => load.resolve(response({ frame: frame(2) })));

  expect(await screen.findByRole("img")).toHaveAttribute("src", "/art.png");
});

it("shows art that landed while a reload was still loading history", async () => {
  const history = deferred<Response>();
  mockServer(frame(3), () => response({}), history.promise);
  render(<FramePlayPage />);
  await expectLatestTurn(3);

  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-2", url: "/art-2.png" });
  await act(async () => history.resolve(response({ frames: [frame(2), frame(3)] })));

  expect(logFrame("frame-2")?.image).toEqual({ url: "/art-2.png", status: "ready" });
});

it("swaps in scene art that lands after its frame", async () => {
  mockServer(frame(2, { image: { url: null, status: "pending" } }), () => response({}));
  render(<FramePlayPage />);
  await waitFor(() => expect(pendingArt()).not.toBeNull());

  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-2", url: "/art.png" });

  expect(screen.getByRole("img")).toHaveAttribute("src", "/art.png");
  expect(pendingArt()).toBeNull();
});

it("never blanks art a frame already shows", async () => {
  mockServer(frame(2, { image: { url: "/art.png", status: "ready" } }), () => response({}));
  render(<FramePlayPage />);
  await screen.findByRole("img");

  emit(FrameStreamEventTypes.IMAGE_UNAVAILABLE, { frameId: "frame-2" });

  expect(screen.getByRole("img")).toHaveAttribute("src", "/art.png");
});

it("bounds a pending slot when storage or event delivery fails, and still accepts late art", async () => {
  vi.useFakeTimers();
  expect(SCENE_ART_PENDING_TIMEOUT_MS).toBeGreaterThan(SCENE_ART_GENERATION_TIMEOUT_MS);
  mockServer(frame(2, { image: { url: null, status: "pending" } }), () => response({}));
  await act(async () => {
    render(<FramePlayPage />);
  });
  expect(pendingArt()).not.toBeNull();
  expect(screen.getByRole("textbox")).toBeEnabled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCENE_ART_PENDING_TIMEOUT_MS - 1);
  });
  expect(pendingArt()).not.toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(pendingArt()).toBeNull();
  expect(screen.getByRole("textbox")).toBeEnabled();
  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-2", url: "/late.png" });
  expect(screen.getByRole("img")).toHaveAttribute("src", "/late.png");
});

it("keeps the original pending deadline when delayed history repeats the frame", async () => {
  vi.useFakeTimers();
  const history = deferred<Response>();
  const pending = frame(2, { image: { url: null, status: "pending" } });
  mockServer(pending, () => response({}), history.promise);
  await act(async () => {
    render(<FramePlayPage />);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCENE_ART_PENDING_TIMEOUT_MS / 2);
  });
  await act(async () => history.resolve(response({ frames: [pending] })));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCENE_ART_PENDING_TIMEOUT_MS / 2 - 1);
  });
  expect(pendingArt()).not.toBeNull();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(pendingArt()).toBeNull();
});

// ── Beat-based turn (#863 Phase 1, W3b) ───────────────────────────────

const MARA = {
  id: "pc",
  name: "Mara",
  hp: 10,
  maxHp: 10,
  conditions: [],
  isPlayer: true,
  portraitUrl: null,
  stress: { current: 2, max: 9 },
};

function outcomeBeat(
  turn: number,
  n: number,
  summary: string,
  overrides: Partial<GameFrame> = {}
): GameFrame {
  return frame(turn, {
    id: `frame-${turn}-outcome-${n}`,
    beatKind: "outcome",
    narration: "",
    party: [MARA],
    resolution: {
      tier: "partial",
      summary,
      roll: { natural: 9, total: 11, margin: -2 },
      position: "risky",
      effect: "standard",
      gmMoves: [],
      clocksTicked: [],
      pushAvailable: false,
      actorId: "pc",
    },
    ...overrides,
  });
}

const pushOffer = {
  kind: "push",
  decisionId: "decision-push",
  actorId: "pc",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
} as const;

const resistOffer = {
  kind: "resist",
  decisionId: "decision-resist",
  actorId: "pc",
  severity: "harm",
  stressMin: 1,
  stressMax: 3,
  traumaCertain: false,
} as const;

/** POST /frame/turn's answer for a turn that paused on `awaiting`. */
function pausedTurn(awaiting: GameFrame["awaiting"]) {
  const beat = outcomeBeat(3, 1, "The rope frays.", { awaiting });
  return response({ frame: beat, beats: [beat], requestId: "turn" });
}

/** The committed turn a decision resumes into: the outcome, then narration. */
function resumedTurn() {
  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "You haul yourself over the ledge.",
    party: [MARA],
  });
  return response({
    frame: narration,
    beats: [outcomeBeat(3, 1, "The rope frays."), narration],
    requestId: "decision",
  });
}

it("settles a beat's pending art to none at the deadline when no art event arrives", async () => {
  vi.useFakeTimers();
  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "The rope holds.",
  });
  const outcome = outcomeBeat(3, 1, "The rope frays.", {
    image: { url: null, status: "pending" },
  });
  mockServer(frame(2), () => response({ frame: narration, beats: [outcome, narration] }));
  await act(async () => {
    render(<FramePlayPage />);
  });
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Climb" } });
  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
  });
  const beatImage = () => surface.beats?.find((b) => b.id === outcome.id)?.image;
  expect(beatImage()).toEqual({ url: null, status: "pending" });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCENE_ART_PENDING_TIMEOUT_MS - 1);
  });
  expect(beatImage()).toEqual({ url: null, status: "pending" });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(beatImage()).toEqual({ url: null, status: "none" });
  // A lapsed beat is never an error: nothing is announced and play goes on.
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByText(/ERROR|FAILED/i)).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toBeEnabled();
  expect(rollStrip("The rope frays.")).toBeInTheDocument();
});

/** A turn whose GM showed a picture (#1291): its image beat, then narration. */
function pictureTurn() {
  const narration = frame(3, {
    beatKind: "narration",
    narration: "The harbourmaster turns.",
    image: { url: null, status: "pending" },
  });
  const picture = frame(3, {
    id: "frame-3-picture",
    beatKind: "image",
    narration: "",
    image: { url: null, status: "pending" },
    picture: { image: { url: null, status: "pending" }, subject: "the harbourmaster" },
  });
  return { narration, picture };
}

async function playPictureTurn() {
  const { narration, picture } = pictureTurn();
  mockServer(frame(2), () => response({ frame: narration, beats: [picture, narration] }));
  await act(async () => {
    render(<FramePlayPage />);
  });
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Look at him" } });
  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
  });
  return () => surface.beats?.find((b) => b.id === picture.id);
}

it("settles an image beat's scene slot with its turn's scene art, not its picture's", async () => {
  const pictureBeat = await playPictureTurn();
  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-3-picture", url: "/face.png" });
  expect(pictureBeat()?.picture?.image).toEqual({ url: "/face.png", status: "ready" });
  // The picture's outcome is not the scene's.
  expect(pictureBeat()?.image).toEqual({ url: null, status: "pending" });
  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-3", url: "/harbour.png" });
  expect(pictureBeat()?.image).toEqual({ url: "/harbour.png", status: "ready" });
  expect(pictureBeat()?.picture?.image).toEqual({ url: "/face.png", status: "ready" });
});

it("arms no deadline for an image beat's scene slot once its picture is ready", async () => {
  vi.useFakeTimers();
  const pictureBeat = await playPictureTurn();
  emit(FrameStreamEventTypes.IMAGE_READY, { frameId: "frame-3-picture", url: "/face.png" });
  // The scene never reports: the turn's deadline settles the image beat's
  // scene slot with the narration beat's, and nothing is re-armed after.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SCENE_ART_PENDING_TIMEOUT_MS);
  });
  expect(pictureBeat()?.image).toEqual({ url: null, status: "none" });
  expect(pictureBeat()?.picture?.image).toEqual({ url: "/face.png", status: "ready" });
  expect(vi.getTimerCount()).toBe(0);
});

/** The roll's outcome card in the turn log. `outcomeBeat` rolls a partial. */
function rollStrip(summary: string) {
  return screen.getByRole("status", { name: `PARTIAL. ${summary}` });
}

/** A beat's text, in the turn log's rows (not a screen-reader announcement). */
async function expectBeat(text: string) {
  await waitFor(() => {
    const beats = [...document.querySelectorAll("li[data-log-kind]")];
    expect(beats.some((beat) => beat.textContent?.includes(text))).toBe(true);
  });
}

async function playTurn() {
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: "Climb" } });
  fireEvent.keyDown(input, { key: "Enter" });
}

it("streams the concatenated deltas, batched per animation frame and flushed at turn end", async () => {
  const turn = deferred<Response>();
  const post = vi.fn((_body: Record<string, unknown>) => turn.promise);
  mockServer(frame(2), post);
  render(<FramePlayPage />);
  await playTurn();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  const requestId = String(post.mock.calls[0][0].requestId);

  emit(FrameStreamEventTypes.TURN_STARTED, { requestId, turnToken: "t1", turn: 3 });
  const deltas = ["The ", "rope ", "holds, ", "barely", "."];
  const rendersBefore = surface.streamingText;
  act(() => {
    const listener = bus.listeners.get(`session:${route.sessionId}:chat`);
    for (const delta of deltas) {
      listener?.({
        id: "delta",
        type: FrameStreamEventTypes.NARRATION_DELTA,
        channel: `session:${route.sessionId}:chat`,
        timestamp: 0,
        source: { type: "server" },
        payload: { requestId, turnToken: "t1", delta },
      });
    }
  });
  // No commit per delta: the text waits on the next animation frame.
  expect(surface.streamingText).toBe(rendersBefore);

  // Turn end flushes the pending frame — the final text is never lost.
  emit(FrameStreamEventTypes.TURN_FINISHED, { requestId, turnToken: "t1", turn: 3, status: "ok" });
  expect(surface.streamingText).toBe(deltas.join(""));

  await act(async () => turn.resolve(response({ frame: frame(3) })));
});

it("commits streamed deltas on the next animation frame without a turn-end flush", async () => {
  const turn = deferred<Response>();
  const post = vi.fn((_body: Record<string, unknown>) => turn.promise);
  mockServer(frame(2), post);
  render(<FramePlayPage />);
  await playTurn();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  const requestId = String(post.mock.calls[0][0].requestId);

  emit(FrameStreamEventTypes.TURN_STARTED, { requestId, turnToken: "t1", turn: 3 });
  emit(FrameStreamEventTypes.NARRATION_DELTA, { requestId, turnToken: "t1", delta: "Salt " });
  emit(FrameStreamEventTypes.NARRATION_DELTA, { requestId, turnToken: "t1", delta: "spray." });
  await waitFor(() => expect(surface.streamingText).toBe("Salt spray."));

  await act(async () => turn.resolve(response({ frame: frame(3) })));
  await expectLatestTurn(3);
});

it("stacks every outcome beat a turn returns", async () => {
  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "Both doors give at once.",
  });
  mockServer(frame(2), () =>
    response({
      frame: narration,
      beats: [
        outcomeBeat(3, 1, "The lock gives."),
        outcomeBeat(3, 2, "The hinge snaps."),
        narration,
      ],
    })
  );
  render(<FramePlayPage />);
  await playTurn();

  // Both outcome beats are in the log, each as its own card, in order.
  expect(
    await screen.findByRole("status", { name: "PARTIAL. The hinge snaps." })
  ).toBeInTheDocument();
  expect(screen.getByRole("status", { name: "PARTIAL. The lock gives." })).toBeInTheDocument();
  await expectBeat("Both doors give at once.");
  expect(document.querySelectorAll('li[data-log-kind="outcome"]')).toHaveLength(2);
});

it("shows a past turn's beats from history in the log", async () => {
  const past = frame(1, { id: "frame-1-narration", narration: "The gate was open." });
  mockServer(
    frame(2),
    () => response({}),
    response({
      frames: [past, frame(2)],
      beats: { "1": [outcomeBeat(1, 1, "The guard looked away."), past], "2": [frame(2)] },
    })
  );
  render(<FramePlayPage />);

  const card = await screen.findByRole("status", { name: "PARTIAL. The guard looked away." });
  expect(card.closest('section[data-turn="1"]')).toHaveAttribute("data-past", "true");
  await expectBeat("The gate was open.");
});

/**
 * The open decision is answered in the log (#1291 M2.1b): the input stays in
 * the action bar, disabled, and no DecisionPanel docks there.
 */
function expectInputHeldForDecision() {
  expect(screen.getByRole("textbox")).toBeDisabled();
  const bar = document.querySelector("[data-action-bar]");
  expect(bar).not.toBeNull();
  expect(bar?.querySelector("[data-decision]")).toBeNull();
}

/** The live DecisionPanel sits in the turn log, as the paused turn's last row. */
function expectDecisionInLog(panel: HTMLElement) {
  expect(panel.closest('[role="log"]')).not.toBeNull();
  expect(panel.closest("[data-decision-live]")).not.toBeNull();
  expect(panel.closest("[data-action-bar]")).toBeNull();
}

it("answers the push decision in the log, holding the input, and commits a push", async () => {
  const decision = deferred<Response>();
  const answer = vi.fn((_body: Record<string, unknown>) => decision.promise);
  mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  render(<FramePlayPage />);
  await playTurn();

  const panel = await screen.findByRole("region", { name: "Push yourself?" });
  expectDecisionInLog(panel);
  expectInputHeldForDecision();
  expect(rollStrip("The rope frays.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Push · 2 stress" }));
  fireEvent.click(screen.getByRole("button", { name: "Push · 2 stress" }));
  expect(answer).toHaveBeenCalledTimes(1);
  const body = answer.mock.calls[0][0];
  expect(body).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    decisionId: "decision-push",
    choice: "push",
  });
  expect(panel).toHaveAttribute("aria-busy", "true");

  // The resume's narration streams in under the outcome, keyed by the
  // decision's own requestId.
  const requestId = String(body.requestId);
  emit(FrameStreamEventTypes.TURN_STARTED, { requestId, turnToken: "t1", turn: 3 });
  emit(FrameStreamEventTypes.NARRATION_DELTA, { requestId: "other", turnToken: "t1", delta: "X" });
  emit(FrameStreamEventTypes.NARRATION_DELTA, { requestId, turnToken: "t1", delta: "You haul" });
  // The log's streaming row types the prose in.
  await waitFor(() =>
    expect(document.querySelector("[data-streaming]")).toHaveTextContent("You haul")
  );
  expect(document.querySelector("[data-streaming]")).not.toHaveTextContent("X");

  await act(async () => decision.resolve(resumedTurn()));

  await expectBeat("You haul yourself over the ledge.");
  expect(rollStrip("The rope frays.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Push yourself?" })).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toBeEnabled();
});

it("declines a push by accepting the roll", async () => {
  const answer = vi.fn((_body: Record<string, unknown>) => resumedTurn());
  mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  render(<FramePlayPage />);
  await playTurn();

  fireEvent.click(await screen.findByRole("button", { name: "Accept" }));

  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  expect(answer.mock.calls[0][0]).toMatchObject({ decisionId: "decision-push", choice: "accept" });
  await expectBeat("You haul yourself over the ledge.");
});

it("commits a resist offer as resist", async () => {
  const answer = vi.fn((_body: Record<string, unknown>) => resumedTurn());
  mockServer(frame(2), () => pausedTurn(resistOffer), undefined, answer);
  render(<FramePlayPage />);
  await playTurn();

  await screen.findByRole("region", { name: "Resist the hook?" });
  fireEvent.click(screen.getByRole("button", { name: "Resist" }));

  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  expect(answer.mock.calls[0][0]).toMatchObject({
    decisionId: "decision-resist",
    choice: "resist",
  });
  await expectBeat("You haul yourself over the ledge.");
});

it("keeps the decision open with the error when its POST fails", async () => {
  const answer = vi.fn((_body: Record<string, unknown>) =>
    response({ error: "Frame decision failed" }, 500)
  );
  mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  render(<FramePlayPage />);
  await playTurn();

  fireEvent.click(await screen.findByRole("button", { name: "Push · 2 stress" }));

  const panel = await screen.findByRole("region", { name: "Push yourself?" });
  await waitFor(() =>
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "THE DECISION COULD NOT BE COMPLETED — TRY AGAIN"
    )
  );
  expect(within(panel).getByRole("button", { name: "Push · 2 stress" })).toBeEnabled();
  expectInputHeldForDecision();
});

it("reopens a failed decision and lets it be answered again", async () => {
  let calls = 0;
  const answer = vi.fn((_body: Record<string, unknown>) =>
    ++calls === 1 ? response({ error: "Frame decision failed" }, 500) : resumedTurn()
  );
  mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  render(<FramePlayPage />);
  await playTurn();

  fireEvent.click(await screen.findByRole("button", { name: "Push · 2 stress" }));
  const panel = await screen.findByRole("region", { name: "Push yourself?" });
  await waitFor(() =>
    expect(within(panel).getByRole("alert")).toHaveTextContent(
      "THE DECISION COULD NOT BE COMPLETED — TRY AGAIN"
    )
  );
  // Offered again: both choices are live and nothing reads as answered.
  expect(within(panel).getByRole("button", { name: "Push · 2 stress" })).toBeEnabled();
  expect(within(panel).getByRole("button", { name: "Accept" })).toBeEnabled();
  expect(document.querySelector("[data-decision-line]")).toBeNull();

  fireEvent.click(within(panel).getByRole("button", { name: "Accept" }));
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
  expect(answer.mock.calls[1][0]).toMatchObject({ decisionId: "decision-push", choice: "accept" });
  await expectBeat("You haul yourself over the ledge.");
});

it("keeps a stale decision open when the restored state still waits on it", async () => {
  const beat = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  const answer = vi.fn((_body: Record<string, unknown>) =>
    response({ error: "Decision already answered", code: "FRAME_DECISION_STALE" }, 409)
  );
  const fetcher = mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  const base = fetcher.getMockImplementation();
  let reads = 0;
  fetcher.mockImplementation((url: string, init: RequestInit = {}) => {
    // The first GET /frame is the page load; the refresh after the 409
    // reads the turn still paused on the same decision.
    if (url.endsWith("/frame") && init.method !== "POST" && ++reads > 1) {
      return Promise.resolve(
        response({
          frame: frame(2),
          pending: { requestId: "turn", awaiting: pushOffer, beats: [beat] },
        })
      );
    }
    if (!base) throw new Error("mockServer has no implementation");
    return base(url, init);
  });
  render(<FramePlayPage />);
  await playTurn();

  fireEvent.click(await screen.findByRole("button", { name: "Push · 2 stress" }));
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(reads).toBe(2));
  const panel = await screen.findByRole("region", { name: "Push yourself?" });
  // Stale is not an error: the page re-synced and says nothing.
  expect(screen.queryByText(/ALREADY ANSWERED/)).not.toBeInTheDocument();
  expect(within(panel).queryByRole("alert")).not.toBeInTheDocument();
  expect(within(panel).getByRole("button", { name: "Push · 2 stress" })).toBeEnabled();
  expect(within(panel).getByRole("button", { name: "Accept" })).toBeEnabled();
  expect(document.querySelector("[data-decision-line]")).toBeNull();
});

it("collapses a decision answered elsewhere to what was actually chosen", async () => {
  const outcome = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "You let the rope go.",
    party: [MARA],
  });
  let answered = false;
  const answer = vi.fn((_body: Record<string, unknown>) => {
    answered = true;
    return response({ error: "Decision already answered", code: "FRAME_DECISION_STALE" }, 409);
  });
  const fetcher = mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  const base = fetcher.getMockImplementation();
  fetcher.mockImplementation((url: string, init: RequestInit = {}) => {
    // Another tab accepted the roll: after the 409 the turn is committed.
    if (answered && url.endsWith("/frame") && init.method !== "POST") {
      return Promise.resolve(response({ frame: narration }));
    }
    if (answered && url.endsWith("/frame/history")) {
      return Promise.resolve(
        response({ frames: [frame(2), narration], beats: { "3": [outcome, narration] } })
      );
    }
    if (!base) throw new Error("mockServer has no implementation");
    return base(url, init);
  });
  render(<FramePlayPage />);
  await playTurn();

  fireEvent.click(await screen.findByRole("button", { name: "Push · 2 stress" }));
  await expectBeat("You let the rope go.");
  // The failed push must not be remembered as the answer. (The log's
  // decision card, #1291 M2, draws the settled line again.)
  expect(screen.queryByText("Pushed · +1d6 · 2 stress")).not.toBeInTheDocument();
});

it("re-syncs the frame on a FRAME_DECISION_STALE 409 and shows no error", async () => {
  const outcome = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "Someone else let the rope go.",
    party: [MARA],
  });
  let answered = false;
  const answer = vi.fn((_body: Record<string, unknown>) => {
    answered = true;
    return response({ error: "Decision already answered", code: "FRAME_DECISION_STALE" }, 409);
  });
  const fetcher = mockServer(frame(2), () => pausedTurn(pushOffer), undefined, answer);
  const base = fetcher.getMockImplementation();
  let frameReads = 0;
  fetcher.mockImplementation((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/frame/history")) {
      return Promise.resolve(
        answered
          ? response({ frames: [frame(2), narration], beats: { "3": [outcome, narration] } })
          : response({ frames: [] })
      );
    }
    if (url.endsWith("/frame") && init.method !== "POST") {
      frameReads += 1;
      if (answered) return Promise.resolve(response({ frame: narration }));
    }
    if (!base) throw new Error("mockServer has no implementation");
    return base(url, init);
  });
  render(<FramePlayPage />);
  await playTurn();

  const panel = await screen.findByRole("region", { name: "Push yourself?" });
  expectDecisionInLog(panel);
  fireEvent.click(within(panel).getByRole("button", { name: "Push · 2 stress" }));
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  expect(answer.mock.calls[0][0]).toMatchObject({ decisionId: "decision-push", choice: "push" });

  // The page re-read the authoritative frame and plays on from it.
  await expectBeat("Someone else let the rope go.");
  expect(frameReads).toBe(2);
  expect(screen.queryByRole("region", { name: "Push yourself?" })).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  // Not an error: no alert anywhere, no "already answered" banner.
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.queryByText(/ALREADY ANSWERED/)).not.toBeInTheDocument();
});

it("lands a reload back on the paused turn's decision", async () => {
  const beat = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  const submit = vi.fn(() => response({}));
  mockServer(
    Promise.resolve(
      response({
        frame: frame(2),
        pending: { requestId: "turn", awaiting: pushOffer, beats: [beat] },
      })
    ),
    submit
  );
  render(<FramePlayPage />);

  expect(await screen.findByRole("region", { name: "Push yourself?" })).toBeInTheDocument();
  expect(rollStrip("The rope frays.")).toBeInTheDocument();
  expectInputHeldForDecision();
  expect(submit).not.toHaveBeenCalled();
});

it("commits a reloaded push decision with the pending decisionId", async () => {
  const beat = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  const answer = vi.fn((_body: Record<string, unknown>) => resumedTurn());
  mockServer(
    Promise.resolve(
      response({
        frame: frame(2),
        pending: { requestId: "turn", awaiting: pushOffer, beats: [beat] },
      })
    ),
    () => response({}),
    undefined,
    answer
  );
  render(<FramePlayPage />);

  fireEvent.click(await screen.findByRole("button", { name: "Push · 2 stress" }));

  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  expect(answer.mock.calls[0][0]).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    decisionId: "decision-push",
    choice: "push",
  });
  await expectBeat("You haul yourself over the ledge.");
  expect(screen.queryByRole("region", { name: "Push yourself?" })).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toBeEnabled();
});

it("renders the live frame and the input when GET /frame has no pending decision", async () => {
  mockServer(frame(2, { narration: "The tide is out." }), () => response({}));
  render(<FramePlayPage />);

  expect(await screen.findByRole("textbox")).toBeEnabled();
  expect(await screen.findByText("The tide is out.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Push yourself?" })).not.toBeInTheDocument();
});

it("refuses a malformed pending decision instead of showing a panel", async () => {
  mockServer(
    Promise.resolve(
      response({
        frame: frame(2),
        pending: { requestId: "turn", awaiting: pushOffer, beats: [] },
      })
    ),
    () => response({})
  );
  render(<FramePlayPage />);

  expect(await screen.findByText("THE SAVED FRAME COULD NOT BE READ")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Push yourself?" })).not.toBeInTheDocument();
});

it("re-reads GET /frame and shows the panel when a turn answers FRAME_DECISION_PENDING", async () => {
  const beat = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  let frameReads = 0;
  const submit = vi.fn(() =>
    response(
      {
        error: "A decision is waiting on the current turn. Answer it before acting.",
        code: "FRAME_DECISION_PENDING",
      },
      409
    )
  );
  const fetcher = mockServer(frame(2), submit, undefined, () => resumedTurn());
  const routed = fetcher.getMockImplementation();
  if (!routed) throw new Error("mockServer has no implementation");
  fetcher.mockImplementation((url: string, init: RequestInit = {}) => {
    if (url.endsWith("/frame/history")) return Promise.resolve(response({ frames: [] }));
    if (url.endsWith("/frame")) {
      frameReads += 1;
      return Promise.resolve(
        frameReads === 1
          ? response({ frame: frame(2) })
          : response({
              frame: frame(2),
              pending: { requestId: "other-tab", awaiting: pushOffer, beats: [beat] },
            })
      );
    }
    return routed(url, init);
  });
  render(<FramePlayPage />);
  await playTurn();

  expect(await screen.findByRole("region", { name: "Push yourself?" })).toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(frameReads).toBe(2);
  expect(rollStrip("The rope frays.")).toBeInTheDocument();
  expectInputHeldForDecision();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  // Nothing ran: no status inspection for the refused request.
  expect(
    fetcher.mock.calls.some(([url, init]) => url.includes("/frame/turn/") && !init?.method)
  ).toBe(false);
});

// ── Stakes confirm (#577 S4, C9) ──────────────────────────────────────

const stakesOffer = {
  kind: "stakes_confirm",
  decisionId: "decision-stakes",
  actorId: "pc",
  attempt: "Leap the gap",
  stakes: { position: "desperate", effect: "standard" },
  traumaCertain: false,
} as const;

function stakesBeat(): GameFrame {
  return frame(3, {
    id: "frame-3-stakes-1",
    beatKind: "stakes",
    narration: "",
    party: [MARA],
    awaiting: stakesOffer,
  });
}

/** POST /frame/turn's answer for a turn held on "Roll or Rethink?". */
function stakesPausedTurn() {
  const beat = stakesBeat();
  return response({ frame: beat, beats: [beat], requestId: "turn" });
}

async function playStakesTurn(text = "Leap the gap") {
  const input = await screen.findByRole("textbox");
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: "Enter" });
  return screen.findByRole("region", { name: "Leap the gap" });
}

it("closes the stakes panel at once on Roll, then plays the turn and clears the draft", async () => {
  const decision = deferred<Response>();
  const answer = vi.fn((_body: Record<string, unknown>) => decision.promise);
  mockServer(frame(2, { party: [MARA] }), () => stakesPausedTurn(), undefined, answer);
  render(<FramePlayPage />);
  const stakesPanel = await playStakesTurn();

  expectDecisionInLog(stakesPanel);
  expect(within(stakesPanel).getByRole("button", { name: "Roll" })).toBeInTheDocument();
  expect(within(stakesPanel).getByRole("button", { name: "Rethink" })).toBeInTheDocument();
  expectInputHeldForDecision();

  fireEvent.click(within(stakesPanel).getByRole("button", { name: "Roll" }));
  expect(answer).toHaveBeenCalledTimes(1);
  expect(answer.mock.calls[0][0]).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    decisionId: "decision-stakes",
    choice: "roll",
  });
  // The panel is gone before the decision answers; the GM is working.
  expect(screen.queryByRole("region", { name: "Leap the gap" })).not.toBeInTheDocument();
  expect(screen.getByText("THE GM CONSIDERS YOUR MOVE")).toBeInTheDocument();
  // The stakes beat stays in the turn the log shows while the roll plays.
  expect(surface.frames?.some((f) => f.beatKind === "stakes")).toBe(true);

  const narration = frame(3, {
    id: "frame-3-narration",
    beatKind: "narration",
    narration: "You land hard on the far side.",
    party: [MARA],
  });
  await act(async () =>
    decision.resolve(
      response({
        frame: narration,
        beats: [stakesBeat(), outcomeBeat(3, 2, "You clear it."), narration],
        requestId: "decision",
      })
    )
  );

  await expectBeat("You land hard on the far side.");
  expect(rollStrip("You clear it.")).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(window.sessionStorage.getItem("mythxengine:frame-draft:session-a")).toBeNull();
});

it("keeps a Roll that pauses on push out of history until the push commits it", async () => {
  let turns = 0;
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    ++turns === 1 ? stakesPausedTurn() : response({ frame: frame(4, { party: [MARA] }) })
  );
  const pushBeat = outcomeBeat(3, 1, "The rope frays.", { awaiting: pushOffer });
  let decisions = 0;
  const answer = vi.fn((_body: Record<string, unknown>) =>
    ++decisions === 1
      ? response({ frame: pushBeat, beats: [stakesBeat(), pushBeat], requestId: "decision" })
      : resumedTurn()
  );
  mockServer(frame(2, { party: [MARA] }), submit, undefined, answer);
  render(<FramePlayPage />);
  await playStakesTurn();

  fireEvent.click(screen.getByRole("button", { name: "Roll" }));
  await screen.findByRole("region", { name: "Push yourself?" });
  expect(answer.mock.calls[0][0]).toMatchObject({ decisionId: "decision-stakes", choice: "roll" });

  fireEvent.click(await screen.findByRole("button", { name: "Accept" }));
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
  expect(answer.mock.calls[1][0]).toMatchObject({ decisionId: "decision-push", choice: "accept" });
  await expectBeat("You haul yourself over the ledge.");

  // Play on so turn 3 becomes a past turn the pager can reach.
  const input = await screen.findByRole("textbox");
  await waitFor(() => expect(input).toBeEnabled());
  fireEvent.change(input, { target: { value: "Keep going" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await expectLatestTurn(4);

  // Turn 3 is in the log once, as the committed turn: the push-paused beat
  // never landed in history as a second turn-3 entry.
  expect(document.querySelectorAll('section[data-turn="3"]')).toHaveLength(1);
  expect(
    [...document.querySelectorAll("section[data-turn]")].map((s) => s.getAttribute("data-turn"))
  ).toEqual(["2", "3", "4"]);
  await expectBeat("You haul yourself over the ledge.");
});

it("reopens the stakes panel with the error when the Roll answer fails", async () => {
  const answer = vi.fn((_body: Record<string, unknown>) => response({ error: "Try again" }, 503));
  mockServer(frame(2, { party: [MARA] }), () => stakesPausedTurn(), undefined, answer);
  render(<FramePlayPage />);
  await playStakesTurn();

  fireEvent.click(screen.getByRole("button", { name: "Roll" }));

  expect(await screen.findByRole("region", { name: "Leap the gap" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Roll" })).toBeEnabled();
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

it("Rethink restores the draft with focus, commits nothing, and keeps the pre-pause turn", async () => {
  const before = frame(2, { party: [MARA], narration: "The gap yawns." });
  let turns = 0;
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Response>(() =>
    ++turns === 1 ? stakesPausedTurn() : response({ frame: frame(3) })
  );
  const answer = vi.fn((_body: Record<string, unknown>) =>
    response({ rethink: true, frame: before, requestId: "decision" })
  );
  mockServer(before, submit, undefined, answer);
  render(<FramePlayPage />);
  await playStakesTurn("Leap the gap blindly");

  fireEvent.click(screen.getByRole("button", { name: "Rethink" }));
  expect(answer).toHaveBeenCalledTimes(1);
  expect(answer.mock.calls[0][0]).toEqual({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    decisionId: "decision-stakes",
    choice: "rethink",
  });

  // The input stayed (disabled) through the pause; Rethink hands it back.
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  const input = screen.getByRole("textbox");
  expect(screen.queryByRole("region", { name: "Leap the gap" })).not.toBeInTheDocument();
  expect(input).toHaveValue("Leap the gap blindly");
  await waitFor(() => expect(input).toHaveFocus());
  // The stakes beat is dropped: the frame is the pre-turn one again.
  expect(surface.frames?.some((f) => f.beatKind === "stakes")).toBe(false);
  expect(await screen.findByText("The gap yawns.")).toBeInTheDocument();

  fireEvent.change(input, { target: { value: "Find a plank" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(submit.mock.calls[1][0]).toMatchObject({ text: "Find a plank", expectedTurn: 2 });
});

it("reopens the stakes panel on reload while a stakes pause is open", async () => {
  const submit = vi.fn(() => response({}));
  const answer = vi.fn((_body: Record<string, unknown>) =>
    response({ rethink: true, frame: frame(2, { party: [MARA] }), requestId: "decision" })
  );
  mockServer(
    Promise.resolve(
      response({
        frame: frame(2, { party: [MARA] }),
        pending: { requestId: "turn", awaiting: stakesOffer, beats: [stakesBeat()] },
      })
    ),
    submit,
    undefined,
    answer
  );
  window.sessionStorage.setItem("mythxengine:frame-draft:session-a", "Leap the gap");
  render(<FramePlayPage />);

  expect(await screen.findByRole("region", { name: "Leap the gap" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Roll" })).toBeInTheDocument();
  expectInputHeldForDecision();
  expect(submit).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Rethink" }));
  await waitFor(() => expect(answer).toHaveBeenCalledTimes(1));
  expect(answer.mock.calls[0][0]).toMatchObject({
    decisionId: "decision-stakes",
    choice: "rethink",
  });
  expect(await screen.findByRole("textbox")).toHaveValue("Leap the gap");
});

// ── The log is the history (#1291 M1.4): no turn paging ───────────────

it("hands the log every past frame plus the live frame, oldest first", async () => {
  mockServer(frame(3), () => response({}), response({ frames: [frame(2), frame(1), frame(3)] }));
  render(<FramePlayPage />);
  await waitFor(() =>
    expect(surface.frames?.map((f) => f.id)).toEqual(["frame-1", "frame-2", "frame-3"])
  );
  await expectLatestTurn(3);
});

it("renders no paging controls, and ArrowLeft/ArrowRight do nothing", async () => {
  mockServer(frame(3), () => response({}), response({ frames: [frame(1), frame(2), frame(3)] }));
  render(<FramePlayPage />);
  await waitFor(() =>
    expect(surface.frames?.map((f) => f.id)).toEqual(["frame-1", "frame-2", "frame-3"])
  );
  for (const name of [/◀/, /▶/, /previous turn/i, /next turn/i, /back to live/i]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  expect(screen.queryByText(/VIEWING/i)).toBeNull();

  fireEvent.keyDown(window, { key: "ArrowLeft" });
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  fireEvent.keyDown(window, { key: "ArrowRight" });

  await expectLatestTurn(3);
  expect(screen.queryByText(/VIEWING/i)).toBeNull();
  expect(screen.getByRole("textbox")).toBeInTheDocument();
  expect(surface.frames?.map((f) => f.id)).toEqual(["frame-1", "frame-2", "frame-3"]);
});

it("bumps submitSignal on every submit so the log re-pins to the bottom", async () => {
  const pending = deferred<Response>();
  const submit = vi.fn<(body: Record<string, unknown>, init: RequestInit) => Promise<Response>>(
    () => pending.promise
  );
  mockServer(frame(2), submit);
  render(<FramePlayPage />);
  const input = await screen.findByRole("textbox");
  const before = surface.submitSignal;
  expect(before).toBe(0);

  fireEvent.change(input, { target: { value: "Pick the lock" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  expect(surface.submitSignal).toBe(1);
  expect(surface.pendingPlayerLine).toBe("Pick the lock");

  await act(async () => pending.resolve(response({ frame: frame(3) })));
  await expectLatestTurn(3);
  expect(surface.submitSignal).toBe(1);

  submit.mockImplementation(() => Promise.resolve(response({ frame: frame(4) })));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Slip inside" } });
  fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
  await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  expect(surface.submitSignal).toBe(2);
  await expectLatestTurn(4);
});

it("auto-runs the opening turn as { opening: true }, with no text and no player line", async () => {
  const submit = vi.fn((_body: Record<string, unknown>) =>
    response({ frame: frame(1, { narration: "Fog on the wharf." }) })
  );
  mockServer(frame(0, { narration: "" }), submit);
  render(<FramePlayPage />);

  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  const body = submit.mock.calls[0][0];
  expect(body).toMatchObject({ opening: true, expectedTurn: 0 });
  expect(body).not.toHaveProperty("text");
  expect(surface.pendingPlayerLine ?? null).toBeNull();
});

it("re-reads the live frame, with no retry offer, when another tab already opened the session", async () => {
  const submit = vi.fn((_body: Record<string, unknown>) =>
    response({ error: "The session has already opened.", code: "FRAME_ALREADY_OPENED" }, 409)
  );
  const fetcher = mockServer(frame(0, { narration: "" }), submit);
  render(<FramePlayPage />);

  await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  await waitFor(() =>
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).endsWith("/frame")).length
    ).toBeGreaterThan(1)
  );
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  expect(window.sessionStorage.getItem("mythxengine:frame-pending:session-a")).toBeNull();
});
