/**
 * "Start Adventure" end to end through the wizard: the page must reach
 * play only when every required setup operation is confirmed, surface a
 * failure with the player's choices intact, retry without creating
 * anything twice, stay locked from success until play replaces it, and
 * stop — without redirecting — when the player leaves mid-setup.
 *
 * The step bodies are stubbed to plain controls; everything from the
 * submit handler down is real. `fetch` is an in-memory fake of the
 * session routes (same 404/409 contracts as the handlers) that records
 * every request, so these tests assert on the payloads actually sent.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  ArchetypeSelectionStepProps,
  CharacterNameStepProps,
  PartyConfigStepProps,
  WorldSelectionStepProps,
} from "@/components/solo-wizard";
import { sessionPlayHref } from "@/lib/flags";
import { FakeSetupServer } from "@/components/solo-wizard/__tests__/helpers/fake-setup-server";

const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/new-game",
}));

vi.mock("@/components/solo-wizard", async () => {
  const actual = await vi.importActual<typeof import("@/components/solo-wizard")>(
    "@/components/solo-wizard"
  );
  return {
    ...actual,
    WizardProgress: () => <div data-testid="wizard-progress" />,
    WorldSelectionStep: ({ onSelect }: WorldSelectionStepProps) => (
      <button type="button" onClick={() => onSelect("ashen-reach", "Ashen Reach")}>
        Pick Ashen Reach
      </button>
    ),
    ArchetypeSelectionStep: ({ onSelect }: ArchetypeSelectionStepProps) => (
      <button type="button" onClick={() => onSelect("archetype:void-witch", "Void Witch")}>
        Pick Void Witch
      </button>
    ),
    CharacterNameStep: ({ characterName, onNameChange }: CharacterNameStepProps) => (
      <input
        aria-label="Character name"
        value={characterName}
        onChange={(e) => onNameChange(e.target.value)}
      />
    ),
    PartyConfigStep: ({
      partyEnabled,
      partyMembers,
      onToggleParty,
      onAddMember,
      onSetMemberName,
    }: PartyConfigStepProps) => (
      <div data-testid="party-step">
        <button type="button" onClick={() => onToggleParty(!partyEnabled)}>
          Toggle party
        </button>
        <button type="button" onClick={() => onAddMember("archetype:warden", "Warden")}>
          Add Warden
        </button>
        <button type="button" onClick={() => onAddMember("archetype:scout", "Scout")}>
          Add Scout
        </button>
        {partyMembers.map((m) => (
          <input
            key={m.archetypeId}
            aria-label={`${m.archetypeName} name`}
            value={m.customName ?? ""}
            onChange={(e) => onSetMemberName(m.archetypeId, e.target.value)}
          />
        ))}
      </div>
    ),
  };
});

let server: FakeSetupServer;

beforeEach(() => {
  server = new FakeSetupServer();
  vi.stubGlobal("fetch", server.fetch);
  vi.spyOn(console, "error").mockImplementation(() => {});
  nav.push.mockReset();
  // Seed an LLM connection with every tier assigned so `<ConfigSetupGate requires="llm">` renders
  // the wizard (see NewSoloClient.test.tsx).
  window.localStorage.setItem(
    "rpg-mcp-settings",
    JSON.stringify({
      llm: {
        connections: [
          {
            id: "test",
            name: "Test",
            kind: "openai-compatible",
            baseUrl: "http://localhost",
            apiKey: "test",
            availableModels: ["test-model"],
            enabled: true,
          },
        ],
        assignment: {
          tiers: {
            fast: { connectionId: "test", modelId: "test-model" },
            smart: { connectionId: "test", modelId: "test-model" },
            creative: { connectionId: "test", modelId: "test-model" },
          },
          roles: {},
        },
      },
    })
  );
  if (!window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.removeItem("rpg-mcp-settings");
  window.sessionStorage.clear();
});

// GameViewport renders the page twice — one copy per breakpoint, the
// other hidden by CSS jsdom doesn't apply. Both copies share the same
// component state, so the first match is as good as any.
function button(name: string | RegExp): HTMLElement {
  return screen.getAllByRole("button", { name })[0];
}

async function findButton(name: string | RegExp): Promise<HTMLElement> {
  return (await screen.findAllByRole("button", { name }))[0];
}

function field(label: string): HTMLElement {
  return screen.getAllByLabelText(label)[0];
}

/** Walk the wizard to the party step with the given choices. */
async function reachPartyStep({
  name = "Aria",
  companions = [] as Array<{ add: "Warden" | "Scout"; name?: string }>,
} = {}) {
  const { default: NewSoloClient } = await import("../NewSoloClient");
  const { SettingsProviders } = await import("../../SettingsProviders");
  const view = render(
    <SettingsProviders>
      <NewSoloClient />
    </SettingsProviders>
  );

  fireEvent.click(await findButton("Pick Ashen Reach"));
  fireEvent.click(button(/next/i));
  fireEvent.click(await findButton("Pick Void Witch"));
  fireEvent.click(button(/next/i));
  fireEvent.change((await screen.findAllByLabelText("Character name"))[0], {
    target: { value: name },
  });
  fireEvent.click(button(/next/i));
  await screen.findAllByTestId("party-step");

  if (companions.length > 0) {
    fireEvent.click(button("Toggle party"));
    for (const companion of companions) {
      fireEvent.click(button(`Add ${companion.add}`));
      if (companion.name) {
        fireEvent.change(field(`${companion.add} name`), { target: { value: companion.name } });
      }
    }
  }
  return view;
}

async function findFailure(): Promise<HTMLElement> {
  return (await screen.findAllByRole("alert"))[0];
}

/** Let pending renders, effects and any stray request continuation run. */
async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function stored() {
  return [...server.sessions.values()].map((s) => ({
    worldPackId: s.worldPackId,
    name: s.name,
    characters: [...s.characters.values()].map((c) => ({
      name: c.name,
      archetypeId: c.archetypeId,
      isPlayer: c.isPlayer,
    })),
  }));
}

describe("NewSoloClient — setup failures", () => {
  it("stays in the wizard when the host token fails, and shows why", async () => {
    server.failNext("token", { kind: "status", status: 500, body: { error: "db exploded" } });
    await reachPartyStep();

    fireEvent.click(button(/start adventure/i));
    const alert = await findFailure();

    expect(
      within(alert).getByText("Couldn't link this browser to the new game")
    ).toBeInTheDocument();
    // Fixed copy only: the server's error text never reaches the player.
    expect(alert).not.toHaveTextContent("db exploded");
    expect(alert).toHaveTextContent("token · server · HTTP 500");
    expect(nav.push).not.toHaveBeenCalled();

    // What was actually submitted.
    const [session, character, token] = server.setupRequests();
    expect(session.body).toEqual({
      sessionId: expect.any(String),
      name: "Aria's Adventure",
      worldPackId: "ashen-reach",
      setupCharacters: expect.any(Array),
    });
    expect(character.path).toBe(`/api/sessions/${session.body?.sessionId}/characters`);
    expect(character.body).toEqual({
      characterId: expect.any(String),
      name: "Aria",
      archetypeId: "archetype:void-witch",
      isPlayer: true,
    });
    expect(token.path).toBe(`/api/sessions/${session.body?.sessionId}/token`);
    expect(token.body).toEqual({ playerId: character.body?.characterId });

    // Choices kept: still on the party step, button ready for another go.
    expect(screen.getAllByTestId("party-step")[0]).toBeInTheDocument();
    expect(button(/start adventure/i)).toBeEnabled();
  });

  it("refuses a character reply that doesn't confirm the character, and never mints a token", async () => {
    server.failNext("character", { kind: "malformed", body: { ok: true } });
    await reachPartyStep();

    fireEvent.click(button(/start adventure/i));
    const alert = await findFailure();

    expect(within(alert).getByText("Couldn't create your character")).toBeInTheDocument();
    expect(alert).toHaveTextContent("character · malformed · HTTP 200");
    expect(server.requestsFor("token")).toHaveLength(0);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("stops at a failed companion instead of starting without them", async () => {
    server.failNext("companion", { kind: "status", status: 500 }, { name: "Brakka" });
    await reachPartyStep({ companions: [{ add: "Warden", name: "Brakka" }] });

    fireEvent.click(button(/start adventure/i));
    const alert = await findFailure();

    expect(within(alert).getByText("Couldn't add Brakka to your party")).toBeInTheDocument();
    expect(alert).toHaveTextContent("Or leave Brakka out of your party.");
    expect(alert).toHaveTextContent("Setup progress saved: the game session, your character.");
    expect(server.requestsFor("companion")[0].body).toEqual({
      characterId: expect.any(String),
      name: "Brakka",
      archetypeId: "archetype:warden",
      isPlayer: false,
      playstyle: "tactical",
    });
    expect(server.requestsFor("token")).toHaveLength(0);
    expect(nav.push).not.toHaveBeenCalled();
    expect(field("Warden name")).toHaveValue("Brakka");
  });

  it("resumes after partial success without creating anything twice", async () => {
    server.failNext("companion", { kind: "status", status: 503 }, { name: "Lysa" });
    await reachPartyStep({
      companions: [
        { add: "Warden", name: "Brakka" },
        { add: "Scout", name: "Lysa" },
      ],
    });

    fireEvent.click(button(/start adventure/i));
    await findFailure();
    const firstLysa = server.requestsFor("companion")[1];
    const sentBeforeRetry = server.setupRequests().length;

    fireEvent.click(button("Try again"));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    const sessionId = server.setupRequests()[0].body?.sessionId as string;
    expect(nav.push).toHaveBeenCalledWith(sessionPlayHref(sessionId));

    // Only what was missing went out, replaying the same character id.
    const retried = server.setupRequests().slice(sentBeforeRetry);
    expect(retried.map((r) => r.path)).toEqual([
      `/api/sessions/${sessionId}/characters`,
      `/api/sessions/${sessionId}/token`,
    ]);
    expect(retried[0].body).toEqual(firstLysa.body);

    expect(server.requestsFor("session")).toHaveLength(1);
    expect(stored()).toEqual([
      {
        worldPackId: "ashen-reach",
        name: "Aria's Adventure",
        characters: [
          { name: "Aria", archetypeId: "archetype:void-witch", isPlayer: true },
          { name: "Brakka", archetypeId: "archetype:warden", isPlayer: false },
          { name: "Lysa", archetypeId: "archetype:scout", isPlayer: false },
        ],
      },
    ]);
  });

  it("keeps the attempt when the notice is dismissed: Start Adventure resumes it", async () => {
    server.failNext("token", { kind: "network" });
    await reachPartyStep();

    fireEvent.click(button(/start adventure/i));
    await findFailure();
    fireEvent.click(button("Dismiss error"));
    expect(screen.queryAllByRole("alert")).toHaveLength(0);

    fireEvent.click(button(/start adventure/i));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    expect(server.requestsFor("session")).toHaveLength(1);
    expect(server.requestsFor("character")).toHaveLength(1);
    expect(server.requestsFor("token")).toHaveLength(2);
    expect(server.requests.filter((r) => r.method === "DELETE")).toHaveLength(0);
  });

  it("adopts a character whose response was lost rather than creating a second one", async () => {
    server.failNext("character", { kind: "lost-response" });
    await reachPartyStep();

    fireEvent.click(button(/start adventure/i));
    const alert = await findFailure();
    expect(alert).toHaveTextContent("character · network · no answer");

    fireEvent.click(button("Try again"));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    const [first, second] = server.requestsFor("character");
    expect(second.body).toEqual(first.body);
    expect(stored()[0].characters).toHaveLength(1);
    expect(server.requestsFor("token")[0].body).toEqual({ playerId: first.body?.characterId });
  });

  it("replays generated names on retry instead of rolling new ones", async () => {
    server.nameSuggestions = ["Vesna"];
    server.failNext("session", { kind: "status", status: 500 });
    await reachPartyStep({ name: "" });

    fireEvent.click(button(/start adventure/i));
    await findFailure();
    const firstSession = server.requestsFor("session")[0];
    expect(firstSession.body).toMatchObject({ name: "Vesna's Adventure" });

    fireEvent.click(button("Try again"));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    const suggestions = server.requests.filter((r) => r.path.endsWith("/name-suggestions"));
    expect(suggestions).toHaveLength(1);
    const [, retriedSession] = server.requestsFor("session");
    expect(retriedSession.body).toEqual(firstSession.body);
    expect(stored()[0].characters[0].name).toBe("Vesna");
  });

  it("discards the unfinished game and starts fresh when the choices change", async () => {
    server.failNext("companion", { kind: "status", status: 500 });
    await reachPartyStep({ companions: [{ add: "Warden", name: "Brakka" }] });

    fireEvent.click(button(/start adventure/i));
    await findFailure();
    const abandonedId = server.requestsFor("session")[0].body?.sessionId as string;

    fireEvent.change(field("Warden name"), { target: { value: "Brakka Stone" } });
    fireEvent.click(button(/start adventure/i));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    const deletes = server.requests.filter((r) => r.method === "DELETE");
    expect(deletes.map((r) => r.path)).toEqual([`/api/sessions/${abandonedId}/setup`]);
    const freshId = server.requestsFor("session")[1].body?.sessionId as string;
    expect(freshId).not.toBe(abandonedId);
    expect(nav.push).toHaveBeenCalledWith(sessionPlayHref(freshId));
    expect(stored()).toEqual([
      {
        worldPackId: "ashen-reach",
        name: "Aria's Adventure",
        characters: [
          { name: "Aria", archetypeId: "archetype:void-witch", isPlayer: true },
          { name: "Brakka Stone", archetypeId: "archetype:warden", isPlayer: false },
        ],
      },
    ]);
  });

  it("stops, discards and never redirects when the player leaves mid-setup", async () => {
    server.failNext("character", { kind: "hang" });
    const view = await reachPartyStep({ companions: [{ add: "Warden", name: "Brakka" }] });

    fireEvent.click(button(/start adventure/i));
    await waitFor(() => expect(server.requestsFor("character")).toHaveLength(1));
    const sessionId = server.requestsFor("session")[0].body?.sessionId as string;
    const inFlight = server.requestsFor("character")[0];

    view.unmount();

    await waitFor(() =>
      expect(server.requests.filter((r) => r.method === "DELETE")).toEqual([
        expect.objectContaining({ path: `/api/sessions/${sessionId}/setup`, keepalive: true }),
      ])
    );
    expect(inFlight.signal?.aborted).toBe(true);
    // Give any stray continuation a chance to run.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.requestsFor("companion")).toHaveLength(0);
    expect(server.requestsFor("token")).toHaveLength(0);
    expect(nav.push).not.toHaveBeenCalled();
    expect(server.sessions.size).toBe(0);
  });

  it("sends one game's worth of requests however fast Start Adventure is pressed", async () => {
    await reachPartyStep();

    // Both clicks land before React re-renders the button as disabled.
    const start = button(/start adventure/i);
    act(() => {
      start.click();
      start.click();
    });
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));

    expect(server.requestsFor("session")).toHaveLength(1);
    expect(server.requestsFor("character")).toHaveLength(1);
    expect(server.sessions.size).toBe(1);
  });

  it("stays locked from success until play replaces it, so a late press builds nothing", async () => {
    const view = await reachPartyStep({ companions: [{ add: "Warden", name: "Brakka" }] });

    fireEvent.click(button(/start adventure/i));
    await waitFor(() => expect(nav.push).toHaveBeenCalledTimes(1));
    const sessionId = server.requestsFor("session")[0].body?.sessionId as string;
    const sentBeforeLatePress = server.requests.length;

    // The mocked router never leaves, so the wizard stays mounted — as it
    // does while the next page loads (and while Next dev compiles
    // /frame/[id] on its first visit). A press now must not start a game.
    await settle();
    const start = button(/^start/i);
    fireEvent.click(start);
    await settle();

    expect(server.requests).toHaveLength(sentBeforeLatePress);
    expect(server.sessions.size).toBe(1);
    expect(nav.push).toHaveBeenCalledTimes(1);
    expect(start).toBeDisabled();
    expect(start).toHaveTextContent("Starting...");
    expect(button("Back")).toBeDisabled();

    // Play replacing the wizard doesn't discard the game it just built.
    view.unmount();
    await settle();
    expect(server.requests.filter((r) => r.method === "DELETE")).toHaveLength(0);
    expect([...server.sessions.keys()]).toEqual([sessionId]);
    expect(stored()[0].characters).toHaveLength(2);
  });
});

it("does not navigate when unmount races the final successful token JSON", async () => {
  const view = await reachPartyStep();
  const real = server.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await real(input, init);
    if (String(input).endsWith("/token")) {
      const json = response.json.bind(response);
      response.json = async () => {
        const body = await json();
        view.unmount();
        return body;
      };
    }
    return response;
  });
  fireEvent.click(button(/start adventure/i));
  await waitFor(() => expect(server.requestsFor("token")).toHaveLength(1));
  await settle();
  expect(nav.push).not.toHaveBeenCalled();
  expect(server.sessions.size).toBe(1); // committed completion survives late cleanup
});
