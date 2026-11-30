/**
 * Tests for /generate (the World Forge).
 *
 * Verifies the chrome wires correctly:
 *   - Breadcrumb chain Home → Worlds → Generate with right semantics
 *   - The forge form renders (no isGenerating gate)
 *
 * And that what the player picked is what the server receives: the
 * /api/generate/start and /api/generate/run request BODIES are asserted,
 * not just the pressed state of the controls (#699).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/generate",
}));

// useWorldGenProgress opens a websocket. Stub it to a quiescent state
// so the tests render the idle ("not generating") form, reporting
// "connected" as soon as the page subscribes to a pack — that is what
// releases the page's /api/generate/run call. Shape mirrors the real
// hook's return value (see useEventBus.ts:260) — the page reads
// `progress.phase`, `progress.message`, etc.
vi.mock("@/hooks/useEventBus", () => ({
  useWorldGenProgress: (packId: string) => ({
    progress: {
      phase: "idle",
      message: "",
      progress: 0,
      worldId: null,
      error: null,
    },
    isConnected: packId !== "",
    connectionState: packId ? "connected" : "disconnected",
  }),
}));

beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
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
  // Seed an LLM connection with every tier assigned so `<ConfigSetupGate requires="llm">`
  // lets the page render through to the chrome these tests assert
  // on. The gate keeps the page unmounted until every tier has a
  // model assigned on an enabled connection.
  if (typeof window !== "undefined") {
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
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (typeof window !== "undefined") {
    window.localStorage.removeItem("rpg-mcp-settings");
  }
});

describe("GeneratePageClient — AppShell + AppBar migration", () => {
  it("renders the Home → Worlds → Generate breadcrumb chain with correct semantics", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );

    // Multiple breadcrumb instances (mobile + desktop variants both
    // visible in jsdom) — pick the first.
    const nav = screen.getAllByRole("navigation", { name: /breadcrumb/i })[0];

    const home = within(nav).getByRole("link", { name: /home/i });
    expect(home).toHaveAttribute("href", "/");

    const worlds = within(nav).getByRole("link", { name: /worlds/i });
    expect(worlds).toHaveAttribute("href", "/worlds");

    const current = within(nav).getByText("Generate");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
  });

  it("renders the forge title in the body", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );

    // Title appears in the body — not in the AppBar (which only carries
    // the breadcrumb on this page).
    expect(screen.getAllByText(/Create a New World/i).length).toBeGreaterThan(0);
  });

  it("keeps all style choices and quick ideas available in the compact form", async () => {
    const { default: GeneratePageClient } = await import("../GeneratePageClient");
    const { SettingsProviders } = await import("../../SettingsProviders");
    render(
      <SettingsProviders>
        <GeneratePageClient />
      </SettingsProviders>
    );
    // GameViewport mounts both mobile and desktop chrome; jsdom has no layout.
    const main = within(screen.getAllByRole("main")[0]);
    for (const [label, choice] of [
      ["Lethality", "brutal"],
      ["Magic", "rare"],
      ["Technology", "futuristic"],
      ["Supernatural", "pervasive"],
    ]) {
      const option = within(main.getByRole("group", { name: label })).getByRole("button", {
        name: choice,
      });
      fireEvent.click(option);
      expect(option).toHaveAttribute("aria-pressed", "true");
    }
    const large = main.getByRole("button", { name: "large" });
    fireEvent.click(large);
    expect(large).toHaveAttribute("aria-pressed", "true");
    expect(main.getByText("6 classes, 10 locations, 15 monsters")).toBeVisible();
    // Animation/layout visibility is covered in check-forge-layout.mjs.
    expect(main.getByRole("button", { name: "Post-Apocalypse" })).toBeEnabled();
    expect(main.getByRole("button", { name: "Space Station" })).toBeEnabled();
    expect(main.getByRole("button", { name: /Generate World/ })).toBeDisabled();
    fireEvent.change(main.getByRole("textbox"), { target: { value: "A floating city" } });
    expect(main.getByRole("button", { name: /Generate World/ })).toBeEnabled();
  });
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/**
 * Stub fetch, recording the parsed body of every /api/generate/* request.
 * Anything else (the settings context's server-mirror syncs) gets an inert
 * 200, so no generation or saved-settings write leaves the test.
 */
function mockGenerateApi({
  start = () => json({ packId: "pack-1" }),
  run = () => json({ accepted: true, packId: "pack-1" }, 202),
}: { start?: () => Response; run?: () => Response } = {}) {
  const bodies = {
    start: [] as Record<string, unknown>[],
    run: [] as Record<string, unknown>[],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === "/api/generate/start") {
        bodies.start.push(JSON.parse(String(init.body)));
        return start();
      }
      if (url === "/api/generate/run") {
        bodies.run.push(JSON.parse(String(init.body)));
        return run();
      }
      return json({});
    })
  );
  return bodies;
}

async function renderForge() {
  const { default: GeneratePageClient } = await import("../GeneratePageClient");
  const { SettingsProviders } = await import("../../SettingsProviders");
  render(
    <SettingsProviders>
      <GeneratePageClient />
    </SettingsProviders>
  );
  // GameViewport mounts both mobile and desktop chrome; drive the first.
  return within(screen.getAllByRole("main")[0]);
}

type Forge = Awaited<ReturnType<typeof renderForge>>;

const styleOption = (forge: Forge, row: string, choice: string) =>
  within(forge.getByRole("group", { name: row })).getByRole("button", { name: choice });

function submitSeed(forge: Forge, seed: string) {
  fireEvent.change(forge.getByRole("textbox"), { target: { value: seed } });
  fireEvent.click(forge.getByRole("button", { name: /Generate World/ }));
}

describe("GeneratePageClient — submitted size and style (#699)", () => {
  it("sends the selected size and style to /start, then replays that exact tuple to /run", async () => {
    const requests = mockGenerateApi();
    const forge = await renderForge();

    fireEvent.click(forge.getByRole("button", { name: "large" }));
    fireEvent.click(styleOption(forge, "Technology", "futuristic"));
    fireEvent.click(styleOption(forge, "Lethality", "brutal"));
    submitSeed(forge, "A city among the clouds");

    await waitFor(() => expect(requests.run).toHaveLength(1));
    expect(requests.start).toEqual([
      {
        campaignSeed: "A city among the clouds",
        tier: "large",
        settings: { technologyLevel: "futuristic", lethality: "brutal" },
      },
    ]);
    // /run must hash-match /start for demo installs — same tuple, plus the pack.
    expect(requests.run).toEqual([{ packId: "pack-1", ...requests.start[0] }]);
  });

  it("sends the selected size and style when forging from a quick idea", async () => {
    const requests = mockGenerateApi();
    const forge = await renderForge();

    fireEvent.click(forge.getByRole("button", { name: "small" }));
    fireEvent.click(styleOption(forge, "Magic", "none"));
    fireEvent.click(forge.getByRole("button", { name: "Steampunk" }));

    await waitFor(() => expect(requests.run).toHaveLength(1));
    expect(requests.start).toEqual([
      {
        campaignSeed: "steampunk airship pirates in a world of floating islands",
        tier: "small",
        settings: { magicLevel: "none" },
      },
    ]);
    expect(requests.run).toEqual([{ packId: "pack-1", ...requests.start[0] }]);
  });

  it("omits a style that was picked and then cleared instead of sending it empty", async () => {
    const requests = mockGenerateApi();
    const forge = await renderForge();

    fireEvent.click(forge.getByRole("button", { name: "large" }));
    const futuristic = styleOption(forge, "Technology", "futuristic");
    fireEvent.click(futuristic);
    fireEvent.click(futuristic);
    expect(futuristic).toHaveAttribute("aria-pressed", "false");
    submitSeed(forge, "A city among the clouds");

    await waitFor(() => expect(requests.run).toHaveLength(1));
    // No `settings: { technologyLevel: "" }` — the /start schema rejects that.
    expect(requests.start).toEqual([{ campaignSeed: "A city among the clouds", tier: "large" }]);
    expect(requests.run).toEqual([
      { packId: "pack-1", campaignSeed: "A city among the clouds", tier: "large" },
    ]);
  });

  it("shows a rejected start, then submits the choices changed before retrying", async () => {
    let startCalls = 0;
    const requests = mockGenerateApi({
      start: () =>
        ++startCalls === 1
          ? json({ error: "Fixture generation unavailable. Please try again." }, 503)
          : json({ packId: "pack-1" }),
    });
    const forge = await renderForge();

    fireEvent.click(forge.getByRole("button", { name: "large" }));
    submitSeed(forge, "A city among the clouds");

    const alert = await forge.findByRole("alert");
    expect(alert).toHaveTextContent("Fixture generation unavailable. Please try again.");
    expect(requests.start).toEqual([{ campaignSeed: "A city among the clouds", tier: "large" }]);
    expect(requests.run).toEqual([]);

    fireEvent.click(within(alert).getByRole("button", { name: "Try Again" }));
    fireEvent.click(forge.getByRole("button", { name: "small" }));
    fireEvent.click(styleOption(forge, "Supernatural", "pervasive"));
    submitSeed(forge, "A city among the clouds");

    await waitFor(() => expect(requests.run).toHaveLength(1));
    expect(requests.start[1]).toEqual({
      campaignSeed: "A city among the clouds",
      tier: "small",
      settings: { supernaturalPresence: "pervasive" },
    });
    expect(requests.run).toEqual([{ packId: "pack-1", ...requests.start[1] }]);
  });

  it("shows a rejected run and returns to the form with the choices intact", async () => {
    const requests = mockGenerateApi({
      run: () => json({ error: "Generation backend unavailable." }, 503),
    });
    const forge = await renderForge();

    fireEvent.click(forge.getByRole("button", { name: "large" }));
    fireEvent.click(styleOption(forge, "Lethality", "low"));
    submitSeed(forge, "A city among the clouds");

    expect(await forge.findByRole("alert")).toHaveTextContent("Generation backend unavailable.");
    expect(requests.start).toEqual([
      { campaignSeed: "A city among the clouds", tier: "large", settings: { lethality: "low" } },
    ]);
    expect(requests.run).toEqual([{ packId: "pack-1", ...requests.start[0] }]);
    expect(forge.getByRole("button", { name: "large" })).toHaveAttribute("aria-pressed", "true");
    expect(styleOption(forge, "Lethality", "low")).toHaveAttribute("aria-pressed", "true");
  });
});
