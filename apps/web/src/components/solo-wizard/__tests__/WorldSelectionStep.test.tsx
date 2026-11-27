/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WorldSelectionStep } from "../WorldSelectionStep";

const featureFlags = vi.hoisted(() => ({ worldGen: true }));
vi.mock("@/lib/flags", () => ({ flags: featureFlags }));

const worlds = [
  { id: "b", name: "Birch Forest", genre: "fantasy" },
  { id: "a", name: "Amber Coast", genre: "fantasy" },
];

beforeEach(() => {
  featureFlags.worldGen = true;
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function renderWorlds(data: typeof worlds = [], onSelect = vi.fn()) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ worlds: data }) })
  );
  return render(<WorldSelectionStep selectedWorldId={null} onSelect={onSelect} />);
}

describe("world picker Forge navigation", () => {
  it("offers first-world creation without irrelevant filters for an empty library", async () => {
    renderWorlds();
    expect(await screen.findByRole("heading", { name: "No worlds yet" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Create a world in the Forge" })).toHaveAttribute(
      "href",
      "/generate"
    );
    expect(screen.queryByRole("textbox", { name: "Search worlds" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("appends creation after sorted worlds and preserves selection and the world count", async () => {
    const onSelect = vi.fn();
    renderWorlds(worlds, onSelect);
    const link = await screen.findByRole("link", { name: "Create a world in the Forge" });
    expect(link).toHaveAttribute("href", "/generate");
    expect(
      [...link.parentElement!.children].map(
        (child) => child.querySelector("h3")?.textContent ?? child.getAttribute("aria-label")
      )
    ).toEqual(["Amber Coast", "Birch Forest", "Create a world in the Forge"]);
    expect(screen.getByText("2 worlds")).toBeVisible();
    expect(screen.getByRole("button", { name: "Amber Coast" })).toHaveAttribute("type", "button");
    fireEvent.click(screen.getByRole("button", { name: "Amber Coast" }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("a", "Amber Coast");
  });

  it("keeps clear filters and Forge access when a search has no matches", async () => {
    renderWorlds(worlds);
    await screen.findByRole("button", { name: "Amber Coast" });
    fireEvent.change(screen.getByRole("textbox", { name: "Search worlds" }), {
      target: { value: "missing" },
    });
    expect(screen.getByText("No worlds match your filters")).toBeVisible();
    expect(screen.queryByText("No worlds yet")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a world in the Forge" })).toHaveAttribute(
      "href",
      "/generate"
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: "Amber Coast" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Create a world in the Forge" })).toBeVisible();
  });

  it("does not claim an empty library while loading", () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    render(<WorldSelectionStep selectedWorldId={null} onSelect={vi.fn()} />);
    expect(screen.getByText("Loading...")).toBeVisible();
    expect(screen.queryByText("No worlds yet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("preserves the error/retry state without claiming an empty library", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, statusText: "Unavailable" }));
    render(<WorldSelectionStep selectedWorldId={null} onSelect={vi.fn()} />);
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(retry).toBeVisible();
    expect(retry).toHaveAttribute("type", "button");
    expect(screen.queryByText("No worlds yet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([{ data: [] }, { data: worlds }])(
    "hides Forge access when world generation is disabled ($data.length worlds)",
    async ({ data }) => {
      featureFlags.worldGen = false;
      renderWorlds(data);
      if (data.length) await screen.findByRole("button", { name: "Amber Coast" });
      else await screen.findByText("No worlds are available to play yet.");
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    }
  );
});
