/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { JoinerCharacterSelect } from "../JoinerCharacterSelect";

const ARCHETYPES = [
  { id: "warden", name: "Warden" },
  { id: "rogue", name: "Rogue" },
];

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

const fetchMock = vi.fn<typeof fetch>();
let createBody: unknown;
let tokenResponses: Response[];

beforeEach(() => {
  fetchMock.mockReset();
  createBody = { characterId: "char-1" };
  tokenResponses = [];
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/archetypes")) return jsonResponse({ archetypes: ARCHETYPES });
    if (url.endsWith("/characters")) return jsonResponse(createBody);
    if (url.endsWith("/token")) return tokenResponses.shift() ?? jsonResponse({ ok: true });
    return jsonResponse({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function posts(suffix: string): RequestInit[] {
  return fetchMock.mock.calls
    .filter(([input, init]) => init?.method === "POST" && String(input).endsWith(suffix))
    .map(([, init]) => init as RequestInit);
}

function tokenCharacterIds(): string[] {
  return posts("/token").map((init) => {
    const body: { characterId: string } = JSON.parse(String(init.body));
    return body.characterId;
  });
}

async function renderAndPick(onComplete: () => void, archetype = "Warden") {
  render(
    <JoinerCharacterSelect
      sessionId="s1"
      worldPackId="w1"
      playerId="p1"
      existingCharacterIds={[]}
      onComplete={onComplete}
    />
  );
  fireEvent.click(await screen.findByText(archetype));
}

function join() {
  fireEvent.click(screen.getByRole("button", { name: "Join Adventure" }));
}

describe("JoinerCharacterSelect retry (#1030)", () => {
  it("a failed link is retried with the same character, without a second create", async () => {
    tokenResponses = [jsonResponse({ error: "link failed" }, false)];
    const onComplete = vi.fn();
    await renderAndPick(onComplete);

    join();
    expect(await screen.findByText(/link failed/)).toBeInTheDocument();
    expect(posts("/characters")).toHaveLength(1);
    expect(tokenCharacterIds()).toEqual(["char-1"]);
    expect(onComplete).not.toHaveBeenCalled();

    join();
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(posts("/characters")).toHaveLength(1);
    expect(tokenCharacterIds()).toEqual(["char-1", "char-1"]);
  });

  it("changing the selection after a failed link creates a new character", async () => {
    tokenResponses = [jsonResponse({ error: "link failed" }, false)];
    const onComplete = vi.fn();
    await renderAndPick(onComplete);

    join();
    expect(await screen.findByText(/link failed/)).toBeInTheDocument();

    createBody = { characterId: "char-2" };
    fireEvent.click(screen.getByText("Rogue"));
    join();
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(posts("/characters")).toHaveLength(2);
    expect(tokenCharacterIds()).toEqual(["char-1", "char-2"]);
  });

  it("a malformed create response shows an error and sends no link request", async () => {
    createBody = { id: "char-1" };
    const onComplete = vi.fn();
    await renderAndPick(onComplete);

    join();
    expect(await screen.findByText(/No characterId returned/)).toBeInTheDocument();
    expect(posts("/characters")).toHaveLength(1);
    expect(posts("/token")).toHaveLength(0);
    expect(onComplete).not.toHaveBeenCalled();
  });
});
