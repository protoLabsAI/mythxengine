/**
 * `/new-game?worldId=abc` pre-selects that world and advances past world
 * selection once its lookup resolves — but never overwrites a world the
 * player picked while the lookup was in flight, and never advances a
 * second time (#1029).
 *
 * The step bodies are stubbed; WizardProgress renders the wizard state so
 * the tests can read the step and the selected world. `fetch` is a
 * deferred fake: each request stays pending until the test resolves it.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type {
  ArchetypeSelectionStepProps,
  WizardProgressProps,
  WorldSelectionStepProps,
} from "@/components/solo-wizard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams("worldId=abc"),
  usePathname: () => "/new-game",
}));

vi.mock("@/components/solo-wizard", async () => {
  const actual = await vi.importActual<typeof import("@/components/solo-wizard")>(
    "@/components/solo-wizard"
  );
  return {
    ...actual,
    WizardProgress: ({ state }: WizardProgressProps) => (
      <div data-testid="wizard-progress">
        step:{state.step} world:{state.worldId ?? "none"} name:{state.worldName ?? "none"}
      </div>
    ),
    WorldSelectionStep: ({ onSelect }: WorldSelectionStepProps) => (
      <button type="button" onClick={() => onSelect("ashen-reach", "Ashen Reach")}>
        Pick Ashen Reach
      </button>
    ),
    ArchetypeSelectionStep: ({ worldId }: ArchetypeSelectionStepProps) => (
      <div data-testid="archetype-step">archetypes for {worldId}</div>
    ),
  };
});

interface Pending {
  url: string;
  resolve: (response: Response) => void;
}

let pending: Pending[];

function deferredFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === "string" ? input : input.toString();
  return new Promise<Response>((resolve, reject) => {
    pending.push({ url, resolve });
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("Aborted", "AbortError"))
    );
  });
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

/** Resolve the first pending request for `url`, then let its continuation run. */
async function respond(url: string, body: unknown): Promise<void> {
  const index = pending.findIndex((p) => p.url === url);
  expect(index, `no pending request for ${url}`).toBeGreaterThanOrEqual(0);
  const [request] = pending.splice(index, 1);
  await act(async () => {
    request.resolve(json(body));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

/** Resolve the pre-selection's two lookups: archetypes, then the world list. */
async function resolvePreselect(): Promise<void> {
  await respond("/api/worlds/abc/archetypes", { archetypes: [] });
  await respond("/api/worlds", {
    worlds: [
      { id: "abc", name: "Abc World" },
      { id: "ashen-reach", name: "Ashen Reach" },
    ],
  });
}

function progress(): string {
  return screen.getAllByTestId("wizard-progress")[0].textContent ?? "";
}

async function renderWizard() {
  const { default: NewSoloClient } = await import("../NewSoloClient");
  const { SettingsProviders } = await import("../../SettingsProviders");
  return render(
    <SettingsProviders>
      <NewSoloClient />
    </SettingsProviders>
  );
}

beforeEach(() => {
  pending = [];
  vi.stubGlobal("fetch", vi.fn(deferredFetch));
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
});

describe("NewSoloClient — worldId pre-selection", () => {
  it("pre-selects the world and advances once the lookup resolves", async () => {
    await renderWizard();
    await screen.findAllByRole("button", { name: "Pick Ashen Reach" });
    expect(progress()).toContain("step:1");
    expect(progress()).toContain("world:none");

    await resolvePreselect();

    expect(progress()).toContain("step:2");
    expect(progress()).toContain("world:abc");
    expect(progress()).toContain("name:Abc World");
    expect(screen.getAllByTestId("archetype-step")[0]).toHaveTextContent("archetypes for abc");
  });

  it("keeps the player's world when they pick one before the lookup resolves", async () => {
    await renderWizard();
    const pick = await screen.findAllByRole("button", { name: "Pick Ashen Reach" });
    fireEvent.click(pick[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /next/i })[0]);
    expect(progress()).toContain("step:2");
    expect(progress()).toContain("world:ashen-reach");

    // The pre-selection's lookup was still in flight; let it land now.
    await resolvePreselect();

    expect(progress()).toContain("world:ashen-reach");
    expect(progress()).toContain("name:Ashen Reach");
    expect(progress()).toContain("step:2");
    expect(screen.getAllByTestId("archetype-step")[0]).toHaveTextContent(
      "archetypes for ashen-reach"
    );
  });

  it("drops the pre-selection when the wizard unmounts mid-lookup", async () => {
    const view = await renderWizard();
    await screen.findAllByRole("button", { name: "Pick Ashen Reach" });
    const fetchMock = vi.mocked(fetch);
    const preselectCall = fetchMock.mock.calls.find(
      ([url]) => url === "/api/worlds/abc/archetypes"
    );
    expect(preselectCall?.[1]?.signal?.aborted).toBe(false);

    view.unmount();

    expect(preselectCall?.[1]?.signal?.aborted).toBe(true);
  });
});
