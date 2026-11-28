/**
 * #998: the web forms label their controls through GlyphKit `Field`, so
 * each label targets its control, helper text and validation messages are
 * linked through aria-describedby, and no file hand-rolls label markup.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EntityEditor } from "../world-browser/EntityEditor";
import { CreateWorldDialog } from "../world-library/CreateWorldDialog";
import { CharacterNameStep } from "../solo-wizard/CharacterNameStep";
import { AddAICompanion } from "../multiplayer/AddAICompanion";

const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATED = [
  "world-browser/EntityEditor.tsx",
  "world-library/CreateWorldDialog.tsx",
  "solo-wizard/CharacterNameStep.tsx",
  "multiplayer/AddAICompanion.tsx",
];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The text of every element the control's aria-describedby points at. */
function describedText(el: HTMLElement): string[] {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "");
}

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      media: "",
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
});

describe("forms use GlyphKit Field (#998)", () => {
  it.each(MIGRATED)("%s renders labels through Field, not by hand", (file) => {
    const source = readFileSync(resolve(componentsDir, file), "utf8");
    expect(source).toMatch(/import \{[^}]*\bField\b[^}]*\} from "@mythxengine\/glyphkit"/);
    expect(source).not.toMatch(/<label\b/);
    expect(source).not.toMatch(/labelClass/);
  });

  it("EntityEditor labels each field, links its schema description, and marks required", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        if (String(url).includes("/schema/")) {
          return jsonResponse({
            entityType: "npcs",
            schema: {
              type: "object",
              properties: {
                name: { type: "string", description: "What the party calls them" },
                level: { type: "number" },
              },
              required: ["name"],
            },
          });
        }
        return jsonResponse({});
      })
    );

    render(
      <EntityEditor
        worldId="w-glyphkit-fields"
        entityType="npcs"
        entity={{ id: "npc-1", name: "Mara", level: 3 }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const name = await waitFor(() => {
      const el = screen.getByLabelText(/^name/i);
      if (!el.hasAttribute("aria-describedby")) throw new Error("schema not applied yet");
      return el;
    });
    expect(name).toHaveValue("Mara");
    expect(describedText(name)).toEqual(["What the party calls them"]);
    expect(name).toHaveAttribute("aria-required", "true");

    const level = screen.getByLabelText(/^level/i);
    expect(level).toHaveValue(3);
    expect(level).not.toHaveAttribute("aria-required");
    expect(screen.getByLabelText("ID")).toHaveTextContent("npc-1");

    fireEvent.click(screen.getByRole("button", { name: /add field/i }));
    expect(screen.getByLabelText("Field name")).toHaveAttribute("placeholder", "e.g. goals");
    expect(screen.getByLabelText("Type")).toHaveValue("string");
  });

  it("CreateWorldDialog links the server's rejection to the Name input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            error: "name must contain at least one alphanumeric",
            issues: [{ path: "name", message: "name must contain at least one alphanumeric" }],
          },
          400
        )
      )
    );
    render(<CreateWorldDialog open={true} onClose={vi.fn()} onCreated={vi.fn()} />);

    const name = screen.getByLabelText(/^name/i);
    expect(name).toBeRequired();
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText(/tagline/i)).toHaveAttribute("id", "create-world-tagline");
    expect(screen.getByRole("group", { name: "Size" })).toBeInTheDocument();

    fireEvent.change(name, { target: { value: "★★★" } });
    fireEvent.click(screen.getByRole("button", { name: /create world/i }));

    await waitFor(() => expect(name).toHaveAttribute("aria-invalid", "true"));
    expect(describedText(name)).toEqual(["name must contain at least one alphanumeric"]);
  });

  it("CharacterNameStep links its validation message to the name input", () => {
    render(
      <CharacterNameStep
        characterName="X"
        onNameChange={vi.fn()}
        worldName={null}
        archetypeName={null}
        suggestions={{ status: "idle" }}
        onRefreshSuggestions={vi.fn()}
      />
    );
    const input = screen.getByRole("textbox", { name: "Character Name" });
    expect(input).toHaveAttribute("id", "character-name");
    expect(input).not.toHaveAttribute("aria-describedby");

    fireEvent.blur(input);

    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(describedText(input)).toEqual(["Name must be at least 2 characters"]);
  });

  it("AddAICompanion labels its name input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ archetypes: [{ id: "warden", name: "Warden" }] }))
    );
    render(
      <AddAICompanion
        sessionId="s1"
        worldPackId="w1"
        takenArchetypeIds={[]}
        onComplete={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    const input = await screen.findByRole("textbox", { name: "Name" });
    expect(input).toHaveAttribute("maxLength", "50");
  });
});
