/**
 * LobbyClient — ready states survive a refetch; ready / remove-AI failures
 * surface an error instead of rejecting unhandled (#1028).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { act, render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { BusEvent } from "@/server/eventBus/types";
import type { SessionIdentityState } from "@/hooks/use-session-identity";

const SESSION_ID = "sess-1";

vi.mock("next/navigation", () => ({
  useParams: () => ({ sessionId: SESSION_ID }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  notFound: () => {
    throw new Error("notFound");
  },
}));

const identityRef: { current: SessionIdentityState } = { current: "loading" };
vi.mock("@/hooks", () => ({
  useSessionIdentity: () => identityRef.current,
}));

type Handler = (event: BusEvent) => void;
const handlers = new Map<string, Set<Handler>>();
vi.mock("@/contexts/EventBusContext", () => ({
  EventBusProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useEventBusContext: () => ({
    subscribe: (channel: string, handler: Handler) => {
      const set = handlers.get(channel) ?? new Set<Handler>();
      set.add(handler);
      handlers.set(channel, set);
      return () => set.delete(handler);
    },
  }),
}));

vi.mock("@/components/layouts", () => ({
  GameViewport: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ScreenFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/multiplayer/CharacterSelect", () => ({ CharacterSelect: () => null }));
vi.mock("@/components/multiplayer/AddAICompanion", () => ({ AddAICompanion: () => null }));

function emit(type: string, payload: unknown) {
  const channel = `session:${SESSION_ID}:state`;
  const event = { type, channel, payload } as unknown as BusEvent;
  act(() => {
    for (const h of handlers.get(channel) ?? []) h(event);
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface TestPlayer {
  id: string;
  name: string;
  role: string;
  controlType: "human" | "ai";
  characterId?: string;
}

const host: TestPlayer = { id: "p1", name: "Host", role: "pc", controlType: "human", characterId: "c1" };
const guest: TestPlayer = { id: "p2", name: "Guest", role: "pc", controlType: "human", characterId: "c2" };
const bot: TestPlayer = { id: "ai1", name: "Bot", role: "pc", controlType: "ai", characterId: "c3" };

/** Routes GET lobby reads to `players`; POSTs go to `onPost`. */
function stubFetch(
  getPlayers: () => TestPlayer[],
  onPost: (url: string) => Promise<Response> = async () => json({ ok: true })
) {
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") return onPost(url);
    if (url.endsWith("/switch-control")) return json({ players: getPlayers(), joinCode: "ABCD" });
    return json({ session: { id: SESSION_ID, name: "Test Session" } });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);

beforeEach(() => {
  handlers.clear();
  unhandled.length = 0;
  process.on("unhandledRejection", onUnhandled);
});

afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderLobby() {
  const { default: LobbyClient } = await import("../LobbyClient");
  render(<LobbyClient />);
  await screen.findByText("Test Session");
}

describe("LobbyClient — ready states across refetch", () => {
  it("a PLAYER_UPDATED refetch keeps a player marked ready by PLAYER_READY", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    const fetcher = stubFetch(() => [host, guest]);
    await renderLobby();

    const start = screen.getByRole("button", { name: /start adventure/i });
    expect(start).toBeDisabled();

    emit("PLAYER_READY", { playerId: "p2", ready: true });
    expect(start).toBeEnabled();

    const callsBefore = fetcher.mock.calls.length;
    emit("PLAYER_UPDATED", {});
    await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(callsBefore + 1));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /start adventure/i })).toBeEnabled()
    );
  });

  it("drops ready entries for players no longer in the list", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    let players = [host, guest];
    stubFetch(() => players);
    await renderLobby();

    emit("PLAYER_READY", { playerId: "p2", ready: true });
    players = [host];
    emit("PLAYER_UPDATED", {});
    await waitFor(() => expect(screen.queryByText("Guest")).not.toBeInTheDocument());

    // The guest rejoins with the same id — their stale ready flag is gone.
    players = [host, guest];
    emit("PLAYER_UPDATED", {});
    await screen.findByText("Guest");
    expect(screen.getByRole("button", { name: /start adventure/i })).toBeDisabled();
  });
});

describe("LobbyClient — handler failures", () => {
  it("a rejected fetch in handleReady shows an error and raises no unhandled rejection", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p2", isHost: false, role: "pc" };
    stubFetch(
      () => [host, guest],
      async () => {
        throw new TypeError("Failed to fetch");
      }
    );
    await renderLobby();

    fireEvent.click(screen.getByRole("button", { name: /ready up/i }));
    expect(await screen.findByText("Network error")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  });

  it("a non-ok response in handleRemoveAI shows an error and raises no unhandled rejection", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    const fetcher = stubFetch(
      () => [host, bot],
      async () => json({ error: "Can only remove AI players" }, 400)
    );
    await renderLobby();

    const callsBefore = fetcher.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /remove bot/i }));
    expect(await screen.findByText("Can only remove AI players")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
    // Only the failed POST — no lobby refetch after a failed removal.
    expect(fetcher.mock.calls.length).toBe(callsBefore + 1);
  });

  it("a non-ok response in handleStart shows the server's error string", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    stubFetch(
      () => [host, guest],
      async () => json({ error: "Session already started" }, 409)
    );
    await renderLobby();

    emit("PLAYER_READY", { playerId: "p2", ready: true });
    const start = screen.getByRole("button", { name: /start adventure/i });
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(await screen.findByText("Session already started")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(unhandled).toEqual([]);
  });

  it("a non-ok response without a JSON body falls back to a generic message", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p2", isHost: false, role: "pc" };
    stubFetch(
      () => [host, guest],
      async () => new Response("boom", { status: 500 })
    );
    await renderLobby();

    fireEvent.click(screen.getByRole("button", { name: /ready up/i }));
    expect(await screen.findByText("Failed to update ready state")).toBeInTheDocument();
  });
});

describe("LobbyClient — fetchLobby resilience (#1120)", () => {
  it("a rejected session-metadata fetch still renders the players and join code", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/switch-control")) {
          return json({ players: [host, guest], joinCode: "WXYZ" });
        }
        throw new TypeError("Failed to fetch");
      })
    );
    const { default: LobbyClient } = await import("../LobbyClient");
    render(<LobbyClient />);

    expect(await screen.findByText("Guest")).toBeInTheDocument();
    expect(screen.getByText("Host")).toBeInTheDocument();
    expect(screen.getByText("WXYZ")).toBeInTheDocument();
    expect(screen.getByText("Game Session")).toBeInTheDocument();
  });

  it("a failed metadata refetch keeps the previous session name", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    let players = [host];
    let metaFails = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/switch-control")) return json({ players, joinCode: "ABCD" });
        if (metaFails) throw new TypeError("Failed to fetch");
        return json({ session: { id: SESSION_ID, name: "Test Session" } });
      })
    );
    await renderLobby();

    players = [host, guest];
    metaFails = true;
    emit("PLAYER_UPDATED", {});
    expect(await screen.findByText("Guest")).toBeInTheDocument();
    expect(screen.getByText("Test Session")).toBeInTheDocument();
  });

  it("a slower earlier refetch does not overwrite a newer player list", async () => {
    identityRef.current = { sessionId: SESSION_ID, playerId: "p1", isHost: true, role: "pc" };
    // Each switch-control read after the first waits on its own gate.
    const gates: Array<{ players: TestPlayer[]; release: () => void }> = [];
    let initial = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/switch-control")) {
          if (initial) {
            initial = false;
            return json({ players: [host], joinCode: "ABCD" });
          }
          const players = gates.length === 0 ? [host, bot] : [host, guest];
          await new Promise<void>((resolve) => gates.push({ players, release: resolve }));
          return json({ players, joinCode: "ABCD" });
        }
        return json({ session: { id: SESSION_ID, name: "Test Session" } });
      })
    );
    await renderLobby();

    emit("PLAYER_UPDATED", {}); // older call → [host, bot]
    emit("PLAYER_UPDATED", {}); // newer call → [host, guest]
    await waitFor(() => expect(gates).toHaveLength(2));

    // The newer call resolves first, then the older one.
    await act(async () => {
      gates[1].release();
    });
    expect(await screen.findByText("Guest")).toBeInTheDocument();
    await act(async () => {
      gates[0].release();
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.getByText("Guest")).toBeInTheDocument();
    expect(screen.queryByText("Bot")).not.toBeInTheDocument();
  });
});
