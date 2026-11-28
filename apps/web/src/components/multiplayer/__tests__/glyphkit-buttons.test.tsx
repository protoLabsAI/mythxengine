/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AddAICompanion } from "../AddAICompanion";
import { CharacterSelect } from "../CharacterSelect";
import { JoinerCharacterSelect } from "../JoinerCharacterSelect";

/** #998: these files use GlyphKit `Button` (or a native button), never PixelButton. */
const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATED = [
  "multiplayer/AddAICompanion.tsx",
  "multiplayer/CharacterSelect.tsx",
  "multiplayer/JoinerCharacterSelect.tsx",
  "layouts/AppBar.tsx",
];

const ARCHETYPES = [{ id: "warden", name: "Warden", tagline: "Holds the line" }];

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/archetypes")) return jsonResponse({ archetypes: ARCHETYPES });
    if (url.endsWith("/characters")) return jsonResponse({ characterId: "char-1" });
    return jsonResponse({});
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function postedUrls(): string[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([input]) => String(input));
}

describe("multiplayer + app-shell buttons (#998)", () => {
  it.each(MIGRATED)("%s does not import PixelButton", (file) => {
    const source = readFileSync(resolve(componentsDir, file), "utf8");
    expect(source).not.toMatch(/import\s[^;]*\bPixelButton\b[^;]*from\s/);
    expect(source).not.toMatch(/@mythxengine\/glyphkit\/motion/);
  });

  it("CharacterSelect join is a non-submitting button, disabled until a class is picked", async () => {
    const onComplete = vi.fn();
    render(<CharacterSelect sessionId="s1" worldPackId="w1" onComplete={onComplete} />);
    const tile = await screen.findByRole("button", { name: /Warden/ });
    const join = screen.getByRole("button", { name: "Join Adventure" });
    expect(join).toHaveAttribute("type", "button");
    expect(join).toBeDisabled();

    fireEvent.click(tile);
    expect(join).toBeEnabled();
    fireEvent.click(join);
    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(postedUrls()).toEqual(["/api/sessions/s1/claim-character"]);
  });

  it("JoinerCharacterSelect join creates the character then links it", async () => {
    const onComplete = vi.fn();
    render(
      <JoinerCharacterSelect
        sessionId="s1"
        worldPackId="w1"
        playerId="p1"
        existingCharacterIds={[]}
        onComplete={onComplete}
      />
    );
    const tile = await screen.findByRole("button", { name: /Warden/ });
    const join = screen.getByRole("button", { name: "Join Adventure" });
    expect(join).toHaveAttribute("type", "button");
    expect(join).toBeDisabled();

    fireEvent.click(tile);
    fireEvent.click(join);
    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(postedUrls()).toEqual(["/api/sessions/s1/characters", "/api/sessions/s1/token"]);
  });

  it("AddAICompanion add is a non-submitting button, disabled until a class is picked", async () => {
    const onComplete = vi.fn();
    render(
      <AddAICompanion
        sessionId="s1"
        worldPackId="w1"
        takenArchetypeIds={[]}
        onComplete={onComplete}
        onCancel={vi.fn()}
      />
    );
    const tile = await screen.findByRole("button", { name: /Warden/ });
    const add = screen.getByRole("button", { name: "Add to Party" });
    expect(add).toHaveAttribute("type", "button");
    expect(add).toBeDisabled();

    fireEvent.click(tile);
    expect(add).toBeEnabled();
    fireEvent.click(add);
    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(postedUrls()).toEqual(["/api/sessions/s1/add-ai-player"]);
  });
});
